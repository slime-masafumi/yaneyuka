// 本番公開の前と後を、同じ項目で調べて比べる。
//
//   npm run check:release -- --base http://localhost:3100 --name planned    公開予定の版(本番ビルドを手元で起動して)
//   npm run check:release -- --base https://yaneyuka.com  --name before     公開前の本番
//   npm run check:release -- --base https://yaneyuka.com  --name after      公開後の本番
//   npm run check:release -- --report                                       記録を並べた表と判定(公開前の確認。after が無ければ公開後の列は空)
//   npm run check:release -- --report --require-after                       公開後の合否(3 つの記録がそろっていて、食い違いが無いこと)
//
// 終了コード: 0 = 問題なし / 1 = 項目の NG・前後の食い違い・記録の不足のどれかがある(scripts/test-check-release.mjs で確かめている)
//   --name after は、公開前(before)と公開予定(planned)の記録がそろっていないと始めない。古い after の記録は始める前に消す
//   手元では確かめられない項目(計測の送信・Firebase Analytics)は「対象外」と出し、成功には数えない
//
// 出力: reports/release/{名前}.json と comparison.csv / comparison.md(Git 管理外)
//
// 本番に何も書かない・送らない:
//   - ブラウザは HeadlessChrome と名乗るので、/api/track・/api/visit は機械的なアクセスとして数えない
//   - そのうえで、計測・訪問カウンタ・Google Analytics への送信はブラウザの中で止めて、内容だけ読む
//   - 相談フォームは開いて位置を見るだけ。入力も送信もしない
// 計測の保存先・受付記録・メールの確認は、書き込みが要るのでここではしない(scripts/check-release-data.mjs と人の確認)。
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { launch } from './lib/cdp.mjs';
import { allLegalPaths } from '../src/lib/legalPages.ts';

const argv = process.argv.slice(2);
const arg = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? '' : argv[i + 1] || '';
};
const OUT = arg('dir') || 'reports/release';
const PROD = 'https://yaneyuka.com';
const NAMES = ['before', 'planned', 'after'];
// 公開の前後で中身が変わってはいけない区分
const KEEP = /法的文書|配信設定/;
fs.mkdirSync(OUT, { recursive: true });
if (argv.includes('--report')) process.exit(report(argv.includes('--require-after'), true) ? 1 : 0);
const BASE = arg('base').replace(/\/$/, '');
const NAME = arg('name');
const stop = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (!BASE || !NAMES.includes(NAME)) stop('--base と --name(planned / before / after)を指定してください');
// 名前と調べる先の取り違えを防ぐ。公開前・公開後は本番のドメインだけ、公開予定は本番以外だけ
if (NAME !== 'planned' && BASE !== PROD) stop(`--name ${NAME} は本番(${PROD})だけを調べます。指定された先: ${BASE}`);
if (NAME === 'planned' && BASE === PROD) stop('--name planned は、手元で起動した公開予定の版を調べます(本番を指定しないでください)');
const file = (n) => `${OUT}/${n}.json`;
if (NAME === 'after') {
  // 公開後の検査は、比べる相手(公開前・公開予定)がそろっていないと意味が無い
  for (const n of ['before', 'planned']) if (!fs.existsSync(file(n))) stop(`${file(n)} がありません。公開の前に --name ${n} を実行した記録が必要です`);
  // 前回の公開後の記録を、今回の結果と取り違えない。途中で止まれば after.json は無いままになる
  fs.rmSync(file('after'), { force: true });
}
const HEAD = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();

/* ── 調べるページ ── */
// 法的文書・サポート。一覧の正は src/lib/legalPages.ts。それに載らない 2 ページ(サイト自身の規約・DayLine の英語版)を足して 29
const LEGAL = [...new Set([...allLegalPaths(), '/terms/', '/dayline-app-privacy-policy-en/'])].sort();
// 営業資料が案内する 8 ページ。そのページだと分かる言葉が本文にあること
const AD_PAGES = {
  '/advertise/': ['建材を選ぶ設計者に、', 'お見積りで伺うこと', '掲載のご相談'],
  '/advertise/summary/': ['媒体概要', '個別にお見積り'],
  '/advertise/media-kit/': ['媒体資料', '掲載メニューと料金'],
  '/advertise/report-sample/': ['見本 — 数値はすべて架空です'],
  '/advertise/correction/': ['掲載情報の訂正'],
  '/products/sample-alc-panel/': ['サンプル ALC パネル', '架空'],
  '/privacy/': ['プライバシーポリシー', '合同会社slime'],
  '/about/': ['合同会社slime'],
};
const OTHERS = ['/', '/materials/', '/exterior-wall/alc/', '/exterior-wall/ceramic-siding/', '/exterior-wall/wood-board/', '/internal-wall/stone-brick/', '/calc/', '/sitemap.xml'];
const GONE = ['/products/emu-test-product/']; // 確認用の製品。公開ビルドでは 404 が正しい
const CONFIGS = fs.readdirSync('public/app-config').filter((f) => f.endsWith('.json'));
const DOCS = ['/advertise/media-kit/', '/advertise/summary/', '/advertise/report-sample/'];
const QR = '/image/advertise/qr-advertise-contact.svg';

const items = [];
/**
 * value = 比べる値 / ok = 公開後にこうなっているべき状態か
 * skip = この調べ先では確かめられない項目(手元の版は計測を送らない・Analytics の鍵は本番のドメイン専用)。成功にも失敗にも数えない
 */
const add = (group, label, value, ok, detail = '', skip = false) => {
  items.push({ group, label, value: String(value), ok: Boolean(ok), detail: String(detail), ...(skip ? { skip: true } : {}) });
  console.log(`${skip ? '対象外' : ok ? 'ok ' : 'NG '} [${group}] ${label}: ${value}${detail ? `  (${detail})` : ''}`);
};
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const UA = 'yaneyuka-release-check (bot)';
async function get(path) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { 'user-agent': UA, 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(40000) });
      return { status: r.status, body: await r.text(), headers: r.headers, url: r.url };
    } catch (e) {
      if (i >= 2) return { status: 0, body: '', headers: new Headers(), url: '', error: String(e?.cause?.code || e.message) };
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
  }
}
/** 本文(main の中の文字だけ)。枠・スクリプト・見た目の変更は比べない */
const mainText = (html) => {
  const m = html.match(/<main[\s\S]*?<\/main>/i);
  return (m ? m[0] : '').replace(/<(script|style|template)[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
};

/* ── 1. ページ ── */
for (const p of LEGAL) {
  const r = await get(p);
  const t = mainText(r.body);
  add('法的文書・サポート', p, `${r.status} 本文 ${hash(t)}`, r.status === 200 && t.length > 300, `${t.length} 字${r.error ? ` ${r.error}` : ''}`);
}
for (const [p, words] of Object.entries(AD_PAGES)) {
  const r = await get(p);
  const missing = words.filter((w) => !mainText(r.body).includes(w));
  add('営業資料の案内先', p, r.status, r.status === 200 && !missing.length, missing.length ? `見つからない言葉: ${missing.join(' / ')}` : '');
}
for (const p of OTHERS) {
  const r = await get(p);
  add('主なページ', p, r.status, r.status === 200, p === '/sitemap.xml' ? `${(r.body.match(/<loc>/g) || []).length} 件` : '');
}
for (const p of GONE) {
  const r = await get(p);
  add('主なページ', `${p}(404 が正しい)`, r.status, r.status === 404);
}

/* ── 2. アプリの配信設定(更新ゲート)── */
for (const f of CONFIGS) {
  const r = await get(`/app-config/${f}`);
  let same = false;
  let v = '読めない';
  try {
    const j = JSON.parse(r.body);
    v = JSON.stringify(j);
    same = v === JSON.stringify(JSON.parse(fs.readFileSync(`public/app-config/${f}`, 'utf8')));
  } catch {
    /* JSON でなければ NG のまま */
  }
  add('アプリ配信設定', f, `${r.status} ${v}`, r.status === 200 && same, `リポジトリと${same ? '一致' : '違う'} / cache-control: ${r.headers.get('cache-control') || 'なし'}`);
}

/* ── 3. 媒体資料 3 種類のリンクと QR コード ── */
const pages = new Map();
const pageOf = async (p) => pages.get(p) || pages.set(p, await get(p)).get(p);
for (const d of DOCS) {
  const doc = await pageOf(d);
  const html = doc.status === 200 ? doc.body : ''; // 404 の画面にもリンクはあるので、資料が開けたときだけ数える
  const main = (html.match(/<main[\s\S]*?<\/main>/i) || [''])[0];
  const hrefs = [...new Set([...main.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))].filter((u) => u.startsWith(PROD) || u.startsWith('/'));
  const bad = [];
  for (const u of hrefs) {
    const [p, anchor] = u.replace(PROD, '').split('#');
    const r = await pageOf(p || '/');
    if (r.status !== 200) bad.push(`${u} → ${r.status}`);
    else if (anchor && !r.body.includes(`id="${anchor}"`)) bad.push(`${u} → #${anchor} が無い`);
  }
  add('媒体資料', `${d} の中のリンク`, html && hrefs.length ? `${hrefs.length} 本中 ${hrefs.length - bad.length} 本が開く` : '資料が開けない', hrefs.length > 0 && !bad.length, bad.join(' / '));
}
{
  const r = await get(QR);
  // リポジトリの QR は、読み取って https://yaneyuka.com/advertise/#contact になることを確かめてある。ここでは同じ画像が配信されているかを見る
  const want = fs.readFileSync(`public${QR}`, 'utf8').replace(/\r\n/g, '\n');
  const same = r.body.replace(/\r\n/g, '\n') === want;
  add('媒体資料', 'QR コードの画像', `${r.status} ${same ? '確認済みの画像と同じ' : '違う'}`, r.status === 200 && same, '読み取りは人がスマートフォンで 1 回');
}

/* ── 4. 計測の受け口(機械的なアクセスを名乗るので、保存されない)── */
{
  const r = await fetch(`${BASE}/api/track/`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify({ events: [{ e: 'advertise_view' }] }), signal: AbortSignal.timeout(40000) }).then(async (x) => ({ s: x.status, t: (await x.text()).slice(0, 60) })).catch((e) => ({ s: 0, t: String(e.message) }));
  add('計測', '/api/track が応答し、機械的なアクセスを数えない', `${r.s} ${r.s === 200 ? r.t : ''}`.trim(), r.s === 200 && r.t === '{"ok":true,"counted":0}');
}

/* ── 5. 実際のブラウザ ── */
// 送信を止めて中身だけ読む。計測 = /api/track、訪問 = /api/visit、Google = google-analytics(gtag の送信)
const SPY = `(() => {
  const log = window.__rel = { track: [], visit: 0, ga: 0, firebase: [], errors: [] };
  const kind = (u) => /\\/api\\/track/.test(u) ? 'track' : /\\/api\\/visit/.test(u) ? 'visit' : /google-analytics\\.com|analytics\\.google\\.com/.test(u) ? 'ga' : '';
  const note = (k, body) => { if (k === 'visit') log.visit++; else if (k === 'ga') log.ga++; else { const add = (t) => { try { for (const e of JSON.parse(t).events) log.track.push(e.e); } catch {} }; typeof body === 'string' ? add(body) : body && body.text ? body.text().then(add) : 0; } };
  const b = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (u, d) => { const k = kind(String(u)); if (!k) return b(u, d); note(k, d); return true; };
  const f = window.fetch;
  window.fetch = async (u, i) => {
    const url = String((u && u.url) || u); const k = kind(url);
    if (k) { note(k, i && i.body); return new Response(k === 'ga' ? null : '{"ok":true,"counted":0}', { status: k === 'ga' ? 204 : 200 }); }
    const r = await f(u, i);
    if (/firebase(installations)?\\.googleapis\\.com/.test(url)) log.firebase.push(url.split('/')[2] + (/webConfig/.test(url) ? ' webConfig ' : ' ') + r.status);
    return r;
  };
  window.addEventListener('error', (e) => log.errors.push(e.message ? String(e.message).slice(0, 140) : 'resource ' + String(e.target && (e.target.src || e.target.href)).slice(0, 120)), true);
  window.addEventListener('unhandledrejection', (e) => log.errors.push('promise ' + String(e.reason && e.reason.message || e.reason).slice(0, 140)));
  const ce = console.error; console.error = (...a) => { log.errors.push(a.map(String).join(' ').slice(0, 140)); ce(...a); };
})()`;
const consent = (v) => (v ? `(() => { localStorage.setItem('consent:v1', JSON.stringify({ status: '${v}', timestamp: Date.now() })); return true; })()` : `(() => { localStorage.clear(); return true; })()`);
const live = BASE === PROD || BASE.endsWith(':3200'); // 計測を送るのは本番のドメインと、エミュレーターの画面だけ
const br = await launch();
try {
  const page = await br.page();
  await page.preload(SPY);
  const open = async (path, w, h, c) => {
    await page.goto(`${BASE}/robots.txt`, { width: w, height: h, settle: 200 });
    await page.eval(consent(c));
    await page.goto(BASE + path, { width: w, height: h, settle: 4000 });
  };
  const sent = () => page.eval(`(async () => { document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 5600)); return window.__rel; })()`);

  // 相談フォームへの着地(媒体資料・QR の行き先)
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    await open('/advertise/#contact', w, h, 'deny');
    const s = await page.eval(`(() => { const t = document.getElementById('contact-h'); const p = document.querySelector('#contact select[name="plan"]'); if (!t || !p) return null; return { top: Math.round(t.getBoundingClientRect().top), field: Math.round(p.getBoundingClientRect().bottom), vh: innerHeight }; })()`);
    const ok = s && s.top >= 0 && s.top <= s.vh / 3 && s.field <= s.vh;
    add('相談フォーム', `幅 ${w}px で /advertise/#contact を開く`, s ? (ok ? '見出しと最初の欄が見える' : 'ずれている') : 'フォームが無い', ok, s ? `見出し ${s.top}px・最初の欄の下端 ${s.field}px / 画面 ${s.vh}px` : '');
  }
  // スマホのクッキー案内と、下のバー
  for (const [w, h] of [[390, 844], [360, 640]]) {
    await open('/advertise/', w, h, '');
    const s = await page.eval(`(async () => {
      const c = [...document.querySelectorAll('[class*="fixed"]')].find((e) => /クッキー/.test(e.textContent)); const bar = document.querySelector('.userpage-bottom-bar');
      if (!c) return null;
      for (let i = 0; i < 4; i++) { document.scrollingElement.scrollTo({ top: 1e7, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 400)); }
      const a = c.getBoundingClientRect(); const b = bar && bar.getBoundingClientRect();
      const hid = [...document.querySelectorAll('#yy-main-scroll a, #yy-main-scroll button, #yy-main-scroll p, #yy-main-scroll label')].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.right > 0 && r.left < innerWidth && !c.contains(e) && r.bottom > a.top + 1 && r.top < a.bottom - 1; }).length;
      return { gap: b && b.height ? Math.round(b.top - a.bottom) : null, hid, form: !!document.getElementById('contact') };
    })()`);
    const ok = s && s.form && s.gap !== null && s.gap >= 0 && s.hid === 0;
    add('クッキー案内', `幅 ${w}px: 下のバーに重ならず、最後まで読める`, s ? (s.form ? (ok ? '重なりなし' : '重なりあり') : 'ページが無い') : '案内が出ない', ok, s ? `バーとの間 ${s.gap}px・最後まで動かしたとき隠れるもの ${s.hid}` : '');
  }
  // 選ぶ前 → 拒否 → 次のページ。拒否のあとは計測を送らない
  await open('/advertise/', 390, 844, '');
  const first = await sent();
  add('計測', '選ぶ前: 広告案内の閲覧を送ろうとする', live ? (first.track.includes('advertise_view') ? '送る' : '送らない') : '対象外(手元の本番ビルドは送らない)', !live || first.track.includes('advertise_view'), live ? [...new Set(first.track)].join('・') : '', !live);
  const denied = await page.eval(`(async () => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '拒否する'); if (!b) return null; window.__rel.track = []; b.click(); await new Promise((r) => setTimeout(r, 400)); return { gone: ![...document.querySelectorAll('button')].some((x) => x.textContent.trim() === '拒否する'), saved: JSON.parse(localStorage.getItem('consent:v1') || '{}').status }; })()`);
  await page.goto(`${BASE}/exterior-wall/alc/?adsample=1`, { width: 390, height: 844, settle: 3500 });
  const slot = await page.eval(`(() => { const e = document.querySelector('.yy-adslot'); if (e) e.scrollIntoView({ block: 'center' }); return !!e; })()`);
  await page.sleep(1600);
  const after = await sent();
  const okDeny = denied && denied.gone && denied.saved === 'deny' && slot && !after.track.length && !after.ga && !after.firebase.length;
  add('計測', '拒否のあと: 広告枠を見ても、計測と Google への送信が 0', okDeny ? '送らない' : '確かめられない、または送っている', okDeny, `案内が閉じる ${denied?.gone ?? '-'} / 記録 ${denied?.saved ?? '-'} / 広告枠 ${slot ? 'あり' : 'なし'} / 計測 ${after.track.length} 件・Google ${after.ga} 回`);
  // 同意したとき、Firebase Analytics の設定と登録が通るか
  await open('/about/', 1280, 800, 'all');
  await page.sleep(3000);
  const ga = await page.eval('window.__rel');
  const codes = [...new Set(ga.firebase)];
  add('計測', '同意のあと: Firebase Analytics の設定・登録', codes.length ? codes.join(' / ') : '通信なし', BASE !== PROD || (codes.length >= 2 && codes.every((c) => c.endsWith(' 200'))), BASE !== PROD ? '鍵が yaneyuka.com 専用なので、手元では 403 になる。本番で確かめる' : '', BASE !== PROD);
  // 画面のエラー
  for (const p of ['/', '/advertise/', '/exterior-wall/alc/', '/products/sample-alc-panel/']) {
    await open(p, 1280, 800, 'deny');
    const errors = [...new Set(await page.eval('window.__rel.errors'))].filter((e) => BASE === PROD || !/Installations|Analytics/i.test(e));
    add('画面のエラー', p, errors.length ? `${errors.length} 種類` : 'なし', !errors.length, errors.join(' / ').slice(0, 300));
  }
} finally {
  await br.close();
}

const ts = Date.now();
const now = new Date(ts + 9 * 3600_000).toISOString();
fs.writeFileSync(file(NAME), JSON.stringify({ name: NAME, base: BASE, at: `${now.slice(0, 10)} ${now.slice(11, 16)}(日本時間)`, ts, head: HEAD, items }, null, 1) + '\n');
const skipped = items.filter((i) => i.skip).length;
const bad = items.filter((i) => !i.ok && !i.skip);
// 公開前の本番に、新しいページがまだ無いのは想定どおり。いまある法的文書・配信設定が開けないのは、公開前でも異常
const fatal = NAME === 'before' ? bad.filter((i) => KEEP.test(i.group)) : bad;
console.log(`\n${items.length} 項目: 確かめて合格 ${items.length - bad.length - skipped} / 不合格 ${bad.length} / 対象外 ${skipped}${NAME === 'before' ? `(公開前なので、新しいページの不合格は想定どおり。いまある文書・配信設定の不合格 ${fatal.length})` : ''}\n-> ${file(NAME)}`);
// 項目そのものの異常と、前後の比較の異常の、どちらがあっても終了 1
// 公開前・公開予定のどちらかを先に調べた時点では、もう片方の記録はまだ無くてよい
const compareFailed = report(NAME === 'after', NAME === 'after');
process.exit(fatal.length || compareFailed ? 1 : 0);

/* ── 並べて比べる。戻り値 = 問題の数(0 で合格)── */
function report(requireAfter, needBoth) {
  const read = (n) => {
    if (!fs.existsSync(`${OUT}/${n}.json`)) return null;
    try {
      const d = JSON.parse(fs.readFileSync(`${OUT}/${n}.json`, 'utf8'));
      return Array.isArray(d.items) ? d : { broken: true, items: [] };
    } catch {
      return { broken: true, items: [] };
    }
  };
  const [before, planned, done] = NAMES.map(read);
  const LABEL = { before: '公開前の本番', planned: '公開予定の版', after: '公開後の本番' };
  const sets = { before, planned, after: done };
  const problems = [];
  const keyOf = (i) => `${i.group}|${i.label}`;

  // 1. 記録がそろっているか、読めるか
  for (const n of NAMES) {
    if (sets[n]?.broken) problems.push(`${LABEL[n]}の記録(${n}.json)が読めません`);
    else if (!sets[n] && (n === 'after' ? requireAfter : needBoth)) problems.push(`${LABEL[n]}の記録(${n}.json)がありません`);
  }
  const present = NAMES.filter((n) => sets[n] && !sets[n].broken);
  // 2. 調べた先と日時
  if (before && !before.broken && before.base !== PROD) problems.push(`公開前の記録が本番を調べていません(${before.base})`);
  if (done && !done.broken) {
    if (done.base !== PROD) problems.push(`公開後の記録が本番を調べていません(${done.base})`);
    for (const n of ['before', 'planned']) {
      const d = sets[n];
      if (!d || d.broken) continue;
      if (!(Number(done.ts) > Number(d.ts))) problems.push(`公開後の記録(${done.at})が、${LABEL[n]}の記録(${d.at})より新しくありません。前回の記録が残っている可能性があります`);
    }
    if (planned && !planned.broken && planned.head !== done.head) problems.push(`公開予定を調べたコミット(${planned.head})と、公開後に調べたときのコミット(${done.head})が違います。公開予定の検査からやり直してください`);
  }
  if (planned && !planned.broken && planned.base === PROD) problems.push('公開予定の記録が本番を調べています');
  // 3. 項目の集合(区分 + 項目名)が、どの記録でも同じか。件数ではなく中身で比べる
  for (const n of present) {
    const keys = sets[n].items.map(keyOf);
    const dup = [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];
    if (dup.length) problems.push(`${LABEL[n]}の記録に同じ項目が重複: ${dup.join(' / ')}`);
  }
  const ref = present.includes('planned') ? 'planned' : present[0];
  if (ref) {
    const want = new Set(sets[ref].items.map(keyOf));
    for (const n of present.filter((x) => x !== ref)) {
      const got = new Set(sets[n].items.map(keyOf));
      const missing = [...want].filter((k) => !got.has(k));
      const extra = [...got].filter((k) => !want.has(k));
      if (missing.length) problems.push(`${LABEL[n]}の記録に無い項目(${LABEL[ref]}にはある): ${missing.join(' / ')}`);
      if (extra.length) problems.push(`${LABEL[n]}の記録だけにある項目: ${extra.join(' / ')}`);
    }
  }

  // 4. 項目ごとの判定
  const find = (d, i) => (d && !d.broken ? d.items.find((x) => keyOf(x) === keyOf(i)) : undefined);
  const all = present.flatMap((n) => sets[n].items).filter((x, n, a) => a.findIndex((y) => keyOf(y) === keyOf(x)) === n);
  const state = (x) => (!x ? '' : x.skip ? `対象外: ${x.value}` : x.value);
  const rows = all.map((i) => {
    const [b, p, a] = [before, planned, done].map((d) => find(d, i));
    const keep = KEEP.test(i.group);
    let verdict;
    if (a) {
      // 法的文書・配信設定は、公開の前後で中身が変わらないこと
      if (a.skip) verdict = 'NG(公開後なのに確かめていない)';
      else if (!a.ok) verdict = 'NG';
      else if (keep && !b) verdict = 'NG(公開前の記録に無いので、変わっていないと言えない)';
      else if (keep && b.value !== a.value) verdict = 'NG(公開前と中身が違う)';
      else verdict = b && !b.ok ? 'OK(公開で直った)' : 'OK';
    } else if (keep && b && !b.ok) verdict = 'NG(いまの本番で開けない)';
    else if (keep && b && p && b.value !== p.value) verdict = 'NG(いまの本番と公開予定で中身が違う)';
    else if (p && !p.ok && !p.skip) verdict = 'NG(公開予定の版で不合格)';
    else if (p?.skip) verdict = '対象外(手元では確かめられない。公開後に確認)';
    else verdict = keep && b && p ? '公開予定と同じ(公開後に確認)' : '公開後に確認';
    if (verdict.startsWith('NG')) problems.push(`[${i.group}] ${i.label}: ${verdict}`);
    return [i.group, i.label, state(b), state(p), state(a), verdict, a?.detail || p?.detail || ''];
  });

  const head = ['区分', '項目', '公開前の本番', '公開予定の版', '公開後の本番', '判定', '補足'];
  const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const result = problems.length ? `不合格(問題 ${problems.length} 件)` : done ? '合格' : '公開前の確認は問題なし(公開後は未実施)';
  fs.writeFileSync(`${OUT}/comparison.csv`, '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
  const md = (v) => String(v).replace(/\|/g, '/');
  fs.writeFileSync(`${OUT}/comparison.md`, ['# 本番公開の前後の比較', '', `- 結果: ${result}`, ...NAMES.map((n) => `- ${LABEL[n]}: ${sets[n] && !sets[n].broken ? `${sets[n].at} / ${sets[n].base} / コミット ${sets[n].head ?? '記録なし'}` : '未実施'}`), '', ...(problems.length ? ['## 問題', '', ...problems.map((x) => `- ${x}`), ''] : []), `| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...rows.map((r) => `| ${r.map(md).join(' | ')} |`), ''].join('\n'));
  const count = (re) => rows.filter((r) => re.test(r[5])).length;
  console.log(`比較 ${rows.length} 項目: OK ${count(/^OK/)} / NG ${count(/^NG/)} / 対象外 ${count(/^対象外/)} / 公開後に確認 ${rows.length - count(/^(OK|NG|対象外)/)}`);
  for (const x of problems) console.log(`  問題: ${x}`);
  console.log(`${result}\n-> ${OUT}/comparison.csv ・ comparison.md`);
  return problems.length;
}
