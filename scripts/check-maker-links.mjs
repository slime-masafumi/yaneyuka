// 建材メーカーの外部リンクを全件チェックし、結果を JSON に書き出す。
//   ローカル: npm run check:links          (全件)
//             npm run check:links -- --only=ykkap.co.jp,clion.co.jp   (ホストを絞って確かめる。結果は書かない)
//             npm run check:links -- --prune   (通信なし。直してデータから消えたリンクを結果から外す)
//   自動   : .github/workflows/check-maker-links.yml が週1回実行
//
// 出力: src/data/broken-maker-links.json
//   src/lib/makerLinkState.ts が読み、表・絞り込み・件数・資料箱が同じ判定を使う。
//
// 2026-12 に作り直した。それまでの検査は:
//   - HEAD で 404 が返ると、GET で確かめずに「切れている」と決めていた(HEAD に 404 を返すだけのサイトがある)
//   - 並列に投げるので、同じ会社のサーバーに同時に何本も当たっていた
//   - 1 回つながらなかっただけのリンクと、何週も続けて切れているリンクを区別していなかった
//   - 会社のトップへ転送されているだけのリンク(ページは消えている)を「正常」と数えていた
//
// いま:
//   1. HEAD。2xx 以外は GET で確かめ直す(ブラウザに近いヘッダで)
//   2. 同じホストには 1 本ずつ、間を空けて送る(相手のサーバーに負担をかけない)
//   3. つながらなかったものは、最後に 1 回だけ時間を延ばして確かめ直す(再試行は 1 回まで)
//   4. 状態を分ける:
//        ok           … 開けた
//        broken       … GET でも 404 / 410
//        error        … 401 / 403 / 429 / 5xx など。切れているとは限らない(ボット対策・一時的な障害)。画面では「確認中」
//        unreachable  … つながらない。timeout(時間切れ)と、DNS・証明書などの接続の失敗を reason で分ける
//   5. 前回の結果と比べて、続けて失敗した回数(fails)と最初に失敗した日(since)を持つ。
//      初めて 404 になったリンクは画面では「確認中」、2 回続いたら「要更新」(src/lib/makerLinkState.ts)
//   6. 別の場所へ転送されたリンクは転送先(final)を残す。会社のトップへ転送されたものは redirectedToTop に入れて確認の対象にする
//   7. 前回から変わったもの(新しく切れた・直った)を changes に出す
//
// 自動の検査の日(generatedAt)と、人が開いて確かめた日(src/data/maker-link-review.json)は別に持つ。

import fs from 'node:fs';
import path from 'node:path';

const MAKERS_FILE = 'src/data/makers.json';
const OUT_FILE = 'src/data/broken-maker-links.json';
/** 同時に相手にするホストの数。1 つのホストには 1 本ずつしか送らない */
const HOST_CONCURRENCY = 8;
/** 同じホストへ続けて送るときの間隔 */
const HOST_GAP_MS = 700;
const TIMEOUT_MS = 15000;
const RETRY_TIMEOUT_MS = 30000;
const UA = 'Mozilla/5.0 (compatible; yaneyuka-linkcheck/2.0; +https://yaneyuka.com/about/)';
const HEADERS = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8', 'Accept-Language': 'ja,en;q=0.5' };

const SLOTS = ['products', 'catalog', 'office', 'contact', 'sample', 'cad'];
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);

/**
 * 検査対象は src/data/makers.json(表示に使うデータと同じ場所)。
 */
function collectUrls() {
  const makers = JSON.parse(fs.readFileSync(MAKERS_FILE, 'utf8'));
  const urls = new Set();
  for (const list of Object.values(makers)) {
    for (const maker of list) {
      for (const slot of SLOTS) {
        const u = maker[slot];
        if (typeof u === 'string' && /^https?:\/\//.test(u)) urls.add(u.trim());
      }
    }
  }
  return [...urls].sort();
}

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(url, method, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, redirect: 'follow', signal: ac.signal, headers: HEADERS });
    // 本文は読まない(GET でも先頭だけ受けて切る)
    try {
      await res.body?.cancel();
    } catch {
      /* 無視 */
    }
    return { status: res.status, final: res.url };
  } finally {
    clearTimeout(timer);
  }
}

/** 転送先が「会社のトップ」か(元のリンクはトップではないのに) */
function wentToTop(url, final) {
  try {
    const a = new URL(url);
    const b = new URL(final);
    const top = (p) => p.replace(/\/(index\.(html?|php))?$/, '') === '';
    return !top(a.pathname) && top(b.pathname) && !b.search;
  } catch {
    return false;
  }
}

async function check(url, timeoutMs = TIMEOUT_MS) {
  try {
    let r = await request(url, 'HEAD', timeoutMs);
    // HEAD に 2xx 以外を返すサイトは多い(404・403・405・501 …)。GET で確かめてから判断する
    if (r.status < 200 || r.status >= 300) {
      await sleep(HOST_GAP_MS);
      r = await request(url, 'GET', timeoutMs);
    }
    const { status, final } = r;
    const moved = final && final.replace(/\/$/, '') !== url.replace(/\/$/, '') ? final : '';
    if (status === 404 || status === 410) return { url, state: 'broken', status };
    if (status >= 200 && status < 300) return { url, state: 'ok', status, ...(moved ? { final: moved, toTop: wentToTop(url, moved) } : {}) };
    // 401・403・429・5xx など。開ける場合があるので「切れている」とは決めない
    return { url, state: 'error', status };
  } catch (e) {
    const code = String(e?.cause?.code || e?.name || e?.message);
    const reason = code === 'AbortError' || /TIMEOUT/i.test(code) ? 'timeout' : code;
    return { url, state: 'unreachable', status: 0, reason };
  }
}

/** --prune: 通信せずに、makers.json から無くなったリンク(直したもの)を結果から外して件数を合わせる */
function prune() {
  const urls = new Set(collectUrls());
  const report = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
  const before = report.broken.length;
  for (const k of ['broken', 'unreachable', 'error', 'redirectedToTop']) report[k] = (report[k] || []).filter((e) => urls.has(e.url));
  report.checked = urls.size;
  report.summary = { broken: report.broken.length, unreachable: report.unreachable.length, error: report.error.length, redirectedToTop: report.redirectedToTop.length };
  // 直して入れ替えたリンクは、入れるときに開けることを確かめてある(scripts/apply-maker-link-fixes.mjs)
  report.summary = { ok: urls.size - report.broken.length - report.unreachable.length - report.error.length, ...report.summary };
  report.prunedAt = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2) + '\n');
  console.log(`404 / 410: ${before} → ${report.broken.length}(データから消えた ${before - report.broken.length} 件を外しました)`);
}

async function run() {
  if (process.argv.includes('--prune')) return prune();
  let urls = collectUrls();
  if (only.length) urls = urls.filter((u) => only.some((h) => hostOf(u).endsWith(h)));
  console.log(`対象URL: ${urls.length} 件`);

  // ホストごとにまとめ、1 つのホストには 1 本ずつ送る
  const byHost = new Map();
  for (const u of urls) (byHost.get(hostOf(u)) ?? byHost.set(hostOf(u), []).get(hostOf(u))).push(u);
  const hosts = [...byHost.keys()];
  console.log(`ホスト: ${hosts.length} / 同時 ${HOST_CONCURRENCY} ホスト・同じホストは ${HOST_GAP_MS}ms 空けて 1 本ずつ`);

  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: HOST_CONCURRENCY }, async () => {
      while (next < hosts.length) {
        const list = byHost.get(hosts[next++]);
        for (const url of list) {
          results.push(await check(url));
          if (results.length % 100 === 0) console.log(`  ${results.length}/${urls.length} 件完了`);
          await sleep(HOST_GAP_MS);
        }
      }
    }),
  );

  // つながらなかったものを、1 件ずつ時間を延ばして 1 回だけ確かめ直す
  const suspects = results.filter((r) => r.state === 'unreachable');
  if (suspects.length) {
    console.log(`\n接続できなかった ${suspects.length} 件を1件ずつ再確認します...`);
    let recovered = 0;
    for (const r of suspects) {
      const retry = await check(r.url, RETRY_TIMEOUT_MS);
      if (retry.state !== 'unreachable') recovered++;
      for (const k of Object.keys(r)) delete r[k];
      Object.assign(r, retry);
      await sleep(300);
    }
    console.log(`  ${recovered} 件は再確認で応答しました`);
  }

  if (only.length) {
    for (const r of results.sort((a, b) => a.url.localeCompare(b.url))) console.log(`${r.state.padEnd(11)} ${r.status || r.reason || ''} ${r.url}${r.final ? ` -> ${r.final}` : ''}`);
    console.log('\n(--only のときは結果を書き出しません)');
    return;
  }

  // 前回の結果と比べる(続けて失敗した回数・最初に失敗した日・変化)
  let prev = { broken: [], unreachable: [], error: [] };
  try {
    prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
  } catch {
    /* 初回 */
  }
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const prevOf = new Map();
  for (const state of ['broken', 'unreachable', 'error']) for (const e of prev[state] || []) prevOf.set(e.url, { state, ...e });
  const streak = (r) => {
    const p = prevOf.get(r.url);
    // 以前の版の記録(fails なし)は、すでに何週も続いているものとして扱う
    const same = p && p.state === r.state;
    return { fails: same ? (p.fails ?? 2) + 1 : 1, since: same ? p.since || prev.generatedAt || today : today };
  };

  const by = (s) => results.filter((r) => r.state === s).sort((a, b) => a.url.localeCompare(b.url));
  const broken = by('broken');
  const unreachable = by('unreachable');
  const errored = by('error');
  const toTop = results.filter((r) => r.state === 'ok' && r.toTop).sort((a, b) => a.url.localeCompare(b.url));

  const failing = new Set([...broken, ...unreachable, ...errored].map((r) => r.url));
  const changes = {
    // 今回はじめて切れた(次回も切れていれば「要更新」になる)
    newlyBroken: broken.filter((r) => prevOf.get(r.url)?.state !== 'broken').map((r) => r.url),
    // 前回は切れていたが、今回は開けた
    recovered: [...prevOf.values()].filter((p) => p.state === 'broken' && !failing.has(p.url) && urls.includes(p.url)).map((p) => p.url),
    // データから消えた(直した)リンク
    removed: [...prevOf.values()].filter((p) => p.state === 'broken' && !urls.includes(p.url)).length,
  };

  const report = {
    // 自動の検査の日。人が開いて確かめた日は src/data/maker-link-review.json
    generatedAt: today,
    checked: urls.length,
    summary: {
      ok: results.filter((r) => r.state === 'ok').length,
      broken: broken.length,
      unreachable: unreachable.length,
      error: errored.length,
      redirectedToTop: toTop.length,
    },
    // 404 / 410。fallback = 代わりに開く会社のトップ(画面では「企業サイト」と出す)
    broken: broken.map((r) => {
      let fallback = null;
      try {
        fallback = new URL(r.url).origin;
      } catch {
        /* なし */
      }
      return { url: r.url, status: r.status, fallback, ...streak(r) };
    }),
    // つながらない。reason: timeout = 時間切れ / そのほか = DNS・証明書・接続の失敗
    unreachable: unreachable.map((r) => ({ url: r.url, reason: r.reason, ...streak(r) })),
    // 401 / 403 / 429 / 5xx など。切れているとは限らない
    error: errored.map((r) => ({ url: r.url, status: r.status, ...streak(r) })),
    // 開けるが、会社のトップへ転送された(元のページは無くなっている可能性が高い)。人が確かめる
    redirectedToTop: toTop.map((r) => ({ url: r.url, final: r.final })),
    changes,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2) + '\n');

  console.log('');
  console.log(`正常            : ${report.summary.ok}`);
  console.log(`404 / 410       : ${report.summary.broken}(うち今回はじめて ${changes.newlyBroken.length})`);
  console.log(`接続不可        : ${report.summary.unreachable}(時間切れ ${unreachable.filter((r) => r.reason === 'timeout').length})`);
  console.log(`確認が要る応答  : ${report.summary.error}(403・429・5xx など)`);
  console.log(`トップへ転送    : ${report.summary.redirectedToTop}`);
  console.log(`前回から直った  : ${changes.recovered.length} / データから消えた ${changes.removed}`);
  if (changes.newlyBroken.length) console.log(`\n新しく切れたリンク(確認の対象):\n${changes.newlyBroken.slice(0, 40).map((u) => `  ${u}`).join('\n')}`);
  console.log(`-> ${OUT_FILE} に書き出しました`);
}

run();
