// メモが、同じアカウントで開いている別の端末へすぐ反映されるかを、ブラウザ 2 つ(別々の利用者領域)で確かめる。
// エミュレーター専用(http://localhost:3200)。先に: npm run emulators → node scripts/emulator-seed.mjs → npm run dev:emu
//   npm run test:memo-sync
import { launch } from './lib/cdp.mjs';
import { SEED_USERS } from './emulator-seed.mjs';

const BASE = 'http://localhost:3200';
const EDITOR = `[...document.querySelectorAll('[contenteditable]')].find((e) => e.className.includes('whitespace-pre-wrap'))`;
const TITLE = `document.querySelector('input[placeholder="memo title"]')`;
const setValue = (sel, v) => `(() => { const el = ${sel}; if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`;

let bad = 0;
const check = (ok, name, extra = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${name}${extra ? `(${extra})` : ''}`);
};

async function login(page, user, persist) {
  // 時計を進めてスリープ明けを作れるようにしておく
  await page.preload('(() => { const now = Date.now.bind(Date); window.__skew = 0; Date.now = () => now() + window.__skew; })()');
  await page.goto(`${BASE}/`, { width: 1440, height: 900, settle: 3000 });
  await page.eval(`(() => { localStorage.setItem('consent:v1', JSON.stringify({ status: 'deny', timestamp: Date.now() })); ${persist ? "localStorage.setItem('yy-emu-persistence', '1');" : ''} return true; })()`);
  // 画面の組み立てが終わる前に押しても効かないので、ログイン欄が出るまで押し直す
  for (let i = 0; i < 20 && !(await page.eval(`!!document.querySelector('input[name="password"]')`)); i++) {
    await page.eval(`(() => { [...document.querySelectorAll('.left-column__authrow button')].find((x) => x.textContent.trim() === 'ログイン')?.click(); return true; })()`);
    await page.sleep(700);
  }
  await page.eval(setValue(`document.querySelector('input[name="username"]')`, user.email));
  await page.eval(setValue(`document.querySelector('input[name="password"]')`, user.password));
  await page.eval(`(() => { document.querySelector('input[name="password"]').closest('form').requestSubmit(); return true; })()`);
  for (let i = 0; i < 60; i++) {
    if (await page.eval(`!!document.querySelector('.left-column__user')?.textContent`)) return;
    await page.sleep(300);
  }
  throw new Error('ログインできませんでした');
}
async function open(page) {
  await page.focused();
  await page.goto(`${BASE}/?m=general-tools&t=memo`, { width: 1440, height: 900, settle: 1000 });
  for (let i = 0; i < 60 && !(await page.eval(`!!${EDITOR}`)); i++) await page.sleep(300);
  await page.sleep(1500);
  return {
    page,
    text: () => page.eval(`${EDITOR}?.innerText ?? null`),
    type: (s) => page.eval(`(() => { const e = ${EDITOR}; e.focus(); const r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return document.execCommand('insertText', false, ${JSON.stringify(s)}); })()`),
    newMemo: () => page.eval(`(() => { [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '新規メモ').click(); return true; })()`),
    openFirst: () => page.eval(`(() => { document.querySelector('[draggable="true"]').click(); return true; })()`),
    fire: (type) => page.eval(`(() => { const e = ${TITLE}; e.focus(); e.dispatchEvent(new CompositionEvent(${JSON.stringify(type)}, { bubbles: true })); return true; })()`),
    blur: () => page.eval(`(() => { const e = document.activeElement; e.blur(); return true; })()`),
    wake: (ms) => page.eval(`(() => { window.__skew += ${ms}; window.dispatchEvent(new Event('focus')); return true; })()`),
  };
}
/** 出るまで待って、かかった ms を返す(出なければ null) */
async function until(dev, s, limit = 6000) {
  const t = Date.now();
  while (Date.now() - t < limit) {
    if ((await dev.text())?.includes(s)) return Date.now() - t;
    await dev.page.sleep(100);
  }
  return null;
}
const seen = async (dev, s, name, limit) => {
  const ms = await until(dev, s, limit);
  check(ms !== null, name, ms === null ? '出なかった' : `${ms} ms`);
};

/** 1 組目: 入力の途中・変換・通信切れ */
async function typing(user) {
  const [ba, bb] = await Promise.all([launch(), launch()]);
  try {
    const [A, B] = await Promise.all([ba, bb].map(async (br) => { const p = await br.page(); await login(p, user); return open(p); }));
    await A.newMemo();
    await A.type('はじめ');
    await A.page.sleep(2000);
    await B.openFirst();
    await seen(B, 'はじめ', '同じメモを開く');
    await A.type('・その1');
    await seen(B, 'その1', '見ているだけの端末に出る');
    await B.type('・B追記');
    await seen(A, 'B追記', '見ていた側で打った分も、もう一方に出る');
    await A.type('・その2');
    await seen(B, 'その2', '本文にカーソルを置いたままでも出る');

    await B.fire('compositionstart');
    await A.type('・その3');
    await B.page.sleep(2500);
    check(!(await B.text()).includes('その3'), '変換中は画面を書き換えない');
    await B.blur();
    await seen(B, 'その3', '変換の終わりの合図が来ないまま欄を離れたら、待たせていた分が出る', 2000);
    await A.type('・その4');
    await seen(B, 'その4', 'その後の変更も出る');

    await B.fire('compositionstart');
    await A.type('・その5');
    await B.page.sleep(2000);
    await B.fire('compositionend');
    await seen(B, 'その5', '変換を始めてやめただけなら、待たせていた分が出る');
    await B.page.sleep(1500);
    check((await A.text()).includes('その5'), '変換をやめただけの端末が、新しい内容を古い内容で消さない');

    await B.page.offline(true);
    await B.type('・圏外');
    await B.page.sleep(2500);
    await B.page.offline(false);
    await seen(A, '圏外', '通信が切れていた間に打った分が、つながったら届く', 20000);
    await A.page.sleep(500);
    await A.type('・その6');
    await seen(B, 'その6', '通信が戻ったあとの変更も出る', 20000);
  } finally {
    await Promise.all([ba.close(), bb.close()]);
  }
}
/** 2 組目: 本番と同じオフライン用の控えあり・同じサイトを 2 つのタブで開く・スリープ明け */
async function tabs(user) {
  const [ba, bb] = await Promise.all([launch(), launch()]);
  try {
    const [A, [B1, B2]] = await Promise.all([
      (async () => { const p = await ba.page(); await login(p, user, true); return open(p); })(),
      (async () => { const p = await bb.page(); await login(p, user, true); const one = await open(p); return [one, await open(await bb.page())]; })(),
    ]);
    await A.newMemo();
    await A.type('はじめ');
    await A.page.sleep(2000);
    await Promise.all([B1.openFirst(), B2.openFirst()]);
    await A.type('・タブ1');
    await Promise.all([seen(B1, 'タブ1', '控えあり・1 つ目のタブに出る'), seen(B2, 'タブ1', '控えあり・2 つ目のタブに出る')]);
    await Promise.all([B1.wake(600_000), A.wake(600_000)]);
    await A.page.sleep(1000);
    await A.type('・スリープ後');
    await Promise.all([seen(B1, 'スリープ後', 'スリープ明けにつなぎ直したあとも出る', 15000), seen(B2, 'スリープ後', 'もう一方のタブにも出る', 15000)]);
    await B2.type('・返し');
    await seen(A, '返し', 'スリープ明けの端末から打った分も届く', 15000);
  } finally {
    await Promise.all([ba.close(), bb.close()]);
  }
}
const results = await Promise.allSettled([typing(SEED_USERS[0]), tabs(SEED_USERS[1])]);
for (const r of results) if (r.status === 'rejected') check(false, '途中で止まった', String(r.reason?.message || r.reason));
console.log(bad ? `\n不合格 ${bad} 件` : '\nすべて合格');
process.exit(bad ? 1 : 0);
