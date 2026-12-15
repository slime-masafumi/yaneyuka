// 分類別の利用実績レポート(運営者専用。読むだけ。本番 DB には書かない)。2026-12
// まだ広告を載せていないメーカーへ提案するときに、「その分類のページがどれだけ見られ、資料がどれだけ開かれているか」を示すためのもの。
//
//   node --env-file=.env.local --import ./scripts/lib/register-ts.mjs scripts/usage-report.mjs --last 30
//   … --last 7 | --last 30 | --prev-month | --from 2027-01-01 --to 2027-01-31
//   … --pitch exterior-wall/alc      その小分類だけの 1 ページの集計概要も出す(広告主に見せてよい形。企業別の数字は出さない)
//   … --measure-start YYYY-MM-DD     計測開始日(無ければ src/data/measurement.ts。どちらも空 = 全部「未計測」)
//   … --out reports                  出力先(既定 reports/。.gitignore 済み。⚠️ 実測の結果を公開リポジトリに入れない)
//   エミュレーターで確かめるとき: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 を付ける(計測開始日は期間の初日として扱う)
//
// 出すもの(reports/ に):
//   usage-{from}_{to}.md   … 社内確認用(サイト全体・大分類・小分類・広告案内の反応・前の期間との比較)
//   usage-{from}_{to}.csv  … 小分類ごとの数字(Excel で開ける UTF-8 BOM 付き)
//   usage-pitch-{分類}-{小分類}-{from}_{to}.md … --pitch を付けたとき
//
// 数え方と注意(レポートにも同じ文を載せる):
//   - 閲覧は「開かれた回数」で、人数ではない。人数・職種は持っていないので出さない
//   - 資料への遷移は「メーカーのサイトへ移った回数」。資料のダウンロード・問い合わせの成立ではない
//   - 計測を始める前の日は入れない。全部が計測前なら「未計測」。計測している日の 0 は 0
//   - メーカー別の数字は出さない(企業ごとの非公開の実績を外に出さないため)
import fs from 'node:fs';
import path from 'node:path';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { buildUsage, compare, csvCell, jstDay, num, periodOf, previousPeriod } from '../src/lib/usageReport.ts';
import { MEASUREMENT_EVENT_START, MEASUREMENT_START } from '../src/data/measurement.ts';
import { MAKERS_KEY } from '../src/lib/makerStats.ts';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel, subSlug } from '../src/lib/materialCategories.ts';
import { SCREEN_LABEL } from '../src/lib/siteScreens.ts';

const arg = (k) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : '';
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const today = jstDay(new Date());
const period = arg('from') && arg('to') ? { from: arg('from'), to: arg('to') } : process.argv.includes('--prev-month') ? periodOf('prev-month', today) : periodOf(arg('last') === '7' ? 'last-7' : 'last-30', today);
if (!DAY.test(period.from) || !DAY.test(period.to) || period.from > period.to) {
  console.error('期間は --from YYYY-MM-DD --to YYYY-MM-DD(from ≦ to)、--last 7、--last 30、--prev-month のどれかで指定してください');
  process.exit(1);
}
const emu = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const measureStart = arg('measure-start') || MEASUREMENT_START || (emu ? previousPeriod(period).from : '');
if (measureStart && !DAY.test(measureStart)) {
  console.error('--measure-start は YYYY-MM-DD で指定してください');
  process.exit(1);
}
const out = arg('out') || 'reports';

/** 小分類の対応表(集計の sub は英字の slug) */
const SUBS = Object.keys(MAKERS_KEY).flatMap((category) => (CATEGORY_SUBCATEGORIES[category] ?? []).map((sub) => ({ category, categoryLabel: SCREEN_LABEL[category] || category, sub, slug: subSlug(category, sub), label: subcategoryLabel(sub) })));

const raw = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (emu) initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'testsite-7f2a6' });
else if (raw) initializeApp({ credential: cert(JSON.parse(raw)) });
else {
  console.error('サービスアカウントがありません(node --env-file=.env.local で渡す)');
  process.exit(1);
}
const db = getFirestore();
const prev = previousPeriod(period);
// 計測していない範囲は読まない(確認作業などで残った記録を拾わない)
const lower = measureStart && measureStart > prev.from ? measureStart : prev.from;
const docs = measureStart && measureStart <= period.to ? (await db.collection('site_events_daily').where('day', '>=', lower).where('day', '<=', period.to).get()).docs.map((d) => d.data()) : [];
const now = buildUsage(docs, period, measureStart, SUBS, MEASUREMENT_EVENT_START);
// 前の期間は、全部の日を計測しているときだけ比べる
const before = measureStart && measureStart <= prev.from ? buildUsage(docs, prev, measureStart, SUBS, MEASUREMENT_EVENT_START) : null;

const pct = (c) => (c === null ? '比較できません' : `${c.diff >= 0 ? '+' : ''}${c.diff.toLocaleString('ja-JP')}${c.rate === null ? '' : `(${c.rate >= 0 ? '+' : ''}${(c.rate * 100).toFixed(1)}%)`}`);
const head = [
  `- 対象期間: ${period.from} 〜 ${period.to}(日本時間・${now.unmeasuredDays ? `このうち計測しているのは ${now.measured ? `${now.measured.from} 〜 ${now.measured.to}` : 'なし'}` : '全日を計測'})`,
  `- 計測開始日: ${measureStart || '未設定(本番でまだ数え始めていません)'}${emu ? '(エミュレーター。確認用の記録です)' : ''}`,
  now.measured ? `- 記録のあった日: ${now.daysWithData} 日` : '- この期間は未計測です。下の「未計測」は 0 回という意味ではありません',
  ...now.partial.map((p) => `- ${p.event} は ${p.since} から数え始めました(それより前の日は、この数字に入っていません)`),
];
const NOTES = [
  '閲覧は「開かれた回数」です。利用した人数ではありません。人数や職種は集計していません。',
  '資料への遷移は「メーカーの公式サイトの該当ページへ移った回数」です。資料のダウンロード数、問い合わせの成立数ではありません。',
  '計測を始める前の日は集計に入れていません。「未計測」は数えていないこと、「0」は数えていて 0 回だったことです。',
  '運営者自身の閲覧、確認用の環境、検索エンジンなどの機械的なアクセス、クッキーの案内で「拒否」を選んだ方の閲覧は入っていません。',
  '集計は日ごとの合計だけを保存しています。個人・端末を識別する情報はありません。',
];
const row = (cells) => `| ${cells.join(' | ')} |`;
const COLS = ['閲覧', '商品情報', 'カタログ', 'CAD', 'サンプル窓口', '問い合わせ窓口', '営業所', '比較に選択'];
const vals = (c) => [c.views, c.products, c.catalog, c.cad, c.sample, c.contact, c.office, c.compare];

/* ── 社内確認用 ── */
const md = [`# 分類別 利用実績 ${period.from} 〜 ${period.to}`, '', '> 運営者専用。公開リポジトリ・外部の資料にそのまま載せない。', '', ...head, ''];
md.push('## A. サイト全体', '', row(['項目', 'この期間', `前の期間(${prev.from} 〜 ${prev.to})との差`]), row(['---', '---:', '---:']));
for (const [label, key] of [['ページの閲覧', 'pageViews'], ['建材の分類ページの閲覧', 'materialViews'], ['設計ツールの閲覧', 'toolViews'], ['サイト内検索', 'searches'], ['うち結果 0 件', 'searchNoResult'], ['メーカーの公式サイトへの遷移', 'outbound']]) md.push(row([label, num(now.site?.[key]), pct(compare(now.site?.[key], before?.site?.[key]))]));
md.push('', '## B-1. 大分類ごと', '', row(['大分類', ...COLS, '資料箱に保存']), row(['---', ...COLS.map(() => '---:'), '---:']));
if (!now.measured) md.push(row(['(未計測)', ...COLS.map(() => '未計測'), '未計測']));
for (const c of now.categories) md.push(row([c.label, ...vals(c).map(num), num(c.save)]));
md.push('', '資料箱への保存は大分類までしか記録していません(小分類ごとには出せません)。', '', '## B-2. 小分類ごと(閲覧か遷移のあったもの)', '', row(['大分類', '小分類', ...COLS, '閲覧の前期間との差']), row(['---', '---', ...COLS.map(() => '---:'), '---:']));
const active = now.subs.filter((s) => vals(s).some((v) => v > 0)).sort((a, b) => b.views - a.views);
if (!now.measured) md.push(row(['(未計測)', '', ...COLS.map(() => '未計測'), '']));
else if (!active.length) md.push(row(['(記録なし)', '', ...COLS.map(() => '0'), '']));
for (const s of active) md.push(row([s.categoryLabel, s.label, ...vals(s).map(num), pct(compare(s.views, before?.subs.find((b) => b.category === s.category && b.slug === s.slug)?.views))]));
md.push('', `記録の無い小分類: ${now.measured ? now.subs.length - active.length : '—'} / ${now.subs.length}`, '');
md.push('## C. 広告掲載の案内への反応', '', row(['項目', 'この期間']), row(['---', '---:']));
for (const [label, key] of [['広告案内ページの閲覧', 'views'], ['掲載見本が画面に入った回数', 'exampleViews'], ['相談フォームの入力開始', 'formStart'], ['送信成功', 'formSuccess'], ['送信エラー', 'formError']]) md.push(row([label, num(now.advertise?.[key])]));
if (now.unmatched) md.push('', `> 対応表に無い分類・小分類の記録が ${now.unmatched} 件あります(分類の ID を変えたときなど。数字には入っていません)。`);
md.push('', '## 数え方と注意', '', ...NOTES.map((n) => `- ${n}`), '');

/* ── CSV(小分類ごと)── */
const csv = ['\uFEFF' + ['対象期間の開始', '対象期間の終了', '計測している範囲', '大分類', '小分類', ...COLS].map(csvCell).join(',')];
for (const s of now.subs) csv.push([period.from, period.to, now.measured ? `${now.measured.from}〜${now.measured.to}` : '未計測', s.categoryLabel, s.label, ...vals(s).map((v) => (now.measured ? v : '未計測'))].map(csvCell).join(','));

fs.mkdirSync(out, { recursive: true });
const stem = `usage-${period.from}_${period.to}`;
fs.writeFileSync(path.join(out, `${stem}.md`), md.join('\n'));
fs.writeFileSync(path.join(out, `${stem}.csv`), csv.join('\r\n'));
console.log(md.join('\n'));
console.log(`\n-> ${path.join(out, `${stem}.md`)} / ${stem}.csv`);

/* ── 広告主に見せてよい、分類別 1 ページの集計概要 ── */
if (arg('pitch')) {
  const [category, slug] = arg('pitch').split('/');
  const s = now.subs.find((x) => x.category === category && x.slug === slug);
  if (!s) {
    console.error(`--pitch の分類が見つかりません: ${arg('pitch')}(例: exterior-wall/alc)`);
    process.exit(1);
  }
  const p = [
    `# yaneyuka 分類別の利用状況 — ${s.categoryLabel} / ${s.label}`,
    '',
    `- 対象期間: ${period.from} 〜 ${period.to}(日本時間)${now.unmeasuredDays ? `。このうち計測しているのは ${now.measured ? `${now.measured.from} 〜 ${now.measured.to}` : 'なし'}` : ''}`,
    `- 対象のページ: https://yaneyuka.com/${category}/${slug}/`,
    '',
    row(['項目', '回数']),
    row(['---', '---:']),
    row(['このページの閲覧', num(now.measured ? s.views : null)]),
    row(['メーカーの商品情報への遷移', num(now.measured ? s.products : null)]),
    row(['カタログへの遷移', num(now.measured ? s.catalog : null)]),
    row(['CAD への遷移', num(now.measured ? s.cad : null)]),
    row(['サンプル窓口への遷移', num(now.measured ? s.sample : null)]),
    row(['問い合わせ窓口への遷移', num(now.measured ? s.contact : null)]),
    row(['比較に選ばれた回数', num(now.measured ? s.compare : null)]),
    '',
    'この分類に載っている全メーカーの合計です。メーカーごとの内訳は含みません。',
    '',
    '## この数字の読み方',
    '',
    ...NOTES.map((n) => `- ${n}`),
    '- 広告を掲載した場合の表示回数・クリック数を保証するものではありません。',
    '',
    '合同会社slime — info@yaneyuka.com — https://yaneyuka.com/advertise/',
    '',
  ];
  const file = path.join(out, `usage-pitch-${category}-${slug}-${period.from}_${period.to}.md`);
  fs.writeFileSync(file, p.join('\n'));
  console.log(`-> ${file}`);
}
