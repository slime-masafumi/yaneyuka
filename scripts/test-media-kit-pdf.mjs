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
  { path: '/advertise/media-kit/', pages: 9, file: 'yaneyuka-media-kit.pdf', images: 7, links: 12 },
  { path: '/advertise/summary/', pages: 1, file: 'yaneyuka-summary.pdf', images: 0, links: 6 },
  { path: '/advertise/report-sample/', pages: 2, file: 'yaneyuka-report-sample.pdf', images: 0, links: 3 },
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
    // 紙の下の帯(運営会社・連絡先・版・ページ番号)が、どの紙にも見えている
    foots: sheets.map((s) => { const f = s.querySelector('.yy-mkit__foot'); if (!f) return ''; const r = f.getBoundingClientRect(); const sr = s.getBoundingClientRect(); return r.height > 4 && getComputedStyle(f).display !== 'none' && r.bottom <= sr.bottom + 1 ? f.textContent.replace(/[ \\n\\t]+/g, ' ').trim() : ''; }),
    // 料金の欄が不自然に折り返していない
    priceLines: [...document.querySelectorAll('.yy-mkit__price')].map((td) => { const r = document.createRange(); r.selectNodeContents(td); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }),
    marks: document.querySelectorAll('.yy-mkit__mark').length,
    // 掲載までの流れ: 各行の直下は STEP・題・説明の 3 つ。説明とその中のリンクは、題の右(3 列目)に収まる
    flow: [...document.querySelectorAll('.yy-mkit__flow li')].map((li, i) => {
      const kids = [...li.children];
      const [step, title, text] = kids.map((k) => k.getBoundingClientRect());
      const lr = li.getBoundingClientRect();
      const links = text ? [...kids[2].querySelectorAll('a')].flatMap((a) => [...a.getClientRects()]) : [];
      const bad = [];
      if (kids.length !== 3) bad.push('直下の要素が ' + kids.length + ' 個');
      else {
        if (!(step.right <= title.left + 1 && title.right <= text.left + 1)) bad.push('列の順が崩れている');
        if (text.right > lr.right + 1) bad.push('説明が行の外');
        if (Math.abs(text.top - title.top) > 12) bad.push('説明が題と同じ行に無い');
        for (const r of links) if (r.left < text.left - 1 || r.right > text.right + 1) bad.push('リンクが 3 列目の外(' + Math.round(r.left) + ')');
      }
      return { i: i + 1, links: links.length, bad };
    }),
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
    check(`${doc.path} 画像 ${s.images.length} 枚が読み込めている`, s.images.length === doc.images && s.images.every(Boolean), s.images);
    check(`${doc.path} 下の帯(運営会社・メール・版)が全部の紙に刷られる`, s.foots.length === doc.pages && s.foots.every((t) => /合同会社slime/.test(t) && /info@yaneyuka\.com/.test(t) && /版/.test(t)), s.foots);
    if (doc.pages === 9) {
      check(`${doc.path} ページ番号 1 / 9 〜 9 / 9`, s.foots.map((t) => (t.match(/(\d) \/ 9/) || [])[1]).join(''), '123456789');
      check(`${doc.path} 料金の欄は 1 行(「個別にお見積り」が折り返さない)`, s.priceLines.length === 4 && s.priceLines.every((n) => n <= 1), s.priceLines);
      check(`${doc.path} 画面の写真に番号の枠が付いている(${s.marks})`, s.marks >= 9, s.marks);
      check(`${doc.path} 掲載までの流れ ${s.flow.length} 行: 説明とリンクが 3 列目に収まる(STEP 01 のリンク ${s.flow[0]?.links} 本)`, s.flow.length === 7 && s.flow[0].links >= 2 && s.flow.every((f) => f.bad.length === 0), s.flow.filter((f) => f.bad.length));
    }
    await page.send('Emulation.setEmulatedMedia', { media: '' });
    const tmp = path.join(OUT || process.env.TEMP || '.', doc.file);
    const pdf = await page.pdf(tmp);
    const n = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    // PDF の中の、押せるリンク(/URI)
    const uris = [...pdf.toString('latin1').matchAll(/\/URI\s*\(([^)]*)\)/g)].map((m) => m[1]);
    check(`${doc.path} PDF の中のリンク ${uris.length} 本(メールは mailto)`, uris.length >= doc.links && uris.some((u) => u === 'mailto:info@yaneyuka.com') && uris.every((u) => /^(https:\/\/yaneyuka\.com\/|mailto:info@yaneyuka\.com$)/.test(u)), uris);
    if (doc.pages === 9) check(`${doc.path} 掲載のご相談へのリンクがある`, uris.includes('https://yaneyuka.com/advertise/#contact'), uris);
    check(`${doc.path} PDF は ${n} ページ(${Math.round(pdf.length / 1024)} KB)`, n === doc.pages, n);
    // 白紙の PDF は 1 ページ 1KB にもならない。文字と罫線が入っていれば 1 ページ 5KB を超える
    check(`${doc.path} PDF に中身がある`, pdf.length > doc.pages * 5000, pdf.length);
    const box = (pdf.toString("latin1").match(/\/MediaBox\s*\[([^\]]+)\]/) || [])[1] || "";
    const [, , pw, ph] = box.trim().split(/\s+/).map(Number);
    check(`${doc.path} 用紙は A4 縦(${Math.round(pw)}×${Math.round(ph)}pt)`, Math.abs(pw - 595) < 2 && Math.abs(ph - 842) < 2, box);
    if (OUT) {
      // 目で確かめるために、印刷の状態の紙を 1 枚ずつ画像にする
      await page.send('Emulation.setEmulatedMedia', { media: 'print' });
      await page.sleep(400);
      const rects = await page.eval(`[...document.querySelectorAll('.yy-mkit__sheet')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })`);
      for (let i = 0; i < rects.length; i++) await page.screenshot(path.join(OUT, `${doc.file.replace('.pdf', '')}-p${i + 1}.png`), { clip: { ...rects[i], scale: 1.4 } });
      await page.send('Emulation.setEmulatedMedia', { media: '' });
    }
    if (!OUT) fs.rmSync(tmp, { force: true });
    else console.log(`   保存: ${tmp}`);
  }
} finally {
  await b.close();
}
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
