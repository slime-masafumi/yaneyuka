// npm run build → next start の環境で実行する。ホームから画面を切り替えた場合も確認。
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';

const base = process.env.BASE || 'http://localhost:3100';
const pages = [
  ['/', '.yy-hp'], ['/materials/', '.yy-mats__drawing'], ['/exterior-wall/alc/', '.yy-mk'],
  ['/calc/', '.yy-shortcuts'], ['/calc/condensation/', '.yy-sheet'],
  ['/news/', '.yy-newspage'], ['/lookup/', '.yy-di-home'], ['/karte/', '.yy-kt'],
  ['/advertise/', '.yy-adv-hero'], ['/products/sample-alc-panel/', '.yy-prod__head'],
  ['/?m=general-index', '.yy-tix'], ['/?m=external-index', '.yy-tix'], ['/?m=design-index', '.yy-shortcuts'],
];
const browser = await launch();
try {
  const page = await browser.page();
  await page.preload("localStorage.setItem('consent:v1',JSON.stringify({status:'deny',timestamp:Date.now()}))");
  async function waitFor(selector) {
    const present = '!!document.querySelector(' + JSON.stringify(selector) + ')';
    for (let i = 0; i < 50; i++) {
      if (await page.eval(present)) return;
      await page.sleep(150);
    }
    assert.fail('表示待ちの時間切れ ' + selector);
  }
  for (const width of [1440, 390]) {
    let reference;
    for (const [path, selector] of pages) {
      await page.goto(base + path, { width, height: 900, settle: 450 });
      await waitFor(selector);
      const label = path + ' @' + width;
      const result = await page.eval(`(async () => {
        await document.fonts.ready;
        const main = document.querySelector('#yy-main-scroll');
        const style = selector => getComputedStyle(document.querySelector(selector));
        const images = [...main.querySelectorAll('.yy-mats__drawing, .yy-shortcuts img, .yy-matnav__index img')];
        for (const img of images) img.loading = 'eager';
        await Promise.all(images.map(img => img.decode()));
        return {
          chrome: [getComputedStyle(main).backgroundColor, style('.yy-shell__cols').padding,
            getComputedStyle(document.body).getPropertyValue('--nav-height'),
            innerWidth >= 1024 ? style('.left-column').backgroundColor : style('.yy-mhead__bar').backgroundColor],
          overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
          images: new Set(images.map(img => img.src)).size,
        };
      })()`);
      reference ??= result.chrome;
      assert.deepEqual(result.chrome, reference, label);
      assert.equal(result.chrome[0], 'rgb(246, 246, 242)', label);
      if (width >= 1024) assert.equal(result.chrome[3], 'rgb(18, 20, 19)', label);
      assert.ok(result.overflow <= 1, label + ' 横はみ出し ' + result.overflow);
      if (width >= 1024 && path.startsWith('/calc/')) {
        assert.equal(await page.eval(`document.querySelector('.yy-rail__item[aria-current="page"]')?.innerText.trim()`), '設計ツール', label);
      }
      if (selector === '.yy-shortcuts') assert.equal(result.images, 8, label);
      if (path === '/materials/') assert.equal(result.images, 16, label);
      if (path === '/exterior-wall/alc/') assert.equal(result.images, 1, label);
    }
    await page.click('.yy-shortcuts button:nth-child(2)');
    await waitFor('.yy-cond');
    console.log(width + 'px 共通表示 ' + pages.length + ' 画面、設計ツール → 結露検討 OK');
  }
} finally {
  await browser.close();
}
