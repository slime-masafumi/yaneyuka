// 切れているメーカーリンクの直し先の候補を、各社の公式サイトの中から探す(人が確かめるための下調べ)。
//   node scripts/suggest-maker-links.mjs [--out 候補.json] [--only=host,host]
//
// ⚠️ URL を推測で作らない。候補にするのは「その会社の公式サイトのトップ(と、そこから 1 回たどったページ)に
//    実際に張られているリンク」だけ。リンクの文字が資料の種類(お問い合わせ・カタログ・営業所・CAD)と合い、
//    開いて 200 が返り、ページの題にもその語があるものを候補として出す。
//    商品ページ(その分類の製品)は機械では決められないので、候補を出すだけで自動では直さない。
//
// 出力は候補の一覧(JSON)。makers.json は書き換えない。採用は scripts/apply-maker-link-fixes.mjs で、目で確かめたものだけ。
// 相手のサーバーに負担をかけない: 1 社 1 本ずつ・間を空ける・1 社あたり最大 12 ページ。
import fs from 'node:fs';

const REPORT = 'src/data/broken-maker-links.json';
const MAKERS = 'src/data/makers.json';
const out = (process.argv.find((a) => a.startsWith('--out=')) || '--out=link-candidates.json').slice(6);
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const UA = 'Mozilla/5.0 (compatible; yaneyuka-linkcheck/2.0; +https://yaneyuka.com/about/)';
const HEADERS = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'ja,en;q=0.5' };
const GAP = 800;
const deep = process.argv.includes('--deep');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 資料の種類ごとの、リンクの文字・URL・ページの題に出る語 */
const SLOT = {
  contact: { text: /お問い?合わ?せ|問合せ|ご相談|コンタクト|contact|inquiry/i, title: /お問い?合わ?せ|問合せ|ご相談|contact|inquiry|サポート|窓口/i, bad: /採用|IR|株主|報道|プレス|個人情報|privacy|recruit/i },
  catalog: { text: /カタログ|資料請求|資料ダウンロード|catalog|catalogue/i, title: /カタログ|資料|catalog|ダウンロード/i, bad: /採用|IR/i },
  office: { text: /営業所|事業所|拠点|ショールーム|所在地|アクセス|会社概要|ネットワーク|office|showroom|access|network/i, title: /営業所|事業所|拠点|ショールーム|所在地|アクセス|会社概要|ネットワーク|会社情報/i, bad: /採用|IR|recruit/i },
  cad: { text: /CAD|BIM|図面|設計資料|技術資料|データダウンロード/i, title: /CAD|BIM|図面|設計|技術資料|ダウンロード/i, bad: /採用/i },
  sample: { text: /サンプル|見本/i, title: /サンプル|見本/i, bad: /採用/i },
  products: { text: /製品|商品|ラインアップ|ラインナップ|products?|lineup/i, title: /製品|商品|ラインアップ|ラインナップ|products?/i, bad: /採用|IR/i },
};
const SLOTS = Object.keys(SLOT);

async function get(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ac.signal, headers: HEADERS });
    const type = res.headers.get('content-type') || '';
    const body = /html|xml|text/.test(type) ? await res.text() : '';
    return { status: res.status, url: res.url, body, type };
  } catch (e) {
    return { status: 0, url, body: '', type: '', error: String(e?.cause?.code || e?.name) };
  } finally {
    clearTimeout(timer);
  }
}
const strip = (s) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const titleOf = (html) => strip((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').slice(0, 80);
const h1Of = (html) => strip((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || [])[1] || '').slice(0, 60);

/** ページの中のリンク(同じ会社のサイトの中だけ)。{ href, text } */
function anchors(html, base) {
  const out = [];
  const host = new URL(base).host.replace(/^www\./, '');
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)[^>]*>([\s\S]*?)<\/a>/gi)) {
    let href;
    try {
      href = new URL(m[1].trim(), base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(href.protocol)) continue;
    // 同じ会社のサイト(サブドメインは可)と、よく使われるフォーム・電子カタログの置き場だけ
    const h = href.host.replace(/^www\./, '');
    const same = h === host || h.endsWith(`.${host.split('.').slice(-3).join('.')}`) || host.endsWith(`.${h.split('.').slice(-3).join('.')}`);
    if (!same) continue;
    const alt = (/<img[^>]*alt=["']([^"']*)/i.exec(m[2]) || [])[1] || '';
    const text = (strip(m[2]) || alt).slice(0, 40);
    if (!text) continue;
    href.hash = '';
    out.push({ href: href.href, text });
  }
  return out;
}

const report = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
const makers = JSON.parse(fs.readFileSync(MAKERS, 'utf8'));
const brokenSet = new Set(report.broken.map((b) => b.url));

// 切れているリンクを、会社のサイト(オリジン)ごと・資料の種類ごとにまとめる
const jobs = new Map(); // origin -> { names:Set, slots: Map(slot -> Set(url)) }
for (const [category, list] of Object.entries(makers)) {
  for (const m of list) {
    for (const slot of SLOTS) {
      const u = m[slot];
      if (!brokenSet.has(u)) continue;
      const origin = new URL(u).origin;
      if (only.length && !only.some((h) => origin.includes(h))) continue;
      const j = jobs.get(origin) ?? jobs.set(origin, { names: new Set(), cats: new Set(), slots: new Map() }).get(origin);
      j.names.add(m.name);
      j.cats.add(category);
      (j.slots.get(slot) ?? j.slots.set(slot, new Set()).get(slot)).add(u);
    }
  }
}
console.log(`切れているリンクのある会社のサイト: ${jobs.size}`);

const results = [];
const queue = [...jobs.entries()];
async function worker() {
  for (;;) {
    const job = queue.shift();
    if (!job) return;
    const [origin, j] = job;
    const top = await get(origin);
    const rec = { origin, names: [...j.names], categories: [...j.cats], top: { status: top.status, final: top.url, title: titleOf(top.body) }, slots: {} };
    if (top.status !== 200 || !top.body) {
      for (const [slot, urls] of j.slots) rec.slots[slot] = { broken: [...urls], candidates: [], note: `トップが開けない(${top.status || top.error})` };
      results.push(rec);
      continue;
    }
    let links = anchors(top.body, top.url);
    // トップに無ければ、サイトマップのページ(トップから張られているもの)のリンクも見る
    if (deep) {
      const map = links.find((l) => /サイトマップ|sitemap/i.test(l.text));
      if (map) {
        await sleep(GAP);
        const page = await get(map.href);
        if (page.status === 200) links = [...links, ...anchors(page.body, page.url)];
      }
    }
    let budget = 11;
    for (const [slot, urls] of j.slots) {
      const spec = SLOT[slot];
      // リンクの文字が資料の種類に合うもの。同じ URL は 1 回。浅い URL を先に
      const seen = new Set();
      const cands = links
        .filter((l) => spec.text.test(l.text) && !spec.bad.test(l.text) && !seen.has(l.href) && seen.add(l.href))
        .sort((a, b) => a.href.length - b.href.length)
        .slice(0, 3);
      const checked = [];
      for (const c of cands) {
        if (budget-- <= 0) break;
        await sleep(GAP);
        const page = await get(c.href);
        const title = titleOf(page.body);
        const h1 = h1Of(page.body);
        checked.push({ url: page.status === 200 ? page.url : c.href, linkText: c.text, status: page.status, title, h1, titleMatches: spec.title.test(`${title} ${h1}`) });
      }
      rec.slots[slot] = { broken: [...urls], candidates: checked };
    }
    results.push(rec);
    console.log(`  ${results.length}/${jobs.size} ${[...j.names][0]} ${origin}`);
    await sleep(GAP);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
results.sort((a, b) => a.origin.localeCompare(b.origin));
fs.writeFileSync(out, `${JSON.stringify(results, null, 1)}\n`);
const good = results.flatMap((r) => Object.values(r.slots)).filter((s) => s.candidates.some((c) => c.status === 200 && c.titleMatches)).length;
console.log(`候補あり ${good} / 資料の種類 ${results.flatMap((r) => Object.keys(r.slots)).length} → ${out}`);
