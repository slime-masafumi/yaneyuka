// 左メニューから開く画面(URL は /?m=…)を、ログインした状態で調べる。エミュレーター専用(http://localhost:3200)。
//   先に: npm run emulators → node scripts/emulator-seed.mjs → npm run dev:emu
//   npm run check:wrap-screens
// 公開ページ(sitemap)は scripts/check-label-wrap.mjs。ここは、会員の画面・一般ツール・設計ツールと、左バーのアカウント欄。
// ログインは scripts/emulator-seed.mjs が作る試験用の会員(エミュレーターの中だけに居る)。
import { launch } from './lib/cdp.mjs';
import { FIND, writeReport } from './check-label-wrap.mjs';
import { SEED_USERS } from './emulator-seed.mjs';
import { USERPAGE_MENUS } from '../src/lib/userpageUrl.ts';
import { GENERAL_TOOL_MENU } from '../src/lib/generalToolsMenu.ts';
import { DESIGN_TOOL_MENU } from '../src/lib/designToolsMenu.ts';

const BASE = 'http://localhost:3200';
if (!/^http:\/\/localhost:3200$/.test(BASE)) process.exit(1);
const WIDTHS = [360, 390, 768, 1024, 1280, 1366, 1440, 1920];
const HEIGHT = (w) => (w < 500 ? 800 : w < 1100 ? 1024 : 900);
const paths = [
  '/',
  ...USERPAGE_MENUS.filter((m) => m !== 'general-tools' && m !== 'design-tools').map((m) => `/?m=${m}`),
  ...GENERAL_TOOL_MENU.map((t) => `/?m=general-tools&t=${t.id}`),
  ...DESIGN_TOOL_MENU.flatMap((c) => c.subTabs.map((s) => `/?m=design-tools&c=${c.id}&s=${s.id}`)),
];
const user = SEED_USERS[0];
const br = await launch();
const page = await br.page();
const setValue = (sel, v) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`;
await page.goto(`${BASE}/`, { width: 1440, height: 900, settle: 3000 });
await page.eval(`(() => { localStorage.setItem('consent:v1', JSON.stringify({ status: 'deny', timestamp: Date.now() })); return true; })()`);
await page.eval(`(() => { const b = [...document.querySelectorAll('.left-column__authrow button')].find((x) => x.textContent.trim() === 'ログイン'); b.click(); return true; })()`);
await page.sleep(1500);
await page.eval(setValue('input[name="username"]', user.email));
await page.eval(setValue('input[name="password"]', user.password));
await page.eval(`(() => { document.querySelector('input[name="password"]').closest('form').requestSubmit(); return true; })()`);
let name = '';
for (let i = 0; i < 40 && !name; i++) {
  await page.sleep(500);
  name = await page.eval(`document.querySelector('.left-column__user')?.textContent || ''`);
}
if (!name) {
  console.error('ログインできませんでした(エミュレーターと試験用の会員を確認してください)');
  await br.close();
  process.exit(1);
}
console.log(`ログイン: ${name}`);

// 左バーのアカウント欄(lg 以上で出る)。項目が文字の途中で折れていないこと
const RAIL = `(() => { const rows = [...document.querySelectorAll('.left-column__account button, .left-column__account .left-column__user, .yy-visits span')].filter((e) => e.getBoundingClientRect().height > 0); return rows.map((e) => { const r = document.createRange(); r.selectNodeContents(e); const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top))).size; const b = e.getBoundingClientRect(); const box = e.closest('.left-column__account').getBoundingClientRect(); return { text: e.textContent.trim(), lines, over: Math.round(b.right - box.right) }; }); })()`;
let railBad = 0;
for (const w of [1024, 1280, 1366, 1440, 1920]) {
  await page.size(w, HEIGHT(w));
  await page.sleep(400);
  const rows = await page.eval(RAIL);
  const bad = rows.filter((r) => r.lines > 1 || r.over > 0);
  railBad += bad.length;
  console.log(`${bad.length ? 'NG ' : 'ok '} 左バーのアカウント欄 幅 ${w}px: ${rows.map((r) => `${r.text}(${r.lines} 行)`).join(' / ')}${bad.length ? ` → ${JSON.stringify(bad)}` : ''}`);
}
await page.screenshot('reports/wrap/rail-logged-in.png', { clip: { x: 0, y: 700, width: 200, height: 200 } }).catch(() => {});

console.log(`${paths.length} 画面 × ${WIDTHS.length} 幅 を調べます`);
const hits = [];
let done = 0;
for (const p of paths) {
  try {
    await page.goto(BASE + p, { width: WIDTHS[0], height: HEIGHT(WIDTHS[0]), settle: 2600 });
    for (const w of WIDTHS) {
      await page.size(w, HEIGHT(w));
      await page.sleep(450);
      for (const h of await page.eval(FIND)) hits.push({ ...h, page: p, w });
    }
  } catch (e) {
    console.log(`  開けず ${p}: ${String(e.message).slice(0, 80)}`);
  }
  if (++done % 15 === 0) {
    console.log(`  ${done} / ${paths.length}  これまで ${hits.length} 件`);
    writeReport(hits, 'reports/wrap/screens', `左メニューの画面(途中 ${done} / ${paths.length})`);
  }
}
await br.close();
const list = writeReport(hits, 'reports/wrap/screens', `左メニューから開く画面の折り返し・横はみ出し(${paths.length} 画面・ログイン中)`);
console.log(`折り返し ${list.filter((g) => g.kind === 'wrap').length} 種類 / 横はみ出し ${list.filter((g) => g.kind === 'overflow').length} 種類\n-> reports/wrap/screens/label-wrap.md`);
process.exit(railBad ? 1 : 0);
