// 媒体資料・1 枚の媒体概要・月次レポートの見本を、実際のブラウザで A4 の PDF にして確かめる。
//   BASE=http://localhost:3200 node scripts/test-media-kit-pdf.mjs [--out 保存先のフォルダ]   (既定は http://localhost:3100)
// 確かめること:
//   - ページ数(媒体資料 9・媒体概要 1・レポート見本 2)。紙からあふれると、ページが増える
//   - 印刷のとき、どの紙でも中身が紙の高さに収まっている(文字が切れていない)
//   - サイトの枠(左メニュー・上のバー・印刷ボタン・クッキーの案内)が刷られない
//   - 画像が読み込めている
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './lib/cdp.mjs';

const BASE = process.env.BASE || 'http://localhost:3100';
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? process.argv[outArg + 1] : '';
const DOCS = [
  { path: '/advertise/media-kit/', pages: 9, file: 'yaneyuka-media-kit.pdf' },
  { path: '/advertise/summary/', pages: 1, file: 'yaneyuka-summary.pdf' },
  { path: '/advertise/report-sample/', pages: 2, file: 'yaneyuka-report-sample.pdf' },
];

const INSPECT = `(() => {
  const sheets = [...document.querySelectorAll('.yy-mkit__sheet')];
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden'; };
  const chrome = [...document.querySelectorAll('.yy-mkit__bar, .yy-topbar, .yy-topnav, .yy-mhead, .yy-shell__aside, nav, header, [class*="fixed"]')].filter(shown).map((e) => (e.className || e.tagName).toString().slice(0, 50));
  return {
    sheets: sheets.length,
    visible: sheets.every((s) => getComputedStyle(s).visibility === "visible" && s.getBoundingClientRect().width > 100),
    overflow: sheets.map((s, i) => {
      // 紙の下端より下に出ている中身(フッターは紙の中に居ること)
      const sr = s.getBoundingClientRect();
      const body = s.querySelector('.yy-mkit__body') || s;
      const last = [...s.querySelectorAll('*')].reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0);
      return { i: i + 1, sheetH: Math.round(sr.height), over: Math.round(last - sr.bottom), bodyOver: body.scrollHeight - body.clientHeight, wide: s.scrollWidth - s.clientWidth };
    }).filter((x) => x.over > 1 || x.bodyOver > 1 || x.wide > 1),
    images: [...document.querySelectorAll('.yy-mkit__sheet img')].map((im) => im.complete && im.naturalWidth > 0),
    chrome,
  };
})()`;

let bad = 0;
const check = (label, ok, detail) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(detail)}`}`);
};
const b = await launch();
try {
  const page = await b.page();
  for (const doc of DOCS) {
    await page.goto(BASE + doc.path, { width: 1280, height: 900, settle: 2500 });
    await page.send('Emulation.setEmulatedMedia', { media: 'print' });
    await page.sleep(600);
    const s = await page.eval(INSPECT);
    check(`${doc.path} 紙の枚数 ${s.sheets}`, s.sheets === doc.pages, s);
    check(`${doc.path} 印刷で、紙が見えている(白紙にならない)`, s.visible, s.visible);
    check(`${doc.path} 印刷で、どの紙も中身が収まっている`, s.overflow.length === 0, s.overflow);
    check(`${doc.path} サイトの枠・印刷ボタンが刷られない`, s.chrome.length === 0, s.chrome);
    check(`${doc.path} 画像 ${s.images.length} 枚が読み込めている`, s.images.every(Boolean), s.images);
    await page.send('Emulation.setEmulatedMedia', { media: '' });
    const tmp = path.join(OUT || process.env.TEMP || '.', doc.file);
    const pdf = await page.pdf(tmp);
    const n = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    check(`${doc.path} PDF は ${n} ページ(${Math.round(pdf.length / 1024)} KB)`, n === doc.pages, n);
    // 白紙の PDF は 1 ページ 1KB にもならない。文字と罫線が入っていれば 1 ページ 5KB を超える
    check(`${doc.path} PDF に中身がある`, pdf.length > doc.pages * 5000, pdf.length);
    const box = (pdf.toString("latin1").match(/\/MediaBox\s*\[([^\]]+)\]/) || [])[1] || "";
    const [, , pw, ph] = box.trim().split(/\s+/).map(Number);
    check(`${doc.path} 用紙は A4 縦(${Math.round(pw)}×${Math.round(ph)}pt)`, Math.abs(pw - 595) < 2 && Math.abs(ph - 842) < 2, box);
    if (!OUT) fs.rmSync(tmp, { force: true });
    else console.log(`   保存: ${tmp}`);
  }
} finally {
  await b.close();
}
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
