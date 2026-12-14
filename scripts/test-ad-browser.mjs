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

async function session(fn) {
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
{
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

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
