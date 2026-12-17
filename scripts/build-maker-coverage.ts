// 全小分類の「確認の進み具合」の管理表を作る。
//   node --import ./scripts/lib/register-ts.mjs scripts/build-maker-coverage.ts
//   -> src/data/maker-coverage.json(画面・集計は読まない。調査の進み具合の記録)
//
// 行ごとに、次の 4 つを別々に数える(どれか 1 つが済んでいるだけのものを「確認済み」にしない)。
//   分類の確認 … その会社が、その小分類の建材の本体を扱うことを公式ページで確かめた(src/data/maker-classification-review.json)
//   材質・工法の確認 … 材質の見出し(group)や種類が、公式の仕様書・製品詳細の記載と合うことを確かめた(記録の materialChecked)。取扱いの確認とは別
//   注記つき … 取扱いは確かめたが、記録の note に「合わない・記載が無い・確かめられない」などが残っている(caveats)。完全な確認済みには数えない
//   商品 URL の確認 … 商品欄のリンク先を人が開いて、その欄の内容だと確かめた(src/data/maker-link-review.json の verified)
// status: all = 載っている全行の分類を確認し、注記も残っていない / all-with-caveat = 全行を確認したが、注記つきの行がある /
//         all-with-unsure = 全行を見たが、保留の行がある / partial = 一部だけ / none = 未確認 / empty = 掲載が無い
// ⚠️ 一部しか見ていない小分類を all にしない。確認の記録が無い行は「未確認」と数える。
import fs from 'node:fs';
import { MAKERS_KEY, rowsOfKey, rowInPage, companyKey } from '../src/lib/makerStats.ts';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel } from '../src/lib/materialCategories.ts';
import { SCREEN_LABEL } from '../src/lib/siteScreens.ts';

type Entry = { name: string; category: string; page: string; group?: string; result: string; evidence?: string; note?: string; materialChecked?: boolean; resolved?: boolean };
/** 記録の注記に、分類の不一致・根拠の不足・確かめられない旨が残っているか(その後の確認で解消したものは resolved) */
const CAVEAT = /合わない|不一致|確かめられ|記載は無|記載なし|記載が無|読めていない|読めず|未確認|語は無|判断が/;
const hasCaveat = (e?: Entry) => Boolean(e && (e.result === 'kept' || e.result === 'kept-with-note') && !e.resolved && CAVEAT.test(e.note || ''));
const review = JSON.parse(fs.readFileSync('src/data/maker-classification-review.json', 'utf8')) as { checked: string; entries: Entry[] };
const links = JSON.parse(fs.readFileSync('src/data/maker-link-review.json', 'utf8')) as { verified: Record<string, string> };
const broken = JSON.parse(fs.readFileSync('src/data/broken-maker-links.json', 'utf8')) as Record<string, { url: string }[]>;
const warned = new Set(['broken', 'unreachable', 'error', 'redirectedToTop'].flatMap((k) => (broken[k] || []).map((e) => e.url)));
// 営業で先に当たる分類から並べる
const ORDER = ['roof', 'exterior-wall', 'waterproof', 'opening', 'internal-wall', 'internal-floor', 'internal-ceiling', 'external-floor', 'exterior-other', 'internal-other', 'hardware', 'mechanical-systems', 'electrical-systems', 'furniture', 'exterior-infrastructure', 'exterior'];
const cats = Object.keys(MAKERS_KEY).sort((a, b) => (ORDER.indexOf(a) + 100) % 100 - (ORDER.indexOf(b) + 100) % 100);

const rows = [];
/** 材質の見出しがあるのに、材質をまだ確かめていない行(調査の対象)*/
const materialPending: { category: string; sub: string; group: string; name: string; products: string }[] = [];
for (const cat of cats) {
  const key = MAKERS_KEY[cat];
  for (const sub of CATEGORY_SUBCATEGORIES[cat] ?? []) {
    const list = rowsOfKey(key).filter((m) => rowInPage(m, sub));
    const label = subcategoryLabel(sub);
    // その小分類の、いちばん新しい確認の記録(同じ行に何度か記録があるときは最後のもの)
    const found = (m: { name: string; group: string }) =>
      [...review.entries].reverse().find((e) => e.category === key && e.name.split('、').includes(m.name) && e.page.split('、').some((p) => p === sub || p === label) && (e.group === undefined || e.group === '' || e.group === m.group));
    const state = list.map((m) => found(m));
    const checked = state.filter((e) => e && (e.result === 'kept' || e.result === 'kept-with-note')).length;
    const unsure = state.filter((e) => e && e.result === 'unsure').length;
    const caveats = state.filter((e) => hasCaveat(e)).length;
    // 材質の見出し(group)のある行は、材質の確認が要る。確認の記録(materialChecked)があるものを数える
    const needMaterial = list.filter((m) => m.group).length;
    const materialChecked = list.filter((m, i) => m.group && state[i]?.materialChecked).length;
    list.forEach((m, i) => { if (m.group && !state[i]?.materialChecked) materialPending.push({ category: key, sub: label, group: m.group, name: m.name, products: m.products || '' }); });
    const removedHere = review.entries.filter((e) => e.category === key && e.page.split('、').some((p) => p === sub || p === label) && e.result === 'removed').length;
    const evidence = [...new Set(state.map((e) => e?.evidence).filter(Boolean))].slice(0, 6) as string[];
    rows.push({
      category: key,
      categoryLabel: SCREEN_LABEL[cat] || key,
      sub,
      label,
      makers: new Set(list.map((m) => companyKey(m.name))).size,
      rows: list.length,
      productUrlVerified: list.filter((m) => m.products && links.verified[m.products]).length,
      productUrlMissing: list.filter((m) => !m.products).length,
      linkWarnings: list.filter((m) => ['products', 'catalog', 'office', 'contact', 'sample', 'cad'].some((s) => warned.has((m as unknown as Record<string, string>)[s]))).length,
      classificationChecked: checked,
      caveats,
      materialNeeded: needMaterial,
      materialChecked,
      unsure,
      unchecked: list.length - checked - unsure,
      removed: removedHere,
      status: list.length === 0 ? 'empty' : checked + unsure === list.length ? (unsure ? 'all-with-unsure' : caveats ? 'all-with-caveat' : 'all') : checked + unsure > 0 ? 'partial' : 'none',
      checkedAt: checked + unsure + removedHere > 0 ? review.checked : '',
      evidence,
    });
  }
}
const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0);
const count = (s: string) => rows.filter((r) => r.status === s).length;
const out = {
  _: '全小分類の確認の進み具合(scripts/build-maker-coverage.ts が作る。手で書き換えない)。classificationChecked = 公式ページで本体の取扱いを確かめた行 / caveats = そのうち、記録に不一致・根拠不足の注記が残っている行 / materialNeeded・materialChecked = 材質の見出しのある行と、そのうち材質を公式の仕様で確かめた行 / unsure = 判断を保留して載せている行 / unchecked = 確認の記録が無い行 / removed = 確認の結果、その小分類から外した行の数。status が all でない小分類は、未確認の行が残っている。',
  generatedAt: new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10),
  summary: {
    subcategories: rows.length,
    rows: sum((r) => r.rows),
    classificationChecked: sum((r) => r.classificationChecked),
    caveats: sum((r) => r.caveats),
    materialNeeded: sum((r) => r.materialNeeded),
    materialChecked: sum((r) => r.materialChecked),
    materialPending: materialPending.length,
    unsure: sum((r) => r.unsure),
    unchecked: sum((r) => r.unchecked),
    removed: sum((r) => r.removed),
    productUrlVerified: sum((r) => r.productUrlVerified),
    status: { all: count('all'), allWithCaveat: count('all-with-caveat'), allWithUnsure: count('all-with-unsure'), partial: count('partial'), none: count('none'), empty: count('empty') },
    makers0: rows.filter((r) => r.makers === 0).map((r) => `${r.category} / ${r.label}`),
    makers1: rows.filter((r) => r.makers === 1).map((r) => `${r.category} / ${r.label}`),
  },
  rows,
  // 材質の見出しのある行のうち、材質・種類を公式の仕様で確かめていないもの(基準は maker-classification-review.json の criteria「材質の確認」)
  materialPending,
};
// 中身が同じなら、作った日だけを書き換えない(データのコミット番号で版を追えるように)
const FILE = 'src/data/maker-coverage.json';
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : null;
if (!old || JSON.stringify({ ...old, generatedAt: '' }) !== JSON.stringify({ ...out, generatedAt: '' })) fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out.summary, null, 1));
for (const cat of new Set(rows.map((r) => r.category))) {
  const rs = rows.filter((r) => r.category === cat);
  console.log(cat.padEnd(8, '　'), `小分類 ${rs.length}  行 ${rs.reduce((n, r) => n + r.rows, 0)}  分類確認 ${rs.reduce((n, r) => n + r.classificationChecked, 0)}  保留 ${rs.reduce((n, r) => n + r.unsure, 0)}  未確認 ${rs.reduce((n, r) => n + r.unchecked, 0)}`);
}
