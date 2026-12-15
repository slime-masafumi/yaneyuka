// 広告の計測を、実際のブラウザ操作で確かめる(エミュレーター専用)。
//   先に: プレビューの firebase-emulators と yaneyuka-emu(npm run emulators → npm run dev:emu)
//   node scripts/test-ad-browser.mjs        (http://localhost:3200。確認用の広告と製品が入っている)
//
// 2026-12-15 の再監査で見つかったものを、画面の操作で確かめる:
//   - 右クリックでは数えない / 左クリック・中クリック・Enter は 1 回ずつ(製品の資料リンクと広告)
//   - クッキーの案内で「拒否」:
//       広告が表示されて送信待ちがある → 拒否 → ページを移る … 何も送られない
//       拒否のあと、広告を押して製品ページを開く ………………… 何も送られない・広告を押した印も残らない
//       別のタブで拒否 → 元のタブでページを移る ……………… 元のタブからも送られない
//       拒否のあと同意に戻す ……………………………………… 拒否する前に押した広告は、広告の成果にならない
//   - 広告を押して製品ページを開く → 広告から(1 回)。再読み込み → 再訪(広告の成果に入れない)
// 送信は、ページが /api/track へ送ろうとした中身を横取りして数える(エミュレーターへの送信はそのまま通す)。
import fs from 'node:fs';
import { launch } from './lib/cdp.mjs';

const BASE = process.env.BASE || 'http://localhost:3200';
const ALC = `${BASE}/exterior-wall/alc/`;
const PRODUCT = `${BASE}/products/emu-test-product/`;

// /api/track への送信を横取りして、localStorage(タブ・ページをまたいで残る)にためる
const SPY = `(() => {
  const KEY = '__yy_sent';
  const push = (body) => {
    try {
      const add = (text) => { const list = JSON.parse(localStorage.getItem(KEY) || '[]'); for (const e of JSON.parse(text).events || []) list.push({ e: e.e, p: e.p, at: Date.now() }); localStorage.setItem(KEY, JSON.stringify(list)); };
      if (typeof body === 'string') add(body); else if (body && body.text) body.text().then(add);
    } catch {}
  };
  const beacon = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (url, body) => { if (String(url).includes('/api/track')) push(body); return beacon(url, body); };
  const f = window.fetch;
  window.fetch = (url, init) => { if (String(url).includes('/api/track')) push(init && init.body); return f(url, init); };
})()`;

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** エミュレーターの Firestore に残った、きょうの集計(by = 出来事と条件ごとの合計) */
const PROJECT = JSON.parse(fs.readFileSync(".firebaserc", "utf8")).projects.default;
const DAY = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
async function stored() {
  const r = await fetch('http://127.0.0.1:8080/v1/projects/' + PROJECT + '/databases/(default)/documents/site_events_daily/' + DAY, { headers: { Authorization: "Bearer owner" } });
  if (!r.ok) return {};
  const by = (await r.json()).fields?.by?.mapValue?.fields || {};
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, Number(v.integerValue || 0)]));
}
const before = await stored();

let bad = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};
const FLUSH = 6500; // 送信は 5 秒ごと

// ONLY=9,11 のように渡すと、その番目の場面だけを走らせる(直したところだけ確かめ直すとき)
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean).map(Number);
let sessionNo = 0;
async function session(fn) {
  sessionNo++;
  if (ONLY.length && !ONLY.includes(sessionNo)) return;
  console.log(`── 場面 ${sessionNo} ──`);
  const b = await launch();
  try {
    await fn(b);
  } finally {
    await b.close();
  }
}
async function open(b) {
  const page = await b.page();
  // 画面なしの Chrome のままだと、/api/track が機械的なアクセスとして捨てる(集計まで確かめられない)。ふつうの Chrome を名乗る
  await page.userAgent(UA);
  await page.preload(SPY);
  page.sent = async () => JSON.parse((await page.eval(`localStorage.getItem('__yy_sent') || '[]'`)) || '[]');
  page.clearSent = () => page.eval(`localStorage.setItem('__yy_sent', '[]')`);
  page.waitFor = async (expr, ms = 20000) => {
    for (let t = 0; t < ms; t += 250) {
      if (await page.eval(expr)) return true;
      await page.sleep(250);
    }
    return false;
  };
  page.choose = (text) => page.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);
  return page;
}
const count = (list, e, where = () => true) => list.filter((x) => x.e === e && where(x.p)).length;
const AD_EVENTS = (list) => list.filter((x) => /^(ad_|product_view|maker_)/.test(x.e)).map((x) => x.e);

/* ── 1. 右クリック・中クリック・Enter(製品の資料リンク)── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(PRODUCT, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.choose('同意する');
  await page.sleep(FLUSH);
  await page.clearSent();
  const CATALOG = 'a.yy-prod__doc[href*="catalog"]';
  // 新しいタブで example.com が開くと確認の邪魔になるので、押したあとの移動だけ止める(React の処理は先に走る)
  await page.eval(`(() => { for (const t of ['click', 'auxclick']) document.addEventListener(t, (e) => { if (e.target.closest && e.target.closest('a.yy-prod__doc')) e.preventDefault(); }, false); document.addEventListener('contextmenu', (e) => e.preventDefault(), false); return true; })()`);
  const n = async () => count(await page.sent(), 'maker_catalog_click');
  await page.click(CATALOG, 'right');
  await page.sleep(FLUSH);
  check('資料リンク: 右クリックだけ → 0', await n(), 0);
  await page.click(CATALOG, 'left');
  await page.sleep(FLUSH);
  check('資料リンク: 通常のクリック 1 回 → 1', await n(), 1);
  await page.click(CATALOG, 'middle');
  await page.sleep(FLUSH);
  check('資料リンク: 中クリック 1 回 → 1(計 2)', await n(), 2);
  await page.enter(CATALOG);
  await page.sleep(FLUSH);
  check('資料リンク: キーボードの Enter → 1(計 3)', await n(), 3);
  await page.click(CATALOG, 'right');
  await page.click(CATALOG, 'right');
  await page.sleep(FLUSH);
  check('資料リンク: 右クリックを重ねても増えない(計 3 のまま)', await n(), 3);
});

/* ── 2. 広告: 右クリックは数えない。押して製品ページへ → 広告から 1 回。再読み込み → 再訪 ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.choose('同意する');
  await page.eval(`document.addEventListener('contextmenu', (e) => e.preventDefault(), false)`);
  await page.sleep(2500); // 視認表示(50%・1 秒)
  await page.click('.yy-ad a.yy-ad__link', 'right');
  await page.sleep(FLUSH);
  let sent = await page.sent();
  check('広告: 表示 1・視認表示 1、右クリックだけではクリック 0', [count(sent, 'ad_impression'), count(sent, 'ad_viewable'), count(sent, 'ad_click'), count(sent, 'ad_viewed_click')], [1, 1, 0, 0]);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.waitFor(`location.pathname === '/products/emu-test-product/' && document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH);
  sent = await page.sent();
  check('広告を押して製品ページへ: クリック 1・クリックされた視認表示 1', [count(sent, 'ad_click'), count(sent, 'ad_viewed_click'), count(sent, 'ad_early_click')], [1, 1, 0]);
  check('その製品ページの閲覧は「広告から」1 回', [count(sent, 'product_view', (p) => p.via === 'ad' && p.ad === 'emu-test-alc'), count(sent, 'product_view')], [1, 1]);
  // 再読み込み
  await page.goto(PRODUCT, { settle: 500 });
  await page.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH);
  sent = await page.sent();
  check('開き直した閲覧は「広告に触れたあとの再訪」(広告からは 1 回のまま)', [count(sent, 'product_view', (p) => p.via === 'ad'), count(sent, 'product_view', (p) => p.via === 'post-ad')], [1, 1]);
});

/* ── 3. 対照: 同意も拒否もしないとき、広告の表示は送られる(= 下の「送られない」が、ためていないからではないこと)── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.sleep(FLUSH + 1500);
  check('対照(案内でまだ選んでいない): 広告の表示は送られる', count(await page.sent(), 'ad_impression'), 1);
});

/* ── 4. 広告が表示されて送信待ち → 拒否 → ページを移る ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 300 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.sleep(1600); // 表示・視認表示が送信待ちに入る(送信は最初の出来事から 5 秒後)
  const before = (await page.sent()).length;
  check('拒否する前には、まだ何も送っていない(送信待ち)', before, 0);
  check('「拒否する」を押せた', await page.choose('拒否する'), true);
  // サイトの中を移る(リンク)→ さらに別のページを開く
  await page.eval(`document.querySelector('a[href="/materials/"]').click()`);
  await page.sleep(FLUSH);
  await page.goto(`${BASE}/about/`, { settle: 500 });
  await page.sleep(FLUSH);
  check('拒否 → ページ移動: 何も送られない', (await page.sent()).map((x) => x.e), []);

  /* ── 5. 拒否のあと: 広告を押す → 製品ページ ── */
  await page.goto(ALC, { settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.sleep(2000);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.waitFor(`location.pathname === '/products/emu-test-product/' && document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.eval(`document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a.yy-prod__doc')) e.preventDefault(); }, false)`);
  await page.click('a.yy-prod__doc[href*="catalog"]', 'left');
  await page.sleep(FLUSH);
  check('拒否 → 広告クリック → 製品閲覧 → 資料: 何も送られない', (await page.sent()).map((x) => x.e), []);
  check('拒否のあいだ、広告を押した印を残さない', await page.eval(`localStorage.getItem('yy-ad-ref')`), null);

  /* ── 6. 同意に戻す → 製品ページを開く: 拒否のあいだの広告クリックは、広告の成果にならない ── */
  await page.eval(`localStorage.setItem('consent:v1', JSON.stringify({ status: 'all', timestamp: Date.now() }))`);
  await page.goto(PRODUCT, { settle: 500 });
  await page.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH);
  const sent = await page.sent();
  check('同意に戻したあとの閲覧は送られるが、「広告から」にも「再訪」にもならない', [count(sent, 'product_view'), count(sent, 'product_view', (p) => p.via === 'ad' || p.via === 'post-ad')], [1, 0]);
});

/* ── 7. 同意していて広告を押したあとで拒否 → 同意に戻す: 拒否する前の広告クリックも、広告の成果にしない ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.sleep(2200);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.waitFor(`location.pathname === '/products/emu-test-product/'`);
  await page.sleep(800);
  check('広告を押した印がある(同意も拒否もしていない)', (await page.eval(`localStorage.getItem('yy-ad-ref')`)) !== null, true);
  await page.choose('拒否する');
  await page.sleep(300);
  check('拒否した瞬間に、広告を押した印を消す', await page.eval(`localStorage.getItem('yy-ad-ref')`), null);
  await page.sleep(FLUSH);
  check('押してから拒否するまでに送信待ちだったものは送られない', AD_EVENTS(await page.sent()), []);
});

/* ── 8. 別のタブで拒否 → 元のタブでページを移る ── */
await session(async (b) => {
  // 別のタブを先に用意しておく(元のタブの送信待ちが 5 秒で送られる前に拒否するため)
  const other = await open(b);
  await other.goto(`${BASE}/about/`, { width: 1280, height: 800, settle: 800 });
  await other.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === '拒否する')`);
  await other.sleep(FLUSH); // 別のタブ自身の画面表示が送られるのを待ってから、記録を空にする
  await other.clearSent();
  const a = await open(b);
  await a.goto(ALC, { width: 1440, height: 900, settle: 300 });
  await a.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await a.sleep(1500); // 元のタブに送信待ちがある
  check('元のタブは、まだ何も送っていない(送信待ち)', (await a.sent()).length, 0);
  check('別のタブで「拒否する」を押せた', await other.choose('拒否する'), true);
  await a.sleep(400);
  await a.eval(`document.querySelector('a[href="/materials/"]').click()`);
  await a.sleep(FLUSH);
  await a.goto(`${BASE}/exterior-wall/alc/`, { settle: 500 });
  await a.sleep(FLUSH);
  check('別のタブで拒否 → 元のタブでページ移動: どのタブからも送られない', (await a.sent()).map((x) => x.e), []);
});

/* ── 9. サーバーに残った集計(Firestore エミュレーター)。この実行で増えた分 ── */
if (!ONLY.length) {
  await new Promise((r) => setTimeout(r, 1500));
  const after = await stored();
  const delta = (match) => Object.entries(after).filter(([k]) => match(k)).reduce((n, [k, v]) => n + v - (before[k] || 0), 0);
  const ev = (name, cond = () => true) => delta((k) => k.split("|")[0] === name && cond(k));
  const n = { impression: ev("ad_impression"), viewable: ev("ad_viewable"), viewedClick: ev("ad_viewed_click"), click: ev("ad_click"), early: ev("ad_early_click"), viewAd: ev("product_view", (k) => /\|via=ad(\||$)/.test(k)), viewPostAd: ev("product_view", (k) => /via=post-ad/.test(k)), catalog: ev("maker_catalog_click") };
  console.log("   集計に残った増分:", JSON.stringify(n));
  check("集計: 資料(カタログ)への遷移は 3(左クリック・中クリック・Enter。右クリック 3 回は 0)", n.catalog, 3);
  check("集計: 広告から来た製品ページの閲覧は 1、開き直しは再訪に 1", [n.viewAd, n.viewPostAd], [1, 1]);
  check("集計: クリックされた視認表示 ≦ 視認表示 ≦ 表示(クリック率は 100% を超えない)", n.viewedClick >= 1 && n.viewedClick <= n.viewable && n.viewable <= n.impression, true);
  check("集計: 延べクリックは 1(右クリックは入らない)、視認前クリックは 0", [n.click, n.early], [1, 0]);
}

/* ═════ 2026-12-15 (2) の再監査で足した確認(ここから下は、上の集計の増分には入れない) ═════ */
const consent = (page, status) => page.eval(`(() => { localStorage.setItem('consent:v1', JSON.stringify({ status: ${JSON.stringify(status)}, timestamp: Date.now() })); window.dispatchEvent(new Event('yy-consent')); return true; })()`);
const stopLinks = (page, selector) => page.eval(`(() => { for (const t of ['click', 'auxclick']) document.addEventListener(t, (e) => { if (e.target.closest && e.target.closest(${JSON.stringify(selector)})) e.preventDefault(); }, false); document.addEventListener('contextmenu', (e) => e.preventDefault(), false); return true; })()`);
const viaOf = (list, e) => list.filter((x) => x.e === e).map((x) => x.p.via);

/* ── 10. 広告 → 製品ページ → 拒否 → 同じページのまま再同意 → カタログ ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.choose('同意する');
  await page.sleep(2200);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.waitFor(`location.pathname === '/products/emu-test-product/' && document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH);
  check('再同意の確認の前提: この閲覧は「広告から」', viaOf(await page.sent(), 'product_view'), ['ad']);
  await consent(page, 'deny');
  await page.sleep(400);
  check('拒否で、端末の印が消える', await page.eval(`localStorage.getItem('yy-ad-ref')`), null);
  await consent(page, 'all');
  await page.sleep(400);
  await stopLinks(page, 'a.yy-prod__doc');
  await page.clearSent();
  await page.click('a.yy-prod__doc[href*="catalog"]', 'left');
  await page.sleep(FLUSH);
  const sent = await page.sent();
  check('同じページのまま再同意したあとのカタログは送られるが、広告の成果(ad)にも再訪(post-ad)にもならない', [count(sent, 'maker_catalog_click'), viaOf(sent, 'maker_catalog_click').filter((v) => v === 'ad' || v === 'post-ad').length, sent.filter((x) => x.e === 'maker_catalog_click' && x.p.ad).length], [1, 0, 0]);
});

/* ── 11. 別のタブで拒否 → 元のタブ(製品ページに居たまま)で再同意 → カタログ ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.choose('同意する');
  await page.sleep(2200);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.waitFor(`location.pathname === '/products/emu-test-product/' && document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH);
  const other = await open(b);
  await other.goto(`${BASE}/about/`, { width: 1280, height: 800, settle: 1200 });
  await consent(other, 'deny');
  await page.sleep(800);
  await consent(other, 'all');
  await page.sleep(800);
  await stopLinks(page, 'a.yy-prod__doc');
  await page.clearSent();
  await page.click('a.yy-prod__doc[href*="catalog"]', 'left');
  await page.sleep(FLUSH);
  const sent = (await page.sent()).filter((x) => x.e === 'maker_catalog_click');
  check('別のタブで拒否 → 再同意。元のタブのカタログも、広告の成果にならない', [sent.length, sent.filter((x) => x.p.via === 'ad' || x.p.via === 'post-ad' || x.p.ad).length], [1, 0]);
});

/* ── 12. サイト内の製品ページへの広告: 右クリック 0・中クリック 1・Enter 1。別のタブで開いた閲覧は「広告から」 ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.choose('同意する');
  await page.eval(`(() => { document.addEventListener('contextmenu', (e) => e.preventDefault(), false); return true; })()`);
  await page.sleep(2500);
  await page.click('.yy-ad a.yy-ad__link', 'right');
  await page.sleep(FLUSH);
  check('サイト内広告: 右クリックだけ → 0', count(await page.sent(), 'ad_click'), 0);
  await page.click('.yy-ad a.yy-ad__link', 'middle');
  await page.sleep(FLUSH);
  check('サイト内広告: 中クリック 1 回 → 1(元のページは動かない)', [count(await page.sent(), 'ad_click'), await page.eval('location.pathname')], [1, '/exterior-wall/alc/']);
  // 中クリックでブラウザが開いた新しいタブが、製品ページを読み込む。その閲覧が「広告から」と判定されると、印が「使用済み」になる
  // (使用済みにするのは「広告から」と決めたときだけ。src/lib/adAttribution.ts)
  await page.waitFor(`(JSON.parse(localStorage.getItem('yy-ad-ref') || '[]')[0] || {}).used === true`, 15000);
  const ref = JSON.parse((await page.eval(`localStorage.getItem('yy-ad-ref')`)) || '[]');
  check('中クリックで開いた別のタブの製品ページが「広告から」と判定される(印が使用済みになる)', ref.map((r) => [r.product, r.used]), [['emu-test-product', true]]);
  // そのあとで、もう 1 つタブを開いて同じ製品を見ても、広告からの閲覧は増えない(広告のクリック 1 回につき 1 回)
  const tab = await open(b);
  await tab.goto(PRODUCT, { width: 1440, height: 900, settle: 500 });
  await tab.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await tab.sleep(FLUSH);
  check('さらに別のタブで開いた閲覧は「広告に触れたあとの再訪」', viaOf(await tab.sent(), 'product_view'), ['post-ad']);
  // Enter(元のタブ。押すと製品ページへ移る)
  await page.clearSent();
  await page.enter('.yy-ad a.yy-ad__link');
  await page.waitFor(`location.pathname === '/products/emu-test-product/'`);
  await page.sleep(FLUSH);
  const sent = await page.sent();
  check('サイト内広告: キーボードの Enter → 1。移った先の閲覧は「広告から」', [count(sent, 'ad_click'), viaOf(sent, 'product_view')], [1, ['ad']]);
});

/* ── 13. 外部サイトへの広告(ECP の確認用広告): 左 1・中 1・Enter 1・右 0 ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(`${BASE}/exterior-wall/ecp/`, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad[data-ad="emu-test-pc"] a.yy-ad__link')`);
  await page.choose('同意する');
  await stopLinks(page, 'a.yy-ad__link');
  await page.sleep(2500);
  const A = '.yy-ad[data-ad="emu-test-pc"] a.yy-ad__link';
  const n = async () => count(await page.sent(), 'ad_click');
  await page.click(A, 'right');
  await page.sleep(FLUSH);
  check('外部広告: 右クリックだけ → 0', await n(), 0);
  await page.click(A, 'left');
  await page.sleep(FLUSH);
  check('外部広告: 左クリック → 1', await n(), 1);
  await page.click(A, 'middle');
  await page.sleep(FLUSH);
  check('外部広告: 中クリック → 1(計 2)', await n(), 2);
  await page.enter(A);
  await page.sleep(FLUSH);
  check('外部広告: Enter → 1(計 3)', await n(), 3);
});

/* ── 14. 端末別の配信: PC 限定はスマートフォンに出ない・スマートフォン限定は PC に出ない ── */
await session(async (b) => {
  const page = await open(b);
  const shown = async (w, h) => {
    await page.goto(`${BASE}/exterior-wall/ecp/`, { width: w, height: h, settle: 800 });
    await page.waitFor(`!!document.querySelector('.yy-adslot--sidebar .yy-ad')`);
    await page.sleep(600);
    return page.eval(`(() => { const ad = document.querySelector('.yy-adslot--sidebar .yy-ad'); const tb = document.querySelector('.yy-mk'); const a = ad.getBoundingClientRect(); const t = tb.getBoundingClientRect(); return { ids: [...document.querySelectorAll('.yy-ad[data-ad]')].map((e) => e.dataset.ad), where: a.top >= t.bottom - 1 ? '表の下' : a.right <= t.left + 1 || a.left >= t.right - 1 ? '表の横' : '?' }; })()`);
  };
  check('1440px(PC): PC 限定の広告だけ・表の横', await shown(1440, 900), { ids: ['emu-test-pc'], where: '表の横' });
  check('1280px(狭いノート PC): PC 限定の広告・表の下', await shown(1280, 800), { ids: ['emu-test-pc'], where: '表の下' });
  check('768px(タブレット): PC の区分・表の下', await shown(768, 1024), { ids: ['emu-test-pc'], where: '表の下' });
  check('390px(スマートフォン): スマートフォン限定の広告だけ・表の下', await shown(390, 844), { ids: ['emu-test-sp'], where: '表の下' });
  check('767px: スマートフォンの区分', (await shown(767, 1024)).ids, ['emu-test-sp']);
});

/* ── 15. ページを開いたまま、掲載の開始・終了の時刻をまたぐ(金属パネル仕上げの確認用広告: 6 秒後に開始・14 秒後に終了) ── */
await session(async (b) => {
  const page = await open(b);
  const t0 = Date.now();
  await page.goto(`${BASE}/exterior-wall/metal-panel/`, { width: 1440, height: 900, settle: 300 });
  const has = () => page.eval(`!!document.querySelector('.yy-ad[data-ad="emu-test-window"]')`);
  const loaded = await page.eval('performance.timeOrigin');
  const until = async (ms) => { const wait = loaded + ms - Date.now(); if (wait > 0) await page.sleep(wait); };
  await page.waitFor(`!!document.querySelector('.yy-adslot--sidebar')`, 5000);
  await until(4000);
  check('開始の前: 広告は出ず、掲載の案内が出る', [await has(), await page.eval(`!!document.querySelector('.yy-adslot--sidebar.is-empty')`)], [false, true]);
  await until(9500);
  check('開始の時刻を過ぎた: 読み込み直さなくても広告が出る', await has(), true);
  await until(17500);
  check('終了の時刻を過ぎた: 読み込み直さなくても広告が下がる', [await has(), await page.eval(`!!document.querySelector('.yy-adslot--sidebar.is-empty')`)], [false, true]);
  void t0;
});

/* ═════ 2026-12-15 (3) の再監査: 広告から着いたことを、リンクの合い札で確かめる ═════ */

/* ── 16. 合い札の付き方・消え方と、広告を押して移動をやめたあとの訪問 ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.choose('同意する');
  await page.sleep(2200);
  const href1 = await page.eval(`document.querySelector('.yy-ad a.yy-ad__link').getAttribute('href')`);
  check('広告のリンクに合い札が付いている(# の後ろ。パスは製品ページのまま)', /^\/products\/emu-test-product\/#ad=[a-z0-9]{6,20}$/.test(href1), true);
  // 押すが、移動はやめる(押した記録は残る)
  await page.eval(`(() => { document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a.yy-ad__link')) e.preventDefault(); }, true); return true; })()`);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.sleep(800);
  const ref = JSON.parse((await page.eval(`localStorage.getItem('yy-ad-ref')`)) || '[]');
  check('押した記録に、そのリンクの合い札が入る(未使用)', [ref.length, ref[0]?.used, '#ad=' + ref[0]?.n === href1.slice(href1.indexOf('#'))], [1, false, true]);
  await page.sleep(1200);
  check('押すたびに、リンクの合い札は作り直される', (await page.eval(`document.querySelector('.yy-ad a.yy-ad__link').getAttribute('href')`)) !== href1, true);
  check('移動はしていない', await page.eval('location.pathname'), '/exterior-wall/alc/');
  await page.sleep(FLUSH);
  await page.clearSent();

  // ③ 10 秒後に、合い札の無い URL を直接開く
  await page.sleep(3500);
  await page.goto(PRODUCT, { settle: 500 });
  await page.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH);
  check('③ 広告を押して移動をやめ、URL を直接開いた → 広告の成果 0(広告に触れたあとの訪問)', viaOf(await page.sent(), 'product_view'), ['post-ad']);
  check('   印は未使用のまま(広告からの到着として使っていない)', JSON.parse((await page.eval(`localStorage.getItem('yy-ad-ref')`)) || '[]')[0]?.used, false);

  // ④ ほかのサイトから / ⑤ Google から(参照元を付けて開く)
  // 参照元は http で付ける。確認環境は http://localhost なので、https の参照元はブラウザが落とす(https → http では送らない決まり)
  for (const [label, referrer, want] of [['④ ほかのサイトから', 'http://www.other-site.example/', 'post-ad'], ['⑤ Google 検索から', 'http://www.google.com/', 'search']]) {
    await page.clearSent();
    await page.goto(`${BASE}/about/`, { settle: 300 });
    await page.send('Page.navigate', { url: PRODUCT, referrer });
    await page.waitFor(`location.pathname === '/products/emu-test-product/' && document.querySelectorAll('a.yy-prod__doc').length > 0`);
    await page.sleep(FLUSH);
    check(`${label}開いた(参照元が届いている)→ ${want === 'search' ? '検索エンジン' : '広告の成果 0'}`, [await page.eval('document.referrer'), viaOf(await page.sent(), 'product_view')], [referrer, [want]]);
  }

  // 合い札の付いた URL を写して、別のタブで開く(押した記録の合い札と合う 1 回目だけが広告から)
  const token = JSON.parse((await page.eval(`localStorage.getItem('yy-ad-ref')`)) || '[]')[0]?.n;
  await page.clearSent();
  const t1 = await open(b);
  await t1.goto(`${PRODUCT}#ad=${token}`, { width: 1440, height: 900, settle: 500 });
  await t1.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await t1.sleep(FLUSH);
  check('合い札の合う URL で着いた 1 回目 → 広告から。URL から合い札は消える', [viaOf(await t1.sent(), 'product_view'), await t1.eval('location.hash'), await t1.eval(`document.querySelector('link[rel="canonical"]').href.replace(location.origin, '').replace('https://yaneyuka.com', '')`)], [['ad'], '', '/products/emu-test-product/']);
  await page.clearSent();
  const t2 = await open(b);
  await t2.goto(`${PRODUCT}#ad=${token}`, { width: 1440, height: 900, settle: 500 });
  await t2.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await t2.sleep(FLUSH);
  check('⑦ 同じ合い札の URL をもう一度開いた(URL の写し)→ 広告の成果 0', viaOf(await t2.sent(), 'product_view'), ['post-ad']);
  // 再読み込み
  await t1.clearSent();
  await t1.eval('location.reload()');
  await t1.sleep(1500);
  await t1.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await t1.sleep(FLUSH);
  check('⑦ 広告から着いたページを再読み込み → 重複の成果 0', viaOf(await t1.sent(), 'product_view'), ['post-ad']);
});

/* ── 17. 押していないのに、合い札の付いた URL で来た ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(`${PRODUCT}#ad=abcdefgh12`, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
  await page.sleep(FLUSH + 800);
  const sent = await page.sent();
  check('押した記録が無いのに合い札の付いた URL で来た → 広告の成果 0', [viaOf(sent, 'product_view').filter((v) => v === 'ad' || v === 'post-ad').length, count(sent, 'product_view'), await page.eval('location.hash')], [0, 1, '']);
});

/* ═════ 2026-12-15 (4) の再監査: 画像の読み込み失敗を次の広告に引き継がない / 同じ製品を続けて押す ═════ */
const ECP = `${BASE}/exterior-wall/ecp/`;
const slotState = (page) => page.eval(`(() => { const slot = document.querySelector('.yy-adslot--sidebar'); const r = slot ? slot.getBoundingClientRect() : null; return { ads: [...document.querySelectorAll('.yy-adslot--sidebar .yy-ad[data-ad]')].map((e) => e.dataset.ad), cta: !!document.querySelector('.yy-adslot--sidebar.is-empty .yy-adcta'), blank: !!slot && r.height > 4 && slot.innerText.trim() === '' }; })()`);

/* ── 18. PC 用の広告の画像が失敗 → 画面の幅を変えると、スマートフォン用の広告が出る(読み込み直さない)── */
await session(async (b) => {
  const page = await open(b);
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*emu=pc*'] });
  await page.goto(ECP, { width: 1440, height: 900, settle: 800 });
  await page.waitFor(`!!document.querySelector('.yy-adslot--sidebar')`);
  await page.choose('同意する');
  await page.sleep(2500);
  check('PC 用の画像が読めない: 広告は出さず、掲載の案内に替える(空白を残さない)', await slotState(page), { ads: [], cta: true, blank: false });
  await page.sleep(FLUSH);
  check('画像が読めなかった広告の表示・視認は数えない', AD_EVENTS(await page.sent()).filter((e) => e.startsWith('ad_')), []);
  // 画像を読める状態に戻し、画面の幅だけ変える
  await page.send('Network.setBlockedURLs', { urls: [] });
  await page.size(390, 844);
  await page.waitFor(`!!document.querySelector('.yy-ad[data-ad="emu-test-sp"]')`, 8000);
  await page.sleep(2500);
  check('画面の幅を 390px に: 読み込み直さなくても、スマートフォン用の広告が出る', (await slotState(page)).ads, ['emu-test-sp']);
  await page.sleep(FLUSH);
  const sent = await page.sent();
  check('出たスマートフォン用の広告だけ、表示 1 回', [count(sent, 'ad_impression', (p) => p.ad === 'emu-test-sp'), count(sent, 'ad_impression', (p) => p.ad === 'emu-test-pc')], [1, 0]);
});

/* ── 19. 逆: スマートフォン用の画像が失敗 → PC の幅にすると PC 用の広告が出る ── */
await session(async (b) => {
  const page = await open(b);
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*emu=sp*'] });
  await page.goto(ECP, { width: 390, height: 844, settle: 800 });
  await page.waitFor(`!!document.querySelector('.yy-adslot--sidebar')`);
  await page.choose('同意する');
  await page.sleep(2500);
  const st = await slotState(page);
  check('スマートフォン用の画像が読めない: 広告は出さない・空白なし', [st.ads, st.blank], [[], false]);
  await page.send('Network.setBlockedURLs', { urls: [] });
  await page.size(1440, 900);
  await page.waitFor(`!!document.querySelector('.yy-ad[data-ad="emu-test-pc"]')`, 8000);
  await page.sleep(2500 + FLUSH);
  const sent = await page.sent();
  check('画面の幅を 1440px に: PC 用の広告が出て、表示 1・視認表示 1', [(await slotState(page)).ads, count(sent, 'ad_impression', (p) => p.ad === 'emu-test-pc'), count(sent, 'ad_viewable', (p) => p.ad === 'emu-test-pc'), count(sent, 'ad_impression', (p) => p.ad === 'emu-test-sp')], [['emu-test-pc'], 1, 1, 0]);
});

/* ── 20. 読めた広告から、別の広告に替わる: 前の広告の「読み込み済み」を引き継がない(新しい画像が読めるまで表示を数えない)── */
await session(async (b) => {
  const page = await open(b);
  await page.send('Network.enable');
  await page.goto(ECP, { width: 1440, height: 900, settle: 800 });
  await page.waitFor(`!!document.querySelector('.yy-ad[data-ad="emu-test-pc"]')`);
  await page.choose('同意する');
  await page.sleep(2500 + FLUSH);
  check('PC 用の広告が読めて、表示 1', count(await page.sent(), 'ad_impression', (p) => p.ad === 'emu-test-pc'), 1);
  await page.clearSent();
  // スマートフォン用の画像を読めなくしてから、幅を変える(広告 A 成功 → 広告 B 失敗)
  await page.send('Network.setBlockedURLs', { urls: ['*emu=sp*'] });
  await page.size(390, 844);
  await page.sleep(3000 + FLUSH);
  const st = await slotState(page);
  const sent = await page.sent();
  check('替わった広告の画像が読めない: 出さない・空白なし・表示も視認も数えない', [st.ads, st.blank, sent.filter((x) => x.e.startsWith('ad_') && x.p.ad === 'emu-test-sp').length], [[], false, 0]);
  check('前の広告(PC 用)の表示が、もう一度数えられていない', count(sent, 'ad_impression', (p) => p.ad === 'emu-test-pc'), 0);
});

/* ── 21. 同じ製品の広告を続けて押す: 記録はクリックごと。どの順で着いても、それぞれ 1 回ずつ広告から ── */
await session(async (b) => {
  const page = await open(b);
  await page.goto(ALC, { width: 1440, height: 900, settle: 500 });
  await page.waitFor(`!!document.querySelector('.yy-ad a.yy-ad__link')`);
  await page.choose('同意する');
  await page.sleep(2200);
  await page.eval(`(() => { document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a.yy-ad__link')) e.preventDefault(); }, true); return true; })()`);
  const refs = async () => JSON.parse((await page.eval(`localStorage.getItem('yy-ad-ref')`)) || '[]');
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.sleep(1000);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.sleep(600);
  let list = await refs();
  check('約 1 秒あけて 2 回押す: 記録は 2 件・合い札は別・どちらも未使用', [list.length, new Set(list.map((r) => r.n)).size, list.map((r) => r.used)], [2, 2, [false, false]]);
  // すぐ続けて(約 0.1 秒)もう 2 回
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.sleep(100);
  await page.click('.yy-ad a.yy-ad__link', 'left');
  await page.sleep(600);
  list = await refs();
  check('すぐ続けて 2 回押しても、合い札は使い回されない(記録 4 件・合い札 4 種)', [list.length, new Set(list.map((r) => r.n)).size], [4, 4]);
  await page.sleep(FLUSH);
  check('延べクリックは 4', count(await page.sent(), 'ad_click'), 4);
  const [n1, n2] = list.map((r) => r.n);
  const arrive = async (token) => {
    await page.clearSent();
    const t = await open(b);
    await t.goto(`${PRODUCT}#ad=${token}`, { width: 1440, height: 900, settle: 500 });
    await t.waitFor(`document.querySelectorAll('a.yy-prod__doc').length > 0`);
    await t.sleep(FLUSH);
    const v = viaOf(await t.sent(), 'product_view');
    await t.close();
    return v;
  };
  // 逆の順(2 回目のクリックが先に着く)
  check('2 回目のクリックの合い札で先に着く → 広告から', await arrive(n2), ['ad']);
  check('あとから 1 回目のクリックの合い札で着く → これも広告から', await arrive(n1), ['ad']);
  check('同じ合い札をもう一度 → 広告の成果は増えない', await arrive(n1), ['post-ad']);
  list = await refs();
  check('使用済みになったのは、着いた 2 件だけ', list.map((r) => r.used), [true, true, false, false]);
  // 複数回押したあとに拒否 → 再同意
  await consent(page, 'deny');
  await page.sleep(400);
  check('拒否で、記録を全部捨てる', await page.eval(`localStorage.getItem('yy-ad-ref')`), null);
  await consent(page, 'all');
  check('再同意のあと、残っていた合い札で着いても広告の成果にならない', (await arrive(list[2].n)).filter((v) => v === 'ad' || v === 'post-ad'), []);
});

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
