// 分類別の利用実績レポート(運営者専用。読むだけ。本番 DB には書かない)。2026-12
// まだ広告を載せていないメーカーへ提案するときに、「その分類のページがどれだけ見られ、資料がどれだけ開かれているか」を示すためのもの。
//
//   node --env-file=.env.local --import ./scripts/lib/register-ts.mjs scripts/usage-report.mjs --last 30
//   … --last 7 | --last 30 | --prev-month | --from 2027-01-01 --to 2027-01-31   (どれも無ければ直近 30 日。誤った指定はエラー)
//   … --pitch exterior-wall/alc      その小分類だけの 1 ページの集計概要も出す(広告主に見せてよい形。企業別の数字は出さない)
//   … --measure-start YYYY-MM-DD     計測開始日(無ければ src/data/measurement.ts。どちらも空 = 全部「未計測」)
//   … --out フォルダ                 出力先(既定: 本番 reports/usage/ ・ エミュレーター reports/usage-emulator-test/。どちらも .gitignore 済み)
//   エミュレーターで確かめるとき: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 を付ける
//
// 出すもの: 1 回の実行につき 1 つのフォルダ({出力先}/{期間}/{実行した日時}/)に、次をまとめて置く。
//   usage-{期間}.md        … 社内確認用(サイト全体・大分類・小分類・製品紹介ページ経由・広告案内の反応・前の期間との比較)
//   usage-{期間}.csv       … 全 122 小分類の数字(Excel で開ける UTF-8 BOM 付き。未計測でも 122 行)
//   usage-pitch-{分類}-{小分類}-{期間}.md … --pitch を付けたとき
//   manifest.json          … この実行の条件(期間・計測開始日・本番かテストか・作ったファイル)
// 実行ごとにフォルダを分けるので、条件の違う実行の結果が同じ場所で混ざらない(前の実行のファイルは消さない・上書きしない)。
// 中身を全部作って確かめてから、フォルダごと置く(途中で失敗したら何も置かない)。
// 2026-12-15 まで: 同じ期間のファイルを上書きしていて、未計測で出し直すと社内用だけが変わり、前の実行の営業用(閲覧 14 回)が残っていた。
//
// エミュレーターの出力は、ファイル名の頭に TEST- を付け、本文の先頭と CSV の列に「動作確認用の架空データ・営業利用禁止」と書く。
//
// 数え方と注意は src/lib/usageReport.ts の冒頭(レポートにも同じ内容を載せる)。メーカー別の数字は出さない。
import fs from 'node:fs';
import path from 'node:path';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { CLICK_EVENTS, buildUsage, compare, csvCell, isRealDay, jstDay, num, parsePeriodArgs, partialEvents, previousPeriod } from '../src/lib/usageReport.ts';
import { MEASUREMENT_EVENT_START, MEASUREMENT_START } from '../src/data/measurement.ts';
import { MAKERS_KEY } from '../src/lib/makerStats.ts';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel, subSlug } from '../src/lib/materialCategories.ts';
import { SCREEN_LABEL } from '../src/lib/siteScreens.ts';

const fail = (msg, code = 1) => {
  console.error(msg);
  process.exit(code);
};
const KNOWN = ['from', 'to', 'last', 'prev-month', 'pitch', 'measure-start', 'out'];
const argv = process.argv.slice(2);
for (const a of argv) if (a.startsWith('--') && !KNOWN.includes(a.slice(2))) fail(`知らない指定です: ${a}`);
const arg = (k) => {
  const i = argv.indexOf(`--${k}`);
  if (i < 0) return '';
  const v = argv[i + 1];
  if (!v || v.startsWith('--')) fail(`--${k} に値がありません`);
  return v;
};
const today = jstDay(new Date());
const parsed = parsePeriodArgs({ from: arg('from'), to: arg('to'), last: arg('last'), prevMonth: argv.includes('--prev-month') }, today);
if ('error' in parsed) fail(parsed.error);
const period = parsed.period;
const emu = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const prev = previousPeriod(period);
const measureStart = arg('measure-start') || MEASUREMENT_START || (emu ? prev.from : '');
if (measureStart && !isRealDay(measureStart)) fail(`--measure-start は実在する YYYY-MM-DD で指定してください(${measureStart})`);

/** 小分類の対応表(集計の sub は英字の slug)。未計測でも、この 122 行はそのまま出す */
const SUBS = Object.keys(MAKERS_KEY).flatMap((category) => (CATEGORY_SUBCATEGORIES[category] ?? []).map((sub, i) => ({ category, categoryLabel: SCREEN_LABEL[category] || category, sub, slug: subSlug(category, sub), label: subcategoryLabel(sub), first: i === 0 })));
// --pitch の分類は、記録を読む前に確かめる(計測しているかどうかとは別の話)
const pitch = arg('pitch');
const pitchDef = pitch ? SUBS.find((s) => `${s.category}/${s.slug}` === pitch) : null;
if (pitch && !pitchDef) fail(`--pitch の小分類がありません: ${pitch}(例: exterior-wall/alc。大分類の ID / 小分類の slug)`);

const raw = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (emu) initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'testsite-7f2a6' });
else if (raw) initializeApp({ credential: cert(JSON.parse(raw)) });
else fail('サービスアカウントがありません(node --env-file=.env.local で渡す)');

// 計測していない範囲は読まない(確認作業などで残った記録を拾わない)
let docs = [];
if (measureStart && measureStart <= period.to) {
  const lower = measureStart > prev.from ? measureStart : prev.from;
  try {
    docs = (await getFirestore().collection('site_events_daily').where('day', '>=', lower).where('day', '<=', period.to).get()).docs.map((d) => d.data());
  } catch (e) {
    // 取得の失敗を「0 件」にしない。何も出力しない
    fail(`集計を取得できませんでした(0 件という意味ではありません。レポートは出力していません): ${e?.message || e}`, 2);
  }
}
const now = buildUsage(docs, period, measureStart, SUBS, MEASUREMENT_EVENT_START, today);
const before = buildUsage(docs, prev, measureStart, SUBS, MEASUREMENT_EVENT_START, today);

const KIND = emu ? 'テスト(エミュレーター・架空の記録)' : '本番';
const BANNER = emu ? ['> # ⚠ 動作確認用の架空データ・営業利用禁止', '> エミュレーターに入れた確認用の記録から作ったものです。実際のアクセス・実績ではありません。メーカーへの提示・営業資料に使わないでください。', ''] : [];
const pct = (c) => (c === null ? '比較できません' : `${c.diff >= 0 ? '+' : ''}${c.diff.toLocaleString('ja-JP')}${c.rate === null ? '' : `(${c.rate >= 0 ? '+' : ''}${(c.rate * 100).toFixed(1)}%)`}`);
const measuredText = now.measured ? `${now.measured.from} 〜 ${now.measured.to}` : 'なし(未計測)';
const head = [
  `- 対象期間: ${period.from} 〜 ${period.to}(日本時間)`,
  `- 計測している範囲: ${measuredText}${now.unmeasuredDays && now.measured ? `(期間のうち ${now.unmeasuredDays} 日は計測前で、数字に入っていません)` : ''}`,
  `- 計測開始日: ${measureStart || '未設定(本番でまだ数え始めていません)'}`,
  `- データの種類: ${KIND}`,
  ...(now.measured ? [`- 記録のあった日: ${now.daysWithData} 日`] : ['- この期間は未計測です。「未計測」は 0 回という意味ではありません']),
  ...(now.provisional ? [`- 期間に今日(${today})を含みます。今日のぶんは途中までの暫定の数字です`] : []),
  ...partialEvents(now).map((p) => `- ${p.event} は ${p.since} から数え始めました(それより前の日は、その数字に入っていません。前の期間との比較もしていません)`),
  ...Object.entries(now.eventFrom).filter(([, f]) => f === null && now.measured).map(([e]) => `- ${e} は、この期間は未計測です(数え始めが期間より後)`),
];
const NOTES = [
  '閲覧・表示は「開かれた回数」です。利用した人数ではありません。人数や職種は集計していません。',
  '「専用ページの閲覧」は、その小分類の URL を開いた回数です。「メーカー一覧の表示」は、大分類のページを開いたときの最初の表示などを含む、その小分類の一覧が画面に出た回数です(一覧の表示 ≧ 専用ページの閲覧)。',
  '資料への遷移は「メーカーの公式サイトの該当ページへ移った回数」です。資料のダウンロード数、問い合わせの成立数ではありません。',
  '計測を始める前の日は集計に入れていません。「未計測」は数えていないこと、「0」は数えていて 0 回だったことです。',
  '運営者自身の閲覧、確認用の環境、検索エンジンなどの機械的なアクセス、クッキーの案内で「拒否」を選んだ方の閲覧は入っていません。',
  '集計は日ごとの合計だけを保存しています。個人・端末を識別する情報はありません。',
];
const row = (cells) => `| ${cells.join(' | ')} |`;
const CLICK_COLS = [['products', '商品情報', 'maker_product_click'], ['catalog', 'カタログ', 'maker_catalog_click'], ['cad', 'CAD', 'maker_cad_click'], ['sample', 'サンプル窓口', 'maker_sample_click'], ['contact', '問い合わせ窓口', 'maker_contact_click'], ['office', '営業所', 'maker_office_click']];
const CLICK_NAMES = Object.keys(CLICK_EVENTS);
const findSub = (u, s) => u.subs.find((b) => b.category === s.category && b.slug === s.slug);

/* ── 社内確認用 ── */
const md = [`# 分類別 利用実績 ${period.from} 〜 ${period.to}`, '', ...BANNER, '> 運営者専用。公開リポジトリ・外部の資料にそのまま載せない。', '', ...head, ''];
md.push('## A. サイト全体', '', row(['項目', 'この期間', `前の期間(${prev.from} 〜 ${prev.to})との差`]), row(['---', '---:', '---:']));
for (const [label, key, events] of [['ページの閲覧', 'pageViews', 'screen_view'], ['建材の分類ページの表示', 'materialViews', 'material_view'], ['設計ツールの閲覧', 'toolViews', 'screen_view'], ['サイト内検索(結果あり + 結果 0 件)', 'searches', ['site_search', 'search_no_result']], ['うち結果 0 件', 'searchNoResult', 'search_no_result'], ['メーカーの公式サイトへの遷移', 'outbound', CLICK_NAMES]]) md.push(row([label, num(now.site[key]), pct(compare(now, before, events, (u) => u.site[key]))]));
md.push('', '## B-1. 大分類ごと', '', row(['大分類', '分類の表示', 'うち入口ページ', ...CLICK_COLS.map((c) => c[1]), '比較に選択', '資料箱に保存']), row(['---', ...Array(CLICK_COLS.length + 4).fill('---:')]));
for (const c of now.categories) md.push(row([c.label, num(c.views), num(c.entryViews), ...CLICK_COLS.map(([k]) => num(c[k])), num(c.compare), num(c.save)]));
md.push('', '資料箱への保存は大分類までしか記録していません(小分類ごとには出せません)。「うち入口ページ」は、大分類の URL(例 /exterior-wall/)を開いた回数です。', '');
md.push('## B-2. 小分類ごと(表示か遷移のあったもの。全 122 小分類は CSV に)', '', row(['大分類', '小分類', '専用ページの閲覧', 'メーカー一覧の表示', 'うち大分類の入口での最初の表示', ...CLICK_COLS.map((c) => c[1]), '比較に選択', '専用ページの閲覧の前期間との差']), row(['---', '---', ...Array(CLICK_COLS.length + 5).fill('---:')]));
const active = now.subs.filter((s) => [s.pageViews, s.listViews, s.compare, ...CLICK_COLS.map(([k]) => s[k])].some((v) => (v || 0) > 0)).sort((a, b) => (b.listViews || 0) - (a.listViews || 0));
if (!now.measured) md.push(row(['(未計測)', '', ...Array(CLICK_COLS.length + 4).fill('未計測'), '']));
else if (!active.length) md.push(row(['(記録なし)', '', ...Array(CLICK_COLS.length + 4).fill('0'), '']));
for (const s of active) md.push(row([s.categoryLabel, s.label, num(s.pageViews), num(s.listViews), num(s.entryViews), ...CLICK_COLS.map(([k]) => num(s[k])), num(s.compare), pct(compare(now, before, 'material_view', (u) => findSub(u, s)?.pageViews))]));
md.push('', `表示も遷移も無かった小分類: ${now.measured ? now.subs.length - active.length : '未計測'} / ${now.subs.length}`, '');
md.push('## B-3. 製品紹介ページ経由の資料への遷移', '', '製品紹介ページ(/products/…)で開かれた資料です。分類の ID が付かないので、上の分類別の数字には入っていません(サイト全体の「公式サイトへの遷移」には入っています)。', '', row(CLICK_COLS.map((c) => c[1])), row(CLICK_COLS.map(() => '---:')), row(CLICK_COLS.map(([k]) => num(now.productPage[k]))), '');
md.push('## C. 広告掲載の案内への反応', '', row(['項目', 'この期間']), row(['---', '---:']));
for (const [label, key] of [['広告案内ページの閲覧', 'views'], ['掲載見本が画面に入った回数', 'exampleViews'], ['相談フォームの入力開始', 'formStart'], ['送信成功', 'formSuccess'], ['送信エラー', 'formError']]) md.push(row([label, num(now.advertise[key])]));
if (now.unmatched) md.push('', `> 対応表に無い分類・小分類の ID が付いた記録が ${now.unmatched} 件あります(分類の ID を変えたときなど。分類別の数字には入っていません)。`);
if (now.screenless) md.push('', `> 画面の ID が付いていない「一覧の表示」の記録が ${now.screenless} 件あります。専用ページの閲覧かどうかを見分けられないので、専用ページの閲覧には入れていません。`);
md.push('', '## 数え方と注意', '', ...NOTES.map((n) => `- ${n}`), '');

/* ── CSV(全 122 小分類。未計測でも行は出す)── */
const CSV_HEAD = ['データの種類', '対象期間の開始', '対象期間の終了', '計測している範囲', '大分類', '小分類', '専用ページの閲覧', 'メーカー一覧の表示(大分類の入口での最初の表示を含む)', 'うち大分類の入口での最初の表示', ...CLICK_COLS.map((c) => `${c[1]}への遷移`), '比較に選択'];
const csv = ['﻿' + CSV_HEAD.map(csvCell).join(',')];
for (const s of now.subs) csv.push([emu ? '動作確認用の架空データ・営業利用禁止' : '本番', period.from, period.to, now.measured ? `${now.measured.from}〜${now.measured.to}` : '未計測', s.categoryLabel, s.label, num(s.pageViews), num(s.listViews), num(s.entryViews), ...CLICK_COLS.map(([k]) => num(s[k])), num(s.compare)].map(csvCell).join(','));

/* ── 広告主に見せてよい、分類別 1 ページの集計概要 ── */
let pitchMd = null;
if (pitchDef) {
  const s = findSub(now, pitchDef);
  pitchMd = [
    `# yaneyuka 分類別の利用状況 — ${s.categoryLabel} / ${s.label}`,
    '',
    ...BANNER,
    `- 対象期間: ${period.from} 〜 ${period.to}(日本時間)`,
    `- 計測している範囲: ${measuredText}${now.unmeasuredDays && now.measured ? `(期間のうち ${now.unmeasuredDays} 日は計測前で、数字に入っていません)` : ''}`,
    ...(now.provisional ? [`- 期間に今日(${today})を含みます。今日のぶんは途中までの暫定の数字です`] : []),
    `- 対象のページ: https://yaneyuka.com/${s.category}/${s.slug}/`,
    ...(emu ? ['- データの種類: 動作確認用の架空データ(営業利用禁止)'] : []),
    '',
    ...(now.measured ? [] : ['**この期間は未計測です。下の「未計測」は、0 回という意味ではありません。**', '']),
    row(['項目', '回数']),
    row(['---', '---:']),
    row([`${s.label} の専用ページの閲覧`, num(s.pageViews)]),
    row([`${s.label} のメーカー一覧の表示${pitchDef.first ? `(${s.categoryLabel}のページを開いたときの最初の表示を含む)` : ''}`, num(s.listViews)]),
    ...CLICK_COLS.filter(([k]) => k !== 'office').map(([k, label]) => row([`${label}への遷移`, num(s[k])])),
    row(['比較に選ばれた回数', num(s.compare)]),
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
}

/* ── まとめて確かめてから、1 回の実行ぶんを 1 つのフォルダに置く ── */
const prefix = emu ? 'TEST-' : '';
const span = `${period.from}_${period.to}`;
const files = [
  [`${prefix}usage-${span}.md`, md.join('\n')],
  [`${prefix}usage-${span}.csv`, csv.join('\r\n')],
  ...(pitchMd ? [[`${prefix}usage-pitch-${pitchDef.category}-${pitchDef.slug}-${span}.md`, pitchMd.join('\n')]] : []),
];
const problems = [];
if (csv.length !== SUBS.length + 1) problems.push(`CSV の行数が ${csv.length - 1}(小分類は ${SUBS.length})`);
for (const [name, body] of files) {
  if (!name.endsWith('.csv') && !body.includes(`${period.from} 〜 ${period.to}`)) problems.push(`${name}: 対象期間が入っていない`);
  if (!name.endsWith('.csv') && !body.includes(measuredText)) problems.push(`${name}: 計測している範囲が入っていない`);
  if (emu && !body.includes('営業利用禁止')) problems.push(`${name}: テスト用の印が無い`);
  if (!now.measured && /\| *\d[\d,]* *\|/.test(body.split('## 数え方')[0].split('## この数字')[0])) problems.push(`${name}: 未計測なのに数字が入っている`);
}
if (problems.length) fail(`出力の内容に食い違いがあるので、何も出力していません:\n- ${problems.join('\n- ')}`, 3);

const out = arg('out') || (emu ? 'reports/usage-emulator-test' : 'reports/usage');
const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const parent = path.join(out, `${prefix}${span}`);
const finalDir = path.join(parent, stamp);
const tmpDir = path.join(parent, `.tmp-${stamp}-${process.pid}`);
fs.mkdirSync(tmpDir, { recursive: true });
try {
  for (const [name, body] of files) fs.writeFileSync(path.join(tmpDir, name), body);
  fs.writeFileSync(path.join(tmpDir, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), dataKind: KIND, period, measureStart: measureStart || null, measured: now.measured, provisional: now.provisional, pitch: pitch || null, files: files.map((f) => f[0]) }, null, 1));
  fs.renameSync(tmpDir, finalDir);
} catch (e) {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fail(`出力に失敗しました(このフォルダには何も置いていません): ${e?.message || e}`, 4);
}
console.log(md.join('\n'));
if (pitchMd) console.log(`\n${'─'.repeat(20)}\n${pitchMd.join('\n')}`);
console.log(`\n-> ${finalDir}`);
for (const [name] of files) console.log(`   ${name}`);
