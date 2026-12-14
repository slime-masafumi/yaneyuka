// メーカー比較表の列が、見出しと全部の行でそろっていることを実際のブラウザで確かめる。
//   node scripts/test-maker-table.mjs                 (http://localhost:3100 = npm run build のあと next start -p 3100)
//   BASE=http://localhost:3200 node scripts/test-maker-table.mjs
//
// 2026-12-15: ALC の表で、「カタログ」の見出しの下に CAD のリンクが来ていた(行ごとに別のグリッドで、
// 列の幅を中身から決めていたため。1280px で 74px、1440px で 82px のずれ)。
// 見出しのセル(data-col)と、各社の行のセル(data-maker-slot)の左端を比べる。1px を超えてずれたら失敗。
// 資料の無いセル(—)も、確認中・要更新の印が付いたセルも、同じ列に居ること。
// スマホ(767px 以下)は 1 社ずつの表示なので、列ではなく「横にはみ出さない・1 社目の資料ボタンが押せる大きさ」を見る。
import { launch } from './lib/cdp.mjs';

const BASE = process.env.BASE || 'http://localhost:3100';
const PAGES = ['/exterior-wall/alc/', '/exterior-wall/metal-panel/', '/roof/metal-roof/', '/internal-ceiling/board/', '/hardware/door-hardware/', '/opening/aluminum-sash/', '/exterior-other/canopy-awning/', '/mechanical-systems/faucet/'];
const WIDTHS = [768, 1024, 1279, 1280, 1366, 1440, 1920];

const MEASURE = `(() => {
  const out = { tables: 0, rows: 0, bad: [], sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
  for (const table of document.querySelectorAll('.yy-mk')) {
    out.tables++;
    const head = table.querySelector('.yy-mk__row--head');
    const left = (el) => Math.round(el.getBoundingClientRect().left * 10) / 10;
    const cols = Object.fromEntries([...head.querySelectorAll('[data-col]')].map((c) => [c.dataset.col, left(c)]));
    const makerX = left(head.querySelector('.yy-mk__maker'));
    const actsRight = Math.round(head.querySelector('.yy-mk__acts').getBoundingClientRect().right);
    for (const row of table.querySelectorAll('.yy-mk__row[data-maker]')) {
      out.rows++;
      const name = row.querySelector('.yy-mk__name')?.textContent || '';
      const cells = [...row.querySelectorAll('.yy-mk__cell[data-maker-slot]')];
      if (cells.length !== Object.keys(cols).length) out.bad.push(name + ': セルの数 ' + cells.length + ' / 見出し ' + Object.keys(cols).length);
      for (const c of cells) {
        const d = Math.abs(left(c) - cols[c.dataset.makerSlot]);
        if (!(d <= 1)) out.bad.push(name + ' ' + c.dataset.makerSlot + ': 見出し ' + cols[c.dataset.makerSlot] + ' / セル ' + left(c));
      }
      if (Math.abs(left(row.querySelector('.yy-mk__maker')) - makerX) > 1) out.bad.push(name + ': メーカーの列');
      const acts = row.querySelector('.yy-mk__acts').getBoundingClientRect();
      if (Math.abs(Math.round(acts.right) - actsRight) > 1) out.bad.push(name + ': 資料箱・訂正の列');
      // 訂正のリンクが表の外へはみ出していない
      const fix = row.querySelector('.yy-mk__fix').getBoundingClientRect();
      if (fix.right > table.getBoundingClientRect().right + 1) out.bad.push(name + ': 訂正が表の外');
    }
  }
  return out;
})()`;

const MOBILE = `(() => {
  const first = document.querySelector('.yy-mk__row[data-maker]');
  const link = first?.querySelector('a.yy-mklink');
  const r = link?.getBoundingClientRect();
  return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, linkH: r ? Math.round(r.height) : 0, firstTop: first ? Math.round(first.getBoundingClientRect().top) : -1, headShown: (() => { const h = document.querySelector('.yy-mk__row--head'); return h ? h.getBoundingClientRect().width > 2 : false; })() };
})()`;

let bad = 0;
const b = await launch();
try {
  const page = await b.page();
  const ready = async () => {
    for (let i = 0; i < 60; i++) {
      if (await page.eval(`document.querySelectorAll('.yy-mk__row[data-maker]').length > 0`)) return true;
      await page.sleep(250);
    }
    return false;
  };
  for (const p of PAGES) {
    const line = [];
    for (const w of WIDTHS) {
      await page.goto(BASE + p, { width: w, height: 900, settle: 300 });
      if (!(await ready())) {
        bad++;
        line.push(`${w}:表なし`);
        continue;
      }
      await page.sleep(400);
      const m = await page.eval(MEASURE);
      const over = m.sw > m.cw + 1;
      if (m.bad.length || over) {
        bad++;
        console.log(`NG  ${p} @${w}px ${over ? `横はみ出し ${m.sw}/${m.cw} ` : ''}${m.bad.slice(0, 4).join(' | ')}`);
      }
      line.push(`${w}:${m.tables}表${m.rows}行`);
    }
    console.log(`${bad ? '   ' : 'ok '} ${p}  ${line.join(' ')}`);
  }
  for (const w of [360, 390, 430]) {
    await page.goto(`${BASE}/exterior-wall/alc/`, { width: w, height: 844, settle: 300 });
    await ready();
    await page.sleep(400);
    const m = await page.eval(MOBILE);
    const ok = m.sw <= m.cw + 1 && m.linkH >= 44 && !m.headShown && m.firstTop > 0 && m.firstTop < 844;
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'NG '} スマホ ${w}px: 横 ${m.sw}/${m.cw}・資料ボタンの高さ ${m.linkH}px・1 社目の位置 ${m.firstTop}px・列見出しは出さない`);
  }
} finally {
  await b.close();
}
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
