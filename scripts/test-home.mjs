// 本番用ビルドを next start -p 3100 で起動した後に npm run test:home
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';

const base = process.env.BASE || 'http://localhost:3100';
const widths = [1440, 1366, 1280, 1279, 1024, 901, 768, 751, 640, 390, 360, 320];
const browser = await launch();
try {
  const page = await browser.page();
  await page.preload("localStorage.setItem('consent:v1',JSON.stringify({status:'deny', timestamp:Date.now()}))");
  await page.goto(base + '/', { width: 1440, height: 900 });
  const counts = await page.eval(`(async () => {
    const images = [...document.querySelectorAll('.yy-hp__photo, .yy-hp__art')];
    for (const img of images) img.loading = 'eager';
    for (const sel of ['.yy-hp__find', '.yy-hp__maker']) {
      const bg = getComputedStyle(document.querySelector(sel)).backgroundImage;
      const img = new Image();
      img.src = bg.split('url("')[1].split('"')[0];
      images.push(img);
    }
    await Promise.all(images.map(img => img.decode()));
    return {
      materials: document.querySelectorAll('.yy-hp__mats a').length,
      tools: document.querySelectorAll('.yy-hp__toollist a').length,
      illustrations: new Set(images.map(img => img.src)).size,
      maker: document.querySelector('.yy-hp__maker').pathname,
      sidebar: getComputedStyle(document.querySelector('.left-column')).backgroundColor
    };
  })()`);
  assert.deepEqual(counts, { materials: 16, tools: 8, illustrations: 26, maker: '/advertise/', sidebar: 'rgb(18, 20, 19)' });

  for (const width of widths) {
    await page.size(width, width === 1440 ? 900 : 844, width < 768, width === 390 ? 2 : 1);
    await page.sleep(240);
    const issues = await page.eval(`(async () => {
      await document.fonts.ready;
      const bad = [];
      const root = document.querySelector('.yy-hp');
      if (document.documentElement.scrollWidth > innerWidth || root.scrollWidth > root.clientWidth + 1) bad.push('横はみ出し');
      for (const el of root.querySelectorAll('.yy-hp__name, .yy-hp__gates b, .yy-hp__gates span, .yy-sec__title')) {
        if (el.scrollWidth > el.clientWidth + 1 || el.offsetHeight > parseFloat(getComputedStyle(el).lineHeight) * 1.5) bad.push(el.textContent);
      }
      const mat = root.querySelector('.yy-hp__mat').getBoundingClientRect();
      const tools = root.querySelector('.yy-hp__tools').getBoundingClientRect();
      if (innerWidth > 900 ? tools.left < mat.right : tools.top < mat.bottom) bad.push('建材とツールの並び');
      return bad;
    })()`);
    assert.deepEqual(issues, [], width + 'px ' + issues.join(', '));
    if (width === 1440 || width === 390) {
      await page.click('.yy-hp .yy-ss__examples button');
      // 初回入力で初めて検索索引がロードされる。読み込み中と、候補が隠れた状態を区別する。
      const option = '.yy-hp .yy-ss__panel:not([hidden]) [role=option]';
      for (let i = 0; i < 50; i++) {
        if (await page.eval(`!!document.querySelector('${option}')`)) break;
        await page.sleep(100);
      }
      const visible = await page.eval(`(() => {
        const row = document.querySelector('${option}');
        if (!row) return '候補なし';
        const r = row.getBoundingClientRect();
        const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return row.contains(target) ? 'ok' : '手前の要素 ' + target?.className;
      })()`);
      assert.equal(visible, 'ok', width + 'px 検索候補が押せない ' + visible);
      await page.click('.yy-hp .yy-ss__clear');
    }
    console.log('ok', width + 'px');
  }
} finally {
  await browser.close();
}
