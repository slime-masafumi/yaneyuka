// メーカーのお知らせ(ホーム・建材ページ)を作る。  node scripts/update-maker-notes.mjs
//
// src/data/maker-feeds.json にある各社の配信(RSS / Atom)を読み、記事 1 本ずつの
// 題・記事の URL・公開日を src/data/maker-notes.json に書く。
//
// 2026-12 まで: ホームと建材ページは maker-feeds.json の sample(配信を見つけた 2026-11-13 時点の題 2 本)を
// そのまま出していた。日付は全部同じ、題を押すと会社のトップ、メールの障害や休業の案内まで並んでいた。
//
//   - 記事ごとの URL と公開日を持つ(題を押すとその記事が開く)
//   - 公開日(記事の日付)と取得日(この処理を回した日)を分ける
//   - 障害・休業・採用・決算など、設計に関係ない案内は出さない
//   - 展示会・セミナーの案内は公開から 30 日、そのほかは 60 日で落とす
//   - 同じ題・同じ URL は 1 本にする
//   - 1 本も読めない配信は「止まっている配信」として数え、結果に残す
//
// 相手のサーバーに負担をかけない: 同時に 6 本まで・1 配信 1 回・再試行なし・15 秒で打ち切り。
// 載せるのは題と公開日と記事へのリンクだけ(本文は転載しない)。
import fs from 'node:fs';

const FEEDS = 'src/data/maker-feeds.json';
const OUT = 'src/data/maker-notes.json';
const TIMEOUT_MS = 15000;
const CONCURRENCY = 6;
const UA = 'Mozilla/5.0 (compatible; yaneyuka-notes/1.0; +https://yaneyuka.com/about/)';
const MAX_AGE_DAYS = 60;
const EVENT_AGE_DAYS = 30;
const PER_MAKER = 2;

/** 設計に関係ない案内(出さない) */
const NOISE = /障害|不具合のお詫び|お詫び|休業|休暇|年末年始|夏季|冬季|GW|ゴールデンウィーク|営業時間|臨時|メンテナンス|停止|遅延|欠品|納期|台風|地震|大雨|大雪|採用|新卒|インターン|求人|人事|役員|組織変更|決算|業績|株主|配当|IR|なりすまし|偽サイト|不審|注意喚起|メディア掲載|雑誌掲載|新聞掲載|テレビ|放送|CM|SNS|キャンペーン|プレゼント|コラム|ブログ|メルマガ|ご挨拶|社長|周年|寄付|寄贈|協賛|スポーツ|受賞|表彰|掲載されました|紹介されました|新聞に|雑誌に|レポート|発表会/;
/** 種類(優先して出したいもの) */
const KINDS = [
  ['発売', /新発売|発売|販売(を)?開始|受注(を)?開始|新製品|新商品|新登場|ラインアップ|ラインナップ|新シリーズ/],
  ['新色・仕様', /新色|新柄|カラー.*追加|仕様変更|モデルチェンジ|リニューアル|改良/],
  ['カタログ', /カタログ/],
  ['CAD・BIM', /CAD|BIM|図面データ|データ(を)?(更新|追加|公開)/i],
  ['認定', /認定(を)?取得|大臣認定|認定番号|不燃認定|防火認定|JIS(認証|規格)/],
  ['技術情報', /技術資料|施工要領|施工マニュアル|設計資料|納まり|標準仕様|技術情報/],
  ['価格改定', /価格改定|価格変更|値上げ/],
  // 展示会・セミナーは建築に関係するものだけ(半導体・医療などの展示会は出さない)
  ['展示会', /(建築|建材|建設|住宅|住まい|リフォーム|インテリア|設計|施工|ジャパンホーム|ジャパンビルド|JAPAN BUILD|JAPAN SHOP|ジャパンショップ).*(展示会|出展|展|セミナー|ウェビナー|フェア)|(展示会|出展|セミナー|ウェビナー|フェア).*(建築|建材|建設|住宅|リフォーム|設計|施工)/i],
];

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, ' ')
    .trim();

const tag = (block, names) => {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(block);
    if (m) return decode(m[1]);
  }
  return '';
};

function linkOf(block, base) {
  // RSS: <link>URL</link> / Atom: <link href="URL" rel="alternate"/>
  let url = tag(block, ['link']);
  if (!url) {
    const alt = /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(block) || /<link[^>]*href=["']([^"']+)["']/i.exec(block);
    url = alt ? decode(alt[1]) : '';
  }
  if (!url) url = tag(block, ['guid', 'id']);
  try {
    const u = new URL(url, base);
    return /^https?:$/.test(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
}

function parse(xml, base) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks
    .map((b) => {
      const t = Date.parse(tag(b, ['pubDate', 'dc:date', 'published', 'updated']));
      return { title: tag(b, ['title']), link: linkOf(b, base), date: Number.isNaN(t) ? '' : new Date(t + 9 * 3600_000).toISOString().slice(0, 10) };
    })
    .filter((it) => it.title && it.link && it.date);
}

async function get(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ac.signal, headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return { url: res.url, body: await res.text() };
  } catch (e) {
    return { error: e?.name === 'AbortError' ? 'timeout' : 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const daysAgo = (d) => Math.round((Date.parse(today) - Date.parse(d)) / 86400_000);

const { feeds } = JSON.parse(fs.readFileSync(FEEDS, 'utf8'));
const queue = feeds.filter((f) => f.feed);
const notes = [];
const stopped = [];
let read = 0;

async function worker() {
  for (;;) {
    const f = queue.shift();
    if (!f) return;
    const doc = await get(f.feed);
    if (doc.error) {
      stopped.push({ name: f.name, feed: f.feed, reason: doc.error });
      continue;
    }
    const items = parse(doc.body, doc.url);
    if (!items.length) {
      stopped.push({ name: f.name, feed: f.feed, reason: 'no-items' });
      continue;
    }
    read++;
    const seen = new Set();
    const kept = [];
    for (const it of items.sort((a, b) => b.date.localeCompare(a.date))) {
      const age = daysAgo(it.date);
      if (age < 0 || age > MAX_AGE_DAYS) continue;
      if (it.title === f.name || it.title.length < 6) continue;
      if (NOISE.test(it.title)) continue;
      const kind = KINDS.find(([, re]) => re.test(it.title))?.[0] ?? '';
      // 種類の分からない案内は出さない(件数を埋めるために載せない)
      if (!kind) continue;
      if (kind === '展示会' && age > EVENT_AGE_DAYS) continue;
      // 記事の URL が会社のトップと同じものは、記事の URL が取れていない
      try {
        const u = new URL(it.link);
        if (u.pathname.replace(/\/$/, '') === '' || /\.(xml|rdf|rss)$/i.test(u.pathname) || it.link === f.feed) continue;
      } catch {
        continue;
      }
      const key = it.title.replace(/\s/g, '');
      if (seen.has(key) || seen.has(it.link)) continue;
      seen.add(key).add(it.link);
      kept.push({ maker: f.name, categories: f.categories || [], title: it.title.slice(0, 120), link: it.link, date: it.date, kind });
      if (kept.length >= PER_MAKER) break;
    }
    notes.push(...kept);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

notes.sort((a, b) => b.date.localeCompare(a.date) || a.maker.localeCompare(b.maker));
stopped.sort((a, b) => a.name.localeCompare(b.name));
const out = {
  // 取得日(この処理を回した日)。記事の公開日は items[].date
  generatedAt: today,
  feeds: feeds.filter((f) => f.feed).length,
  read,
  maxAgeDays: MAX_AGE_DAYS,
  items: notes,
  stopped,
};
fs.writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`);
console.log(`配信 ${out.feeds} 本 / 読めた ${read} 本 / 止まっている ${stopped.length} 本 / 載せる記事 ${notes.length} 本(${MAX_AGE_DAYS} 日以内)`);
const byKind = {};
for (const n of notes) byKind[n.kind] = (byKind[n.kind] || 0) + 1;
console.log(Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(' / '));
