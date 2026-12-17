// 営業用の管理表を、いまのデータから作り直す(出力は reports/final/。Git 管理外なので公開リポジトリには入らない)。
//   npm run maker:ledgers        (maker:coverage で管理表の元を作り直してから、続けて走る)
//
//   reports/final/coverage-122.csv        全 122 小分類の確認の進み具合
//   reports/final/sales-11-ledger.csv     営業候補の会社の、各欄の URL と資料の種類
//   reports/final/maker-ledgers.json      いつ・どのコミットのデータから作ったか
//
// 2026-12-17: 手で作った表が古いまま残り、外したリンクや誤った判定が営業用の表に残っていた。
//   URL・社数・行数は必ず makers.json から取り、表には生成日時とデータのコミット番号を入れる。
//
// 会社の一覧と、人が読んで書いた内容(資料の種類・補足)は reports/sales-ledger-notes.json(非公開)に置く。
// URL をキーにしているので、makers.json のリンクが変わると古い説明は付かず「内容は未確認」になる。
// スマートフォン幅の確認(reports/sales-mobile-check.json)は実際のブラウザで開いた記録。実機で見たかどうかとは別の列にする。
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import makers from '../src/data/makers.json';
import coverage from '../src/data/maker-coverage.json';
import links from '../src/data/maker-link-review.json';
import broken from '../src/data/broken-maker-links.json';
import { companyKey } from '../src/lib/makerName';
import { MAKERS_KEY, categoryOfKey, rowInPage, rowsOfKey, type MakerRow, type MakerSlot } from '../src/lib/makerStats';
import { CATEGORY_SUBCATEGORIES, materialSubPath } from '../src/lib/materialCategories';

const OUT = 'reports/final';
const DATA_FILES = ['src/data/makers.json', 'src/data/maker-coverage.json', 'src/data/maker-classification-review.json', 'src/data/maker-link-review.json'];
const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const jst = new Date(Date.now() + 9 * 3600_000).toISOString();
const stamp = {
  生成日時: `${jst.slice(0, 10)} ${jst.slice(11, 16)}(日本時間)`,
  HEAD: git('rev-parse', '--short', 'HEAD'),
  データのコミット: git('log', '-1', '--format=%h', '--', ...DATA_FILES),
  // 生成日だけの書き換え(maker:coverage)は中身の変更に数えない
  未コミットの変更: git('diff', 'HEAD', '-U0', '--', ...DATA_FILES).split('\n').some((l) => /^[+-](?![+-])/.test(l) && !/"generatedAt"/.test(l)),
};
const version = stamp.データのコミット + (stamp.未コミットの変更 ? '(未コミットの変更あり)' : '');

const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const write = (file: string, rows: unknown[][]) => fs.writeFileSync(`${OUT}/${file}`, '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
const fail = (msg: string) => {
  console.error(`作り直しを中止しました(前の表はそのまま残っています): ${msg}`);
  process.exit(1);
};

/* ── 照合: 管理表の元(maker-coverage.json)が、いまの makers.json と合っているか ── */
const keys = Object.keys(makers as Record<string, unknown>);
const rows = keys.flatMap((k) => rowsOfKey(k));
const companies = new Set(rows.map((m) => companyKey(m.name))).size;
const sum = (f: (r: (typeof coverage.rows)[number]) => number) => coverage.rows.reduce((n, r) => n + f(r), 0);
// 画面に出る行だけを数える(makers.json には、分ける前の小分類 siding だけを持つ、画面に出ない行が 6 つ残っている)
const pages = Object.entries(MAKERS_KEY).reduce((n, [c, k]) => n + rowsOfKey(k).reduce((t, m) => t + (CATEGORY_SUBCATEGORIES[c] ?? []).filter((sub) => rowInPage(m, sub)).length, 0), 0);
if (sum((r) => r.rows) !== pages) fail(`行数が合いません(管理表の元 ${sum((r) => r.rows)} / makers.json ${pages})。npm run maker:coverage を先に実行してください`);
const total = {
  掲載社数: companies,
  小分類: coverage.rows.length,
  行数: pages,
  取扱い確認: sum((r) => r.classificationChecked),
  注記つき: sum((r) => r.caveats),
  保留: sum((r) => r.unsure),
  未確認: sum((r) => r.unchecked),
  材質工法未確認: sum((r) => r.materialNeeded - r.materialChecked),
};
if (total.取扱い確認 + total.保留 + total.未確認 !== total.行数) fail('確認・保留・未確認の合計が行数と合いません');
if (coverage.materialPending.length !== total.材質工法未確認) fail('材質・工法の未確認の件数が、一覧(materialPending)と合いません');

/* ── 全 122 小分類 ── */
const STATUS: Record<string, string> = { all: '全行確認済み', 'all-with-caveat': '全行確認(注記つきの行あり)', 'all-with-unsure': '全行確認(保留あり)', partial: '一部確認', none: '未確認', empty: '掲載なし' };
const coverageRows: unknown[][] = [['大分類', '小分類', '掲載メーカー数', '行数', '取扱いを確認', 'うち注記つき', '保留', '取扱い未確認', '材質・工法の確認が要る行', '材質・工法を確認', '材質・工法未確認', '外した行', '製品URL確認済み', '製品URLなし', 'リンクに警告のある行', '状態', '確認日', 'ページ', '生成日時', 'データのコミット']];
for (const r of coverage.rows) {
  coverageRows.push([r.categoryLabel, r.label, r.makers, r.rows, r.classificationChecked, r.caveats, r.unsure, r.unchecked, r.materialNeeded, r.materialChecked, r.materialNeeded - r.materialChecked, r.removed, r.productUrlVerified, r.productUrlMissing, r.linkWarnings, STATUS[r.status] ?? r.status, r.checkedAt,
    `https://yaneyuka.com${materialSubPath(categoryOfKey(r.category), r.sub)}`, stamp.生成日時, version]);
}

/* ── 営業候補の会社 ── */
type Notes = { companies: { key: string; page: string; label: string; name: string; official: string }[]; urls: Record<string, { kind: string; memo: string; seen: string }> };
type Mobile = Record<string, { day?: string; status?: number; iw?: number; sw?: number; error?: string }>;
const NOTES = 'reports/sales-ledger-notes.json';
const MOBILE = 'reports/sales-mobile-check.json';
if (!fs.existsSync(NOTES)) fail(`${NOTES} がありません(会社の一覧と資料の内容。非公開の控え)`);
const notes = JSON.parse(fs.readFileSync(NOTES, 'utf8')) as Notes;
const mobile = (fs.existsSync(MOBILE) ? JSON.parse(fs.readFileSync(MOBILE, 'utf8')) : {}) as Mobile;
const verified = links.verified as Record<string, string>;
const login = links.loginRequired as Record<string, string>;
const warned = new Set(['broken', 'unreachable', 'error', 'redirectedToTop'].flatMap((k) => ((broken as unknown as Record<string, { url: string }[]>)[k] || []).map((e) => e.url)));
const SLOTS: [MakerSlot, string][] = [['products', '製品'], ['catalog', 'カタログ'], ['cad', 'CAD'], ['sample', 'サンプル'], ['contact', '問い合わせ'], ['office', '営業所・所在地']];
const mobileNote = (u: string) => {
  const m = mobile[u];
  if (!m?.status) return m?.error ? `開けず(${m.error})` : '未確認';
  if (m.status !== 200) return `開けず(HTTP ${m.status})`;
  return `${(m.sw ?? 0) <= 390 ? '横はみ出しなし' : `横はみ出しあり(ページ幅 ${m.sw})`}(${m.day})`;
};
const sales: unknown[][] = [['分類', '掲載名', '公式の社名', '欄', 'URL', '資料の種類', 'ログイン', 'リンク先の確認日', '自動検査の警告', '幅390pxのブラウザで確認', '実機で確認', '補足', '生成日時', 'データのコミット']];
let filled = 0;
const stale: string[] = [];
for (const c of notes.companies) {
  const row = rowsOfKey(c.key).find((m) => m.name === c.name && m.pages.includes(c.page)) as MakerRow | undefined;
  if (!row) {
    fail(`${c.label} の ${c.name} が makers.json にありません(掲載から外れた可能性)`);
    continue;
  }
  for (const [slot, label] of SLOTS) {
    const u = row[slot];
    if (!u) {
      sales.push([c.label, c.name, c.official, label, '', '(掲載なし)', '', '', '', '', '', '', stamp.生成日時, version]);
      continue;
    }
    filled++;
    const n = notes.urls[u];
    if (!n) stale.push(`${c.name} ${label} ${u}`);
    sales.push([c.label, c.name, c.official, label, u, n?.kind ?? '内容は未確認(リンクが変わった)', login[u] ? '要登録・要ログイン' : '不要', login[u] || verified[u] || '未確認', warned.has(u) ? 'あり' : 'なし', mobileNote(u), '未確認', n?.memo ?? '', stamp.生成日時, version]);
  }
}

fs.mkdirSync(OUT, { recursive: true });
write('coverage-122.csv', coverageRows);
write('sales-11-ledger.csv', sales);
fs.writeFileSync(`${OUT}/maker-ledgers.json`, JSON.stringify({ ...stamp, 合計: total, 営業候補: { 会社: notes.companies.length, 掲載のある欄: filled, 内容が未確認の欄: stale } }, null, 1) + '\n');
console.log(JSON.stringify({ ...stamp, ...total, 営業候補: `${notes.companies.length} 社・${filled} 欄` }, null, 1));
if (stale.length) console.log(`内容を書き直す欄:\n  ${stale.join('\n  ')}`);
