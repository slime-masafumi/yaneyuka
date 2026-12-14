// 広告相談フォームへ移ったとき、見出しと最初の選択欄が見えることを実際のブラウザで確かめる。
//   BASE=http://localhost:3200 node scripts/test-advertise-scroll.mjs   (既定は http://localhost:3100)
//
// 2026-12-15: 390×844 で ALC のページから「掲載のご案内」を押すと、フォームの途中(連絡先の欄)に着地し、
// 必須の「ご相談の内容」が画面の上 455px に隠れていた。
// 確かめること(375・390・430・768・1280・1440px):
//   - URL を直接開く / ALC のページの協賛枠から / 表の上の「メーカーの方へ」から / 案内ページの中のボタンから
//   - 「掲載のご相談」の見出しが画面の上のほうにあり、ほかの部品の下に隠れていない
//   - 最初の必須の欄(ご相談の内容)が画面の中にある
//   - 引き継いだ分類・小分類・掲載位置が入っている
//   - 入力を始めたあと・自分でスクロールしたあとに、勝手に位置が戻らない
//   - ブラウザの「戻る」で元のページに戻れる
import { launch } from './lib/cdp.mjs';

const BASE = process.env.BASE || 'http://localhost:3100';
const WIDTHS = [[375, 812], [390, 844], [430, 932], [768, 1024], [1280, 720], [1440, 900]];
const DIRECT = '/advertise/?category=exterior-wall&subcategory=alc&placement=sidebar#contact';

const STATE = `(() => {
  const h = document.getElementById('contact-h');
  const plan = document.querySelector('#contact select[name="plan"]');
  if (!h || !plan) return { missing: true, path: location.pathname + location.search + location.hash };
  const hr = h.getBoundingClientRect();
  const pr = plan.getBoundingClientRect();
  const top = document.elementFromPoint(Math.min(hr.left + 8, innerWidth - 2), Math.max(hr.top + hr.height / 2, 1));
  return {
    path: location.pathname + location.search + location.hash,
    headTop: Math.round(hr.top), planTop: Math.round(pr.top), planBottom: Math.round(pr.bottom), vh: innerHeight,
    covered: !(top && (h.contains(top) || top.contains(h) || document.getElementById('contact').contains(top))),
    category: document.querySelector('#contact select[name="category"]').value,
    sub: document.querySelector('#contact input[name="subcategory"]').value,
    placement: document.querySelector('#contact input[name="placement"]').value,
  };
})()`;

let bad = 0;
const check = (label, ok, detail) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(detail)}`}`);
};
/** 見出しが画面の上 1/3 までにあり、隠れておらず、最初の必須の欄が画面の中にある */
const landed = (s) => !s.missing && s.headTop >= 0 && s.headTop <= s.vh / 3 && !s.covered && s.planTop > 0 && s.planBottom <= s.vh;

const b = await launch();
try {
  const page = await b.page();
  const waitFor = async (expr, ms = 15000) => {
    for (let t = 0; t < ms; t += 250) {
      if (await page.eval(expr)) return true;
      await page.sleep(250);
    }
    return false;
  };
  for (const [w, h] of WIDTHS) {
    // 1. URL を直接開く
    await page.goto(BASE + DIRECT, { width: w, height: h, settle: 3600 });
    let s = await page.eval(STATE);
    check(`${w}px 直接開く: 見出しと最初の欄が見える(見出し ${s.headTop}px・欄 ${s.planTop}px)`, landed(s), s);
    check(`${w}px 直接開く: 外壁材 / ALC / 協賛枠を引き継ぐ`, s.category === '外壁材' && s.sub === 'ALC' && s.placement === '建材ページの協賛枠', s);

    // 5. 自分でスクロールし、入力を始めたあとに位置が戻らない
    const moved = await page.eval(`(async () => {
      window.dispatchEvent(new Event('pointerdown'));
      const sc = [document.scrollingElement, document.getElementById('yy-main-scroll')].find((e) => e && e.scrollHeight > e.clientHeight + 10) || document.scrollingElement;
      sc.scrollTop += 260;
      await new Promise((r) => setTimeout(r, 900)); // なめらかに動く設定のとき、動き終わるのを待つ
      const before = sc.scrollTop;
      const el = document.querySelector('#contact input[name="company"]');
      el.focus({ preventScroll: true });
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'テスト');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 3400));
      return { before, after: sc.scrollTop };
    })()`);
    check(`${w}px 入力を始めたあと、位置が勝手に戻らない`, Math.abs(moved.after - moved.before) <= 2, moved);

    // 2. ALC のページの協賛枠(掲載のご案内)から
    for (const [name, selector, placement] of [['協賛枠の「掲載のご案内」', '.yy-adslot--sidebar a[href*="/advertise/"]', '建材ページの協賛枠'], ['表の上の「メーカーの方へ」', '.yy-mk2-head a.yy-mk2-reg', '']]) {
      await page.goto(`${BASE}/exterior-wall/alc/`, { width: w, height: h, settle: 500 });
      await waitFor(`!!document.querySelector(${JSON.stringify(selector)}) && document.querySelectorAll('.yy-mk__row[data-maker]').length > 0`);
      await page.sleep(500);
      const href = await page.eval(`(() => { const a = document.querySelector(${JSON.stringify(selector)}); if (!a) return null; a.scrollIntoView({ block: 'center' }); a.click(); return a.getAttribute('href'); })()`);
      if (!href) {
        // エミュレーター(dev:emu)では協賛枠に確認用の広告が入るので、掲載の案内は出ない。本番のビルド(3100)で確かめる
        check(`${w}px ${name}: リンクがある`, /3200/.test(BASE), 'リンクが見つからない');
        continue;
      }
      await waitFor(`location.pathname === '/advertise/' && !!document.getElementById('contact-h')`);
      await page.sleep(3600);
      s = await page.eval(STATE);
      check(`${w}px ${name}から: 見出しと最初の欄が見える(見出し ${s.headTop}px・欄 ${s.planTop}px)`, landed(s), { href, ...s });
      check(`${w}px ${name}から: 引き継ぎ`, s.category === '外壁材' && s.sub === 'ALC' && s.placement === placement, s);
    }
    // 6. 戻る
    await page.eval(`history.back()`);
    check(`${w}px 「戻る」で ALC のページに戻る`, await waitFor(`location.pathname === '/exterior-wall/alc/'`, 8000), await page.eval('location.pathname'));

    // 4. 案内ページの中の「掲載について相談する」
    await page.goto(`${BASE}/advertise/`, { width: w, height: h, settle: 1500 });
    await page.eval(`document.querySelector('.yy-adv-hero__cta a[href="#contact"]').click()`);
    await page.sleep(3600);
    s = await page.eval(STATE);
    check(`${w}px ページ内の「掲載について相談する」から(見出し ${s.headTop}px・欄 ${s.planTop}px)`, landed(s), s);
  }
} finally {
  await b.close();
}
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
