// 利用実績の通しテスト(エミュレーター専用): 実際の /api/track → Firestore エミュレーターへの保存 → usage-report の出力 までをつなげて確かめる。
//   先に: firebase-emulators と yaneyuka-emu(npm run emulators → npm run dev:emu)
//   npm run test:usage-e2e                     (http://localhost:3200)
//   直接動かすとき: node --import ./scripts/lib/register-ts.mjs scripts/test-usage-e2e.mjs(--import が無いと、場面 5 で @/data を読めずに止まる)
//
// 2026-12-15: 集計の関数だけのテスト(手で書いた記録)は通っていたのに、実際の記録では広告案内の数字が全部 0 だった。
// ここでは、API が保存した文書を読み、入力の件数・保存された件数・レポートの数字が一致することを確かめる。
//   1. API → 保存 → レポート(広告案内 5 種・検索・小分類の専用ページと一覧の表示・製品紹介ページ経由)。各 1 件と複数件
//   2. 記録の時点での除外(機械的なアクセス・知らない出来事・登録の無い ID)
//   3. 同じ期間を「計測済み → 未計測」で出し直す(前の実行の数字が混ざらない。CSV は 122 行。営業用も未計測)
//   4. 誤った指定(期間・小分類)はエラーで、何も出力しない
//   5. 実際の画面: 16 の大分類の入口を開いたとき、最初の小分類がどう記録されるか(専用ページとの見分け)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { launch } from './lib/cdp.mjs';

const BASE = process.env.BASE || 'http://localhost:3200';
const EMU = '127.0.0.1:8080';
const PROJECT = JSON.parse(fs.readFileSync('.firebaserc', 'utf8')).projects.default;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const jst = (ms = 0) => new Date(Date.now() + 9 * 3600_000 + ms).toISOString().slice(0, 10);
const TODAY = jst();

let bad = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};

/**
 * このテストの通信は、1 回ごとに接続を閉じる(使い回さない)。
 * report() は spawnSync で約 4 秒このプロセスを止める。その間に開発サーバーが接続を閉じる(keep-alive 5 秒)と、止まっていたこちらは気づかず、
 * 次の送信が閉じた接続を使って ECONNRESET になる(2026-12-17 に再現して確認)。再試行や失敗の無視はしない。
 */
const CLOSE = { connection: 'close' };

/** エミュレーターに保存された、きょうの文書({ ev, by })*/
async function saved() {
  const r = await fetch(`http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents/site_events_daily/${TODAY}`, { headers: { ...CLOSE, Authorization: 'Bearer owner' } });
  if (!r.ok) return { ev: {}, by: {} };
  const f = (await r.json()).fields || {};
  const map = (m) => Object.fromEntries(Object.entries(m?.mapValue?.fields || {}).map(([k, v]) => [k, Number(v.integerValue || 0)]));
  return { ev: map(f.ev), by: map(f.by) };
}
const post = (events, ua = UA) => fetch(`${BASE}/api/track`, { method: 'POST', headers: { ...CLOSE, 'content-type': 'application/json', 'user-agent': ua }, body: JSON.stringify({ events }) }).then((r) => r.json());
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
const cells = (line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]);
const delta = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map((k) => [k, (b[k] || 0) - (a[k] || 0)]).filter(([, n]) => n !== 0));

/** レポートのコマンドを走らせる(エミュレーター)*/
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'yy-usage-'));
function report(args) {
  const r = spawnSync(process.execPath, ['--import', './scripts/lib/register-ts.mjs', 'scripts/usage-report.mjs', ...args, '--out', OUT], { encoding: 'utf8', env: { ...process.env, FIRESTORE_EMULATOR_HOST: EMU, NEXT_PUBLIC_USE_EMULATORS: '1' } });
  const dir = (/^-> (.+)$/m.exec(r.stdout) || [])[1]?.trim() || '';
  const files = dir && fs.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])) : {};
  return { code: r.status, dir, files, err: r.stderr };
}
/** Markdown の表から「項目 | 値」を読む */
const cell = (md, label) => {
  const line = md.split('\n').find((l) => l.startsWith(`| ${label}`));
  return line ? line.split('|')[2].trim() : null;
};
const runs = () => (fs.existsSync(OUT) ? fs.readdirSync(OUT).flatMap((p) => fs.readdirSync(path.join(OUT, p)).map((s) => path.join(p, s))) : []);

/* ── 1. API → 保存 → レポート ── */
const ADV = ['advertise_view', 'advertise_example_view', 'advertise_form_start', 'advertise_form_success', 'advertise_form_error'];
const EVENTS = [
  ...ADV.map((e) => ({ e, p: { screen: '/advertise' } })),
  { e: 'site_search', p: { screen: '/advertise', term: 'maker' } },
  ...[1, 2, 3].map(() => ({ e: 'search_no_result', p: { screen: '/advertise', term: 'none' } })),
  { e: 'material_view', p: { screen: '/exterior-wall', category: 'exterior-wall', sub: 'alc' } },
  { e: 'material_view', p: { screen: '/exterior-wall/alc', category: 'exterior-wall', sub: 'alc' } },
  { e: 'maker_catalog_click', p: { screen: '/exterior-wall/alc', maker: 'm-aaa0001', category: 'exterior-wall', sub: 'alc', resource: 'catalog' } },
  { e: 'maker_catalog_click', p: { screen: 'product:emu-test-product', product: 'emu-test-product', resource: 'catalog', via: 'search' } },
  { e: 'screen_view', p: { screen: '/advertise' } },
];
const before = await saved();
const res = await post(EVENTS);
check('API: 14 件を受け取り、14 件数えた', res, { ok: true, counted: EVENTS.length });
const after1 = await saved();
const WANT_EV = { advertise_view: 1, advertise_example_view: 1, advertise_form_start: 1, advertise_form_success: 1, advertise_form_error: 1, site_search: 1, search_no_result: 3, material_view: 2, maker_catalog_click: 2, screen_view: 1 };
check('保存: ev(合計)の増分が、入力の件数と一致', delta(before.ev, after1.ev), sorted(WANT_EV));
check('保存: 広告案内の 5 種は ev にだけ入り、by には入らない', Object.keys(delta(before.by, after1.by)).filter((k) => k.startsWith('advertise_')), []);
check('保存: 分類の表示は、画面の ID 付きで by に入る(大分類の入口と専用ページを見分けられる)', [delta(before.by, after1.by)['material_view|category=exterior-wall|sub=alc|screen=/exterior-wall'], delta(before.by, after1.by)['material_view|category=exterior-wall|sub=alc|screen=/exterior-wall/alc']], [1, 1]);

const ARGS = ['--from', TODAY, '--to', TODAY, '--measure-start', TODAY, '--pitch', 'exterior-wall/alc'];
const r1 = report(ARGS);
const names1 = Object.keys(r1.files).sort();
check('レポート: 終了 0。社内用・CSV・営業用・実行の記録の 4 つを 1 つのフォルダに出す(テスト用の名前)', [r1.code, names1], [0, [`TEST-usage-${TODAY}_${TODAY}.csv`, `TEST-usage-${TODAY}_${TODAY}.md`, `TEST-usage-pitch-exterior-wall-alc-${TODAY}_${TODAY}.md`, 'manifest.json']]);
const md1 = r1.files[`TEST-usage-${TODAY}_${TODAY}.md`] || '';
const pitch1 = r1.files[`TEST-usage-pitch-exterior-wall-alc-${TODAY}_${TODAY}.md`] || '';
const csv1 = r1.files[`TEST-usage-${TODAY}_${TODAY}.csv`] || '';
const n = (v) => Number(String(v ?? '').replace(/,/g, ''));
// レポートの数字 = 保存された文書の数字(その日の累計)
check('レポート: 広告案内の 5 種が、保存された件数と一致(以前は全部 0)', ['広告案内ページの閲覧', '掲載見本が画面に入った回数', '相談フォームの入力開始', '送信成功', '送信エラー'].map((l) => n(cell(md1, l))), ADV.map((e) => after1.ev[e]));
check('レポート: 広告案内の 5 種は 1 以上(今回 1 件ずつ送った)', ADV.every((e) => after1.ev[e] >= 1), true);
check('レポート: 検索 = 結果あり + 結果 0 件。うち結果 0 件', [n(cell(md1, 'サイト内検索(結果あり + 結果 0 件)')), n(cell(md1, 'うち結果 0 件'))], [after1.ev.site_search + after1.ev.search_no_result, after1.ev.search_no_result]);
const alcPage = after1.by['material_view|category=exterior-wall|sub=alc|screen=/exterior-wall/alc'] || 0;
const alcList = Object.entries(after1.by).filter(([k]) => k.startsWith('material_view|category=exterior-wall|sub=alc')).reduce((s, [, v]) => s + v, 0);
check('営業用: ALC の専用ページの閲覧と、メーカー一覧の表示(大分類の入口での最初の表示を含む)を分けて出す', [n(cell(pitch1, 'ALC の専用ページの閲覧')), n(cell(pitch1, 'ALC のメーカー一覧の表示(外壁材のページを開いたときの最初の表示を含む)'))], [alcPage, alcList]);
check('営業用: 一覧の表示 ≧ 専用ページの閲覧 + 1(入口での表示を 1 件送った)', alcList >= alcPage + 1, true);
const viaProduct = Object.entries(after1.by).filter(([k]) => k.startsWith('maker_catalog_click|product=')).reduce((s, [, v]) => s + v, 0);
check('レポート: 製品紹介ページ経由のカタログは別の表に出し、分類の ID の誤りには数えない', [n((md1.split('## B-3.')[1] || '').split('\n').filter((l) => l.startsWith('|'))[2]?.split('|')[2]), /対応表に無い分類/.test(md1)], [viaProduct, false]);
check('CSV: 見出し + 122 小分類。テスト用の列がある', [csv1.split('\r\n').length, csv1.includes('動作確認用の架空データ・営業利用禁止')], [123, true]);
check('テスト用の印: 社内用・営業用の本文の先頭に「動作確認用の架空データ・営業利用禁止」', [md1.split('\n').slice(0, 5).join('').includes('動作確認用の架空データ・営業利用禁止'), pitch1.split('\n').slice(0, 5).join('').includes('動作確認用の架空データ・営業利用禁止')], [true, true]);
check('3 つの出力で、対象期間と計測している範囲が同じ', [md1, pitch1].map((t) => [t.includes(`対象期間: ${TODAY} 〜 ${TODAY}`), t.includes(`計測している範囲: ${TODAY} 〜 ${TODAY}`)]).flat().concat(csv1.includes(`"${TODAY}〜${TODAY}"`)), [true, true, true, true, true]);
check('今日を含む期間は「暫定」と書く', [md1.includes('暫定'), pitch1.includes('暫定')], [true, true]);

// 複数件: もう 3 回送る
for (let i = 0; i < 3; i++) await post(EVENTS);
const after2 = await saved();
check('保存: 3 回送ると、どの出来事も 3 倍ぶん増える', delta(after1.ev, after2.ev), sorted(Object.fromEntries(Object.entries(WANT_EV).map(([k, v]) => [k, v * 3]))));
const r2 = report(ARGS);
const md2 = r2.files[`TEST-usage-${TODAY}_${TODAY}.md`] || '';
check('レポート: 広告案内の 5 種が 3 件ずつ増える', ['広告案内ページの閲覧', '掲載見本が画面に入った回数', '相談フォームの入力開始', '送信成功', '送信エラー'].map((l) => n(cell(md2, l)) - n(cell(md1, l))), [3, 3, 3, 3, 3]);
check('実行ごとに別のフォルダ(前の実行を上書きしない)', [r2.dir !== r1.dir, fs.existsSync(r1.dir)], [true, true]);

/* ── 2. 記録の時点での除外 ── */
const b3 = await saved();
check('機械的なアクセス(User-Agent)は数えない', [await post(EVENTS, 'Mozilla/5.0 (compatible; Googlebot/2.1)'), await post(EVENTS, 'HeadlessChrome/131.0')], [{ ok: true, counted: 0 }, { ok: true, counted: 0 }]);
check('知らない出来事・登録の無い広告 ID・製品 ID は数えない', await post([{ e: 'no_such_event' }, { e: 'ad_click', p: { ad: 'not-registered' } }, { e: 'product_view', p: { product: 'not-registered' } }]), { ok: true, counted: 0 });
check('除外したものは、保存にも増えていない', delta(b3.ev, (await saved()).ev), {});
// 拒否・運営者・確認用の環境は、ブラウザが送らない(src/lib/track.ts)。拒否は scripts/test-ad-browser.mjs の場面 4・8 で実際の画面を確かめている

/* ── 3. 同じ期間を、計測済み → 未計測 で出し直す ── */
const keep = Object.fromEntries(Object.entries(r2.files));
const r3 = report(['--from', TODAY, '--to', TODAY, '--measure-start', jst(5 * 86400_000), '--pitch', 'exterior-wall/alc']);
const md3 = r3.files[`TEST-usage-${TODAY}_${TODAY}.md`] || '';
const pitch3 = r3.files[`TEST-usage-pitch-exterior-wall-alc-${TODAY}_${TODAY}.md`] || '';
const csv3 = r3.files[`TEST-usage-${TODAY}_${TODAY}.csv`] || '';
check('未計測で出し直す: 終了 0・3 種類とも出る(以前は終了 1 で、営業用が前の数字のまま残った)', [r3.code, Object.keys(r3.files).length], [0, 4]);
check('未計測: 社内用の数字は全部「未計測」', [cell(md3, 'ページの閲覧'), cell(md3, '広告案内ページの閲覧'), cell(md3, 'サイト内検索(結果あり + 結果 0 件)')], ['未計測', '未計測', '未計測']);
check('未計測: 営業用も「未計測」(前の実行の数字が残らない)', [cell(pitch3, 'ALC の専用ページの閲覧'), cell(pitch3, 'カタログへの遷移'), /\| *\d+ *\|/.test(pitch3.split('## この数字')[0])], ['未計測', '未計測', false]);
const lines3 = csv3.split('\r\n');
check('未計測: CSV は見出し + 122 小分類。数字の欄は全部「未計測」', [lines3.length, lines3.slice(1).every((l) => cells(l).length === 16 && cells(l).slice(6).every((c) => c === '未計測')), lines3.slice(1).every((l) => l.includes('"未計測"'))], [123, true, true]);
check('未計測: 3 つとも「計測している範囲: なし(未計測)」', [md3.includes('計測している範囲: なし(未計測)'), pitch3.includes('計測している範囲: なし(未計測)'), cells(lines3[1])[3]], [true, true, '未計測']);
check('前の実行(計測済み)のフォルダは、そのまま残っている(消さない・書き換えない)', Object.entries(keep).every(([f, body]) => fs.readFileSync(path.join(r2.dir, f), 'utf8') === body), true);
check('2 つの実行は別のフォルダで、1 つのフォルダに条件の違う結果が混ざらない', [r3.dir !== r2.dir, JSON.parse(r3.files['manifest.json']).measured, JSON.parse(r2.files['manifest.json']).measured], [true, null, { from: TODAY, to: TODAY }]);

/* ── 4. 誤った指定はエラーで、何も出力しない ── */
const count0 = runs().length;
const errs = [['--last', '14'], ['--from', TODAY], ['--from', '2026-02-30', '--to', '2026-03-01'], ['--from', jst(2 * 86400_000), '--to', jst(3 * 86400_000)], ['--from', TODAY, '--to', TODAY, '--pitch', 'exterior-wall/no-such-sub'], ['--from', TODAY, '--to', TODAY, '--measure-start', '2026-13-40'], ['--from', TODAY, '--to', TODAY, '--bogus', '1']].map((a) => report(a).code);
check('誤った指定(--last 14・--to なし・実在しない日・未来の期間・無い小分類・誤った開始日・知らない指定)は全部エラー', errs.every((c) => c !== 0), true);
check('エラーのときは、何も出力しない(フォルダが増えない・作りかけが残らない)', [runs().length, runs().some((p) => p.includes('.tmp-'))], [count0, false]);
// 取得の失敗(エミュレーターに届かない)を 0 件にしない
const down = spawnSync(process.execPath, ['--import', './scripts/lib/register-ts.mjs', 'scripts/usage-report.mjs', '--from', TODAY, '--to', TODAY, '--measure-start', TODAY, '--out', OUT], { encoding: 'utf8', timeout: 90000, env: { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:1', NEXT_PUBLIC_USE_EMULATORS: '1' } });
check('集計を取得できないとき: エラーで終わり、0 件のレポートを出さない', [down.status !== 0, runs().length], [true, count0]);

/* ── 5. 実際の画面: 大分類の入口を開くと、最初の小分類の一覧が出る(専用ページとは画面の ID が違う)── */
const { MAKERS_KEY } = await import('../src/lib/makerStats.ts');
const { CATEGORY_SUBCATEGORIES, subSlug } = await import('../src/lib/materialCategories.ts');
const SPY = `(() => { const push = (body) => { try { const add = (t) => { const l = JSON.parse(localStorage.getItem('__yy_sent') || '[]'); for (const e of JSON.parse(t).events || []) l.push(e); localStorage.setItem('__yy_sent', JSON.stringify(l)); }; if (typeof body === 'string') add(body); else if (body && body.text) body.text().then(add); } catch {} }; const b = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => { if (String(u).includes('/api/track')) push(d); return b(u, d); }; const f = window.fetch; window.fetch = (u, i) => { if (String(u).includes('/api/track')) push(i && i.body); return f(u, i); }; })()`;
const br = await launch();
try {
  const page = await br.page();
  await page.userAgent(UA);
  await page.preload(SPY);
  const sentOf = async (url) => {
    await page.goto(url, { width: 1440, height: 900, settle: 1500 });
    await page.eval(`(() => { localStorage.setItem('consent:v1', JSON.stringify({ status: 'all', timestamp: Date.now() })); return true; })()`);
    for (let i = 0; i < 40; i++) {
      const got = JSON.parse((await page.eval(`localStorage.getItem('__yy_sent') || '[]'`)) || '[]').filter((e) => e.e === 'material_view');
      if (got.length) return got;
      await page.sleep(500);
    }
    return [];
  };
  const wrong = [];
  for (const category of Object.keys(MAKERS_KEY)) {
    await page.eval(`(() => { try { localStorage.setItem('__yy_sent', '[]'); } catch {} return true; })()`).catch(() => {});
    const got = await sentOf(`${BASE}/${category}/`);
    const first = subSlug(category, CATEGORY_SUBCATEGORIES[category][0]);
    const p = got[0]?.p || {};
    if (!(got.length === 1 && p.category === category && p.sub === first && p.screen === `/${category}`)) wrong.push(`${category}: ${JSON.stringify(got.map((g) => g.p))}(期待 sub=${first} screen=/${category})`);
  }
  check('16 の大分類の入口: 最初の小分類の一覧が 1 回記録され、画面の ID は大分類の入口(専用ページとは別)', wrong, []);
  await page.eval(`(() => { localStorage.setItem('__yy_sent', '[]'); return true; })()`);
  const alc = await sentOf(`${BASE}/exterior-wall/alc/`);
  check('小分類の専用ページ(/exterior-wall/alc/): 画面の ID が専用ページ', alc.map((g) => g.p), [{ screen: '/exterior-wall/alc', category: 'exterior-wall', sub: 'alc' }]);
  await page.eval(`(() => { localStorage.setItem('__yy_sent', '[]'); return true; })()`);
  const second = subSlug('exterior-wall', CATEGORY_SUBCATEGORIES['exterior-wall'][1]);
  const other = await sentOf(`${BASE}/exterior-wall/${second}/`);
  check(`最初でない小分類の専用ページ(/exterior-wall/${second}/)`, other.map((g) => [g.p.sub, g.p.screen]), [[second, `/exterior-wall/${second}`]]);
} finally {
  await br.close();
}

fs.rmSync(OUT, { recursive: true, force: true });
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
