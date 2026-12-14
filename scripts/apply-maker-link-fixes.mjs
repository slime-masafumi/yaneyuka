// 目で確かめたメーカーリンクの直しを makers.json に入れる。
//   node scripts/apply-maker-link-fixes.mjs 直し.json [--dry]
//
// 直し.json は { "古い URL": "新しい URL" | { "to": "新しい URL", "loginRequired": true } } の表。
// 新しい URL が空文字なら、そのリンクを外す(載せるページが公式サイトに無いと確かめたとき)。
// 入れる前に、新しい URL を実際に開いて 200 が返ることを確かめる(返らなければ入れない)。
// 入れた URL は src/data/maker-link-review.json に「人が確かめた日」として残す(自動の検査の日とは別)。
//
// ⚠️ URL を推測で作らない。ここに渡すのは、公式サイトを開いて資料の種類まで合っていると確かめたものだけ。
// ⚠️ pages(メーカーが載っている小分類)は触らない。
import fs from 'node:fs';

const MAKERS = 'src/data/makers.json';
const REVIEW = 'src/data/maker-link-review.json';
const SLOTS = ['products', 'catalog', 'office', 'contact', 'sample', 'cad'];
const file = process.argv[2];
const dry = process.argv.includes('--dry');
if (!file) {
  console.error('使い方: node scripts/apply-maker-link-fixes.mjs 直し.json [--dry]');
  process.exit(1);
}
const fixes = JSON.parse(fs.readFileSync(file, 'utf8'));
const makers = JSON.parse(fs.readFileSync(MAKERS, 'utf8'));
const review = JSON.parse(fs.readFileSync(REVIEW, 'utf8'));
const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const UA = 'Mozilla/5.0 (compatible; yaneyuka-linkcheck/2.0; +https://yaneyuka.com/about/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ok(url) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ac.signal, headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'ja' } });
    try {
      await res.body?.cancel();
    } catch {
      /* 無視 */
    }
    return res.status;
  } catch (e) {
    return String(e?.cause?.code || e?.name);
  } finally {
    clearTimeout(t);
  }
}

let applied = 0;
let removed = 0;
const rejected = [];
const lastHost = new Map();
for (const [from, spec] of Object.entries(fixes)) {
  const to = typeof spec === 'string' ? spec : spec.to;
  const login = typeof spec === 'object' && spec.loginRequired;
  if (to) {
    // 同じ会社のサーバーへ続けて送らない
    const host = new URL(to).host;
    const wait = 800 - (Date.now() - (lastHost.get(host) || 0));
    if (wait > 0) await sleep(wait);
    const status = await ok(to);
    lastHost.set(host, Date.now());
    if (status !== 200) {
      rejected.push(`${from} -> ${to} (${status})`);
      continue;
    }
  }
  let hit = 0;
  for (const list of Object.values(makers)) {
    for (const m of list) {
      for (const slot of SLOTS) {
        if (m[slot] === from) {
          m[slot] = to;
          hit++;
        }
      }
    }
  }
  if (!hit) {
    rejected.push(`${from} (makers.json に無い)`);
    continue;
  }
  if (to) {
    (login ? review.loginRequired : review.verified)[to] = today;
    applied += hit;
  } else removed += hit;
}
if (!dry) {
  fs.writeFileSync(MAKERS, `${JSON.stringify(makers, null, 2)}\n`);
  const sort = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(REVIEW, `${JSON.stringify({ _: review._, verified: sort(review.verified), loginRequired: sort(review.loginRequired) }, null, 2)}\n`);
}
console.log(`${dry ? '(確認のみ) ' : ''}直した箇所 ${applied} / 外した箇所 ${removed} / 入れなかった ${rejected.length}`);
for (const r of rejected) console.log(`  × ${r}`);
