// 設計ツールの本数が、どの画面でも同じ値になることを確かめる。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-tool-count.ts
// 2026-12-15: ホームは 41 本(物件カルテ・面積表を含むメニューの項目数)、計算ツール一覧と媒体資料は 39 本で、合っていなかった。
// 本数は src/lib/designToolPages.ts の CALC_TOOL_COUNT から取る。ツールが増減しても、ここが落ちなければ表示はそろう。
import fs from 'node:fs';
import { CALC_TOOL_COUNT, DEDICATED_CALC_IDS, TOOL_PAGES, WORKSPACE_TOOLS, WORKSPACE_TOOL_IDS } from '../src/lib/designToolPages.ts';
import { DESIGN_TOOL_MENU } from '../src/lib/designToolsMenu.ts';

let bad = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};
const menu = DESIGN_TOOL_MENU.flatMap((c) => c.subTabs.map((t) => t.id));
const pages = TOOL_PAGES.map((t) => t.id);
check('計算ツールの本数 = 単体ページ + 専用ページ', CALC_TOOL_COUNT, pages.length + DEDICATED_CALC_IDS.length);
check('物件を管理する機能は 2 種で、計算ツールの本数に入っていない', [WORKSPACE_TOOLS.length, WORKSPACE_TOOL_IDS.some((id) => pages.includes(id) || DEDICATED_CALC_IDS.includes(id))], [2, false]);
// メニューに項目を足したとき、計算ツール・専用ページ・物件管理のどれにも入らないものが出たら落ちる(数え漏れ・二重に数えるのを防ぐ)
const known = new Set([...pages, 'glass-thickness', 'force-flow', ...WORKSPACE_TOOL_IDS]);
check('メニューの項目は、計算ツール・専用ページ・物件管理のどれかに入っている', menu.filter((id) => !known.has(id)), []);
check('同じツールを 2 回数えていない', [new Set(pages).size, pages.filter((id) => DEDICATED_CALC_IDS.includes(id))], [pages.length, []]);
// 画面は共通の値を使い、本数を直接書かない・固定の足し算をしない
const src = (f: string) => fs.readFileSync(f, 'utf8');
for (const f of ['src/app/page.tsx', 'src/app/calc/page.tsx', 'src/app/advertise/media-kit/page.tsx']) {
  const s = src(f);
  check(`${f}: 共通の本数(CALC_TOOL_COUNT)を使う`, s.includes('CALC_TOOL_COUNT'), true);
  check(`${f}: 固定の足し算・別の数え方を使わない`, /TOOL_PAGES\.length\s*\+|subTabs\.length, 0\)|\d{2} 本の計算ツール/.test(s), false);
}
console.log(`   計算ツール ${CALC_TOOL_COUNT} 本(単体ページ ${pages.length} + 専用ページ ${DEDICATED_CALC_IDS.length})/ 物件管理 ${WORKSPACE_TOOLS.map((t) => t.label).join('・')}`);
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
