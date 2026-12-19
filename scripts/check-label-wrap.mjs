// 短い文字(ボタン・リンク・見出し・表の見出しなど)が、文字の途中で 2 行に折れていないかを、実際のブラウザで全ページ・複数の幅で調べる。
//
//   npm run check:wrap                                 公開ページ全部(sitemap)を http://localhost:3100 で
//   npm run check:wrap -- --base http://localhost:3200 --paths /,/advertise/   ページを絞る
//   npm run check:wrap -- --widths 360,1440            幅を絞る
//
// 2026-12-19: 左バーの「ユーザー設定」「ログアウト」が、幅が 6px 足りずに文字の途中で折れていた。
// 見るもの:
//   - 折り返し: 16 文字までの短い文字が 2 行以上になっている(日本語は文字の途中で折れるので、短い項目名が割れる)
//   - 横はみ出し: ページが画面より横に広い
// 出力: reports/wrap/label-wrap.json と .md(Git 管理外)。同じ部品の同じ文字は 1 件にまとめ、出たページと幅を並べる。
// ここで出たものがすべて不具合とは限らない(意図した 2 行もある)。目で見て判断するための一覧。
import fs from 'node:fs';
import { launch } from './lib/cdp.mjs';

const argv = process.argv.slice(2);
const arg = (k, d = '') => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] || d;
};
const BASE = arg('base', 'http://localhost:3100').replace(/\/$/, '');
const WIDTHS = arg('widths', '360,390,768,1024,1280,1366,1440,1920').split(',').map(Number);
const OUT = arg('out', 'reports/wrap');
const HEIGHT = (w) => (w < 500 ? 800 : w < 1100 ? 1024 : 900);

/** ページの中で走らせる。折れている短い文字と、横はみ出しを返す */
export const FIND = `(() => {
  const out = [];
  const seen = new Set();
  const visible = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && r.right > 0 && r.left < innerWidth; };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue.replace(/\\s+/g, ' ').trim();
    // 短い項目名だけ。文章(句点・読点を含む、長い)は折れてよい
    if (text.length < 2 || text.length > 16 || /[。、,.!?:;]/.test(text.slice(0, -1))) continue;
    const el = n.parentElement;
    if (!el || seen.has(el) || el.closest('script,style,noscript,template,svg,p,li > span.yy-text,[data-wrap-ok]')) continue;
    // 文章の一部(前後にほかの文字が続く)ではなく、その要素の文字がこれだけ、という項目だけ見る
    if (el.textContent.replace(/\\s+/g, ' ').trim() !== text) continue;
    if (!visible(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const tops = [...new Set([...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top)))];
    if (tops.length < 2) continue;
    seen.add(el);
    const path = [];
    for (let e = el; e && e !== document.body && path.length < 3; e = e.parentElement) path.unshift(e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''));
    const box = el.getBoundingClientRect();
    const control = !!el.closest('button,a,summary,th,label,h1,h2,h3,h4,h5,legend,dt,[role=tab],[role=button]') || /(^|[ _-])(title|label|tab|chip|badge|btn)($|[ _-])/.test(String(el.className));
    // 表のセルや説明の文字は、2 行なら普通。3 行以上に潰れているものだけ拾う
    if (!control && tops.length < 3) continue;
    out.push({ kind: 'wrap', role: control ? '操作部品' : 'セル・説明', text, lines: tops.length, where: path.join(' > '), width: Math.round(box.width), font: getComputedStyle(el).fontSize });
  }
  const sw = document.documentElement.scrollWidth;
  if (sw > innerWidth + 1) {
    // どの要素が押し広げているか(いちばん右に出ているもの)
    let worst = null;
    for (const e of document.querySelectorAll('body *')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.right > innerWidth + 1 && (!worst || r.right > worst.r)) worst = { r: r.right, e }; }
    out.push({ kind: 'overflow', text: 'ページ幅 ' + sw + ' > 画面 ' + innerWidth, lines: 0, where: worst ? worst.e.tagName.toLowerCase() + (typeof worst.e.className === 'string' && worst.e.className ? '.' + worst.e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') : '', width: sw, font: '' });
  }
  return out;
})()`;

/** 結果をまとめて書き出す。同じ部品・同じ文字は 1 件にし、出た場所(ページ@幅)を並べる */
export function writeReport(hits, out, title) {
  const groups = new Map();
  for (const h of hits) {
    const key = `${h.kind}|${h.where}|${h.kind === 'wrap' ? h.text : ''}`;
    h.role ||= '';
    const g = groups.get(key) || groups.set(key, { ...h, at: [] }).get(key);
    g.at.push(`${h.page}@${h.w}`);
  }
  // PC の幅(1024px 以上)で出るものを先に
  const pc = (g) => g.at.some((x) => Number(x.split('@')[1]) >= 1024);
  const list = [...groups.values()].sort((a, b) => Number(pc(b)) - Number(pc(a)) || (a.role > b.role ? -1 : a.role < b.role ? 1 : 0) || b.at.length - a.at.length);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(`${out}/label-wrap.json`, JSON.stringify(list, null, 1) + '\n');
  const widthsOf = (g) => [...new Set(g.at.map((x) => x.split('@')[1]))].sort((a, b) => a - b).join('・');
  const pagesOf = (g) => { const p = [...new Set(g.at.map((x) => x.split('@')[0]))]; return p.slice(0, 3).join(' ') + (p.length > 3 ? ` ほか ${p.length - 3}` : ''); };
  fs.writeFileSync(`${out}/label-wrap.md`, [`# ${title}`, '', `- 折り返し ${list.filter((g) => g.kind === 'wrap').length} 種類 / 横はみ出し ${list.filter((g) => g.kind === 'overflow').length} 種類`, '', '| 種類 | 文字 | 行 | 部品 | 幅 px | 文字の大きさ | 出た画面幅 | ページ |', '| --- | --- | --- | --- | --- | --- | --- | --- |', ...list.map((g) => `| ${g.kind === 'wrap' ? `折り返し(${g.role})` : '横はみ出し'} | ${g.text} | ${g.lines || ''} | ${g.where.replace(/\|/g, '/')} | ${g.width} | ${g.font} | ${widthsOf(g)} | ${pagesOf(g)} |`), ''].join('\n'));
  return list;
}

if (process.argv[1]?.endsWith('check-label-wrap.mjs')) {
  let paths = arg('paths') ? arg('paths').split(',') : [];
  if (!paths.length) {
    const xml = await fetch(`${BASE}/sitemap.xml`).then((r) => r.text());
    paths = [...xml.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
  }
  console.log(`${paths.length} ページ × ${WIDTHS.length} 幅 を ${BASE} で調べます`);
  const hits = [];
  let br = await launch();
  let page = await br.page();
  const consent = `(() => { localStorage.setItem('consent:v1', JSON.stringify({ status: 'deny', timestamp: Date.now() })); return true; })()`;
  await page.goto(`${BASE}/robots.txt`, { width: 1280, height: 900, settle: 200 });
  await page.eval(consent);
  let done = 0;
  for (const p of paths) {
    try {
      await page.goto(BASE + p, { width: WIDTHS[0], height: HEIGHT(WIDTHS[0]), settle: 1800 });
      for (const w of WIDTHS) {
        await page.size(w, HEIGHT(w));
        await page.sleep(450);
        for (const h of await page.eval(FIND)) hits.push({ ...h, page: p, w });
      }
    } catch (e) {
      console.log(`  開けず ${p}: ${String(e.message).slice(0, 80)}`);
      await br.close().catch(() => {});
      br = await launch();
      page = await br.page();
      await page.goto(`${BASE}/robots.txt`, { width: 1280, height: 900, settle: 200 });
      await page.eval(consent);
    }
    if (++done % 25 === 0) {
      console.log(`  ${done} / ${paths.length}  これまで ${hits.length} 件`);
      writeReport(hits, OUT, `短い文字の折り返し・横はみ出し(途中 ${done} / ${paths.length})`);
    }
  }
  await br.close();
  const list = writeReport(hits, OUT, `短い文字の折り返し・横はみ出し(${paths.length} ページ × ${WIDTHS.join('・')}px)`);
  console.log(`折り返し ${list.filter((g) => g.kind === 'wrap').length} 種類 / 横はみ出し ${list.filter((g) => g.kind === 'overflow').length} 種類\n-> ${OUT}/label-wrap.md`);
}
