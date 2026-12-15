// 広告主向けの掲載レポート(管理者用。読むだけ。本番 DB には書かない)。2026-12
//
//   node --env-file=.env.local --import ./scripts/lib/register-ts.mjs scripts/ad-report.mjs --from 2027-01-10 --to 2027-02-08 --advertiser adv-id
//   … --campaign cp-id      キャンペーンで絞る
//   … --csv                 CSV も出す
//   … --html                印刷できる HTML も出す(ブラウザで開いて「印刷」→ PDF)
//   … --out reports         出力先(既定 reports/。.gitignore 済み。公開リポジトリに入れない)
//   エミュレーターで確かめるとき: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 を付ける
//
// /api/track が site_events_daily/{YYYY-MM-DD} に残した日ごとの合計を、広告主・キャンペーンごとに足し合わせる。
// 広告の ID・枠・掲載期間は src/data/ads.ts から読む。
//
// 数え方(レポートにも同じ文を載せる):
//   表示       … 広告の画像まで読み込まれた回数。同じページ表示・同じ枠・同じ原稿で 1 回
//   視認表示   … 広告の面積の 50% 以上が、前面のタブで連続 1 秒以上見えた回数(当サイトの基準)
//   クリックされた視認表示 … 視認表示のうち、1 回以上押された表示の数(1 表示につき 1 回)
//   クリック率 … クリックされた視認表示 ÷ 視認表示。分子は分母の内数なので 100% を超えない。視認表示が 0 のときは出さない
//   延べクリック … 広告が押された回数(同じ表示で何度押しても、押した回数)
//   視認前クリック … 視認表示の条件を満たす前に押された表示の数
//   製品紹介ページ … 来た経路で分ける(この広告から / 検索エンジン / サイト内検索 / そのほか)。広告の成果は「この広告から」の行だけ
//   未計測     … メーカー側での問い合わせ成立・見積依頼・採用・売上。クリックから推定しない
// 除外: 運営者自身の閲覧 / localhost・プレビュー / 機械的なアクセス / 画像の読み込みに失敗した表示 /
//       背面のタブ / クッキーの案内で「拒否」を選んだ方 / 各アプリの法的文書・サポートのページ
import fs from 'node:fs';
import path from 'node:path';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { ADS } from '../src/data/ads.ts';
import { PRODUCTS } from '../src/data/products.ts';
import { AD_SLOTS } from '../src/lib/ads.ts';
import { parseCounterKey } from '../src/lib/trackSpec.ts';
import { MEASUREMENT_START } from '../src/data/measurement.ts';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const flag = (name) => process.argv.includes(`--${name}`);
const jst = (offset = 0) => new Date(Date.now() + 9 * 3600_000 - offset * 86400_000).toISOString().slice(0, 10);
const from = arg('from') || jst(29);
const to = arg('to') || jst(0);
const advertiser = arg('advertiser');
const campaign = arg('campaign');
const outDir = arg('out') || 'reports';
if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
  console.error('--from と --to は YYYY-MM-DD で、from ≦ to にしてください');
  process.exit(1);
}

/**
 * 集計を始めた日。これより前は数えていない(0 ではなく「未計測」と書き、合計にも入れない)。
 *   --measure-start YYYY-MM-DD で渡す。無ければ src/data/measurement.ts の MEASUREMENT_START。
 *   どちらも空 = 本番でまだ数え始めていない → 全部「未計測」。
 *   エミュレーターで確かめるときは、--measure-start が無ければ期間の初日から数えたものとして扱う。
 */
const MEASURE_START = arg('measure-start') || MEASUREMENT_START || (process.env.FIRESTORE_EMULATOR_HOST ? from : '');
if (MEASURE_START && !/^\d{4}-\d{2}-\d{2}$/.test(MEASURE_START)) {
  console.error('--measure-start は YYYY-MM-DD で指定してください');
  process.exit(1);
}
/** 期間のうち、数えている範囲(開始日以降)。無ければ null */
const measuredFrom = !MEASURE_START || MEASURE_START > to ? null : MEASURE_START > from ? MEASURE_START : from;

const raw = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'testsite-7f2a6' });
else if (raw) initializeApp({ credential: cert(JSON.parse(raw)) });
else {
  console.error('サービスアカウントがありません(node --env-file=.env.local で渡す)');
  process.exit(1);
}
const db = getFirestore();

const ads = ADS.filter((a) => (!advertiser || a.advertiserId === advertiser) && (!campaign || a.campaignId === campaign));
const adIds = new Set(ads.map((a) => a.id));
const productIds = new Set(ads.map((a) => a.productId).filter(Boolean));

// 数え始める前の日の記録(確認作業などで残ったもの)は読まない
const snap = measuredFrom ? await db.collection('site_events_daily').where('day', '>=', measuredFrom).where('day', '<=', to).get() : { docs: [] };
const days = snap.docs.map((d) => d.data()).sort((a, b) => a.day.localeCompare(b.day));

// 広告 × 枠 ごと
const rows = new Map();
const row = (ad, slot) => {
  const k = `${ad}|${slot}`;
  if (!rows.has(k)) rows.set(k, { ad, slot, impression: 0, viewable: 0, viewedClick: 0, click: 0, earlyClick: 0, clickBy: {} });
  return rows.get(k);
};
// 製品 × 経路 ごと(製品紹介ページの閲覧と、資料ごとの遷移)。
// 経路: ad = 対象の広告を押して来た / search = 検索エンジン / site-search = サイト内検索 / rest = そのほか
// (サイト内のほかのページ・参照元なし・ほかのサイト・対象外の広告・経路の記録が無い古い集計)
const VIAS = ['ad', 'post-ad', 'search', 'site-search', 'rest'];
const VIA_LABEL = { ad: 'この広告から', 'post-ad': '広告に触れたあとの再訪・30 分を過ぎた操作', search: '検索エンジンから', 'site-search': 'サイト内検索から', rest: 'そのほか' };
const prod = new Map();
const prow = (id, via) => {
  const k = `${id}|${via}`;
  return prod.get(k) ?? prod.set(k, { view: 0, catalog: 0, cad: 0, sample: 0, contact: 0, products: 0, detail: 0, site: 0 }).get(k);
};
/** 集計のキーから経路を決める。「この広告から」と数えるのは、対象の広告の ID が付いているものだけ */
const viaOf = (p) => (p.via === 'ad' || p.via === 'post-ad' ? (p.ad && adIds.has(p.ad) ? p.via : 'rest') : p.via === 'search' || p.via === 'site-search' ? p.via : 'rest');

for (const d of days) {
  for (const [key, n] of Object.entries(d.by || {})) {
    const { event, params: p } = parseCounterKey(key);
    const count = Number(n) || 0;
    if (p.product && productIds.has(p.product) && (event === 'product_view' || event.startsWith('maker_'))) {
      // 製品紹介ページでの出来事(広告の ID が付いていても、広告枠の表示・クリックではない)
      const r = prow(p.product, viaOf(p));
      if (event === 'product_view') r.view += count;
      else if (p.resource && p.resource in r) r[p.resource] += count;
    } else if (p.ad && adIds.has(p.ad)) {
      const r = row(p.ad, p.slot || '-');
      if (event === 'ad_impression') r.impression += count;
      if (event === 'ad_viewable') r.viewable += count;
      if (event === 'ad_viewed_click') r.viewedClick += count;
      if (event === 'ad_early_click') r.earlyClick += count;
      if (event === 'ad_click') {
        r.click += count;
        r.clickBy[p.resource || 'detail'] = (r.clickBy[p.resource || 'detail'] || 0) + count;
      }
    }
  }
}

const adOf = (id) => ads.find((a) => a.id === id);
// クリック率 = クリックされた視認表示 ÷ 視認表示。分子は分母の内数。集計の取りこぼしで逆転していたら率を出さない
const rate = (viewedClick, viewable) => (viewable > 0 && viewedClick <= viewable ? `${((viewedClick / viewable) * 100).toFixed(1)}%` : '—');
const lines = [...rows.values()].sort((a, b) => a.ad.localeCompare(b.ad) || a.slot.localeCompare(b.slot));
const total = lines.reduce((t, r) => ({ impression: t.impression + r.impression, viewable: t.viewable + r.viewable, viewedClick: t.viewedClick + r.viewedClick, click: t.click + r.click, earlyClick: t.earlyClick + r.earlyClick }), { impression: 0, viewable: 0, viewedClick: 0, click: 0, earlyClick: 0 });
const beforeStart = !measuredFrom || from < measuredFrom;
/** 数えていない期間の数字は「未計測」。数えている期間の 0 は 0 */
const num = (n) => (measuredFrom ? String(n) : '未計測');

const title = `掲載レポート ${from} 〜 ${to}`;
const who = [advertiser && `広告主 ${advertiser}`, campaign && `キャンペーン ${campaign}`].filter(Boolean).join(' / ') || '全広告主(社内用)';
const NOTES = [
  '表示 = 広告の画像まで読み込まれた回数(同じページ表示・同じ枠・同じ原稿で 1 回)。',
  '視認表示 = 広告の面積の 50% 以上が、前面のタブで連続 1 秒以上見えた回数(yaneyuka の基準)。',
  'クリックされた視認表示 = 視認表示のうち、1 回以上押された表示の数(同じ表示を何度押しても 1)。',
  'クリック率 = クリックされた視認表示 ÷ 視認表示。100% を超えません。視認表示が 0 のときは出しません。件数が少ないあいだは、率より件数を見てください。',
  '延べクリック = 押された回数。視認前クリック = 視認表示の条件を満たす前に押された表示の数(率の計算には入れません)。',
  '製品紹介ページの数字は、来た経路で分けています。広告の成果として読めるのは「この広告から」の行だけです。閲覧は、広告のリンクから着いたことを確かめられた製品ページの閲覧(リンクに付けた 1 回かぎりの合い札で照合。押してから 2 分以内。別のタブで開いた場合を含む。広告のクリック 1 回につき 1 回)。資料への遷移は、そのページで広告を押してから 30 分以内に開いたものです。',
  '広告を押したあと 30 分以内に、再読み込み・戻る / 進む・URL の直接入力・ほかのサイトやサイト内のリンクから開いた閲覧(広告のリンクから着いたと確かめられないもの)と、30 分を過ぎてから開かれた資料は「広告に触れたあとの再訪・30 分を過ぎた操作」に分けています(広告の成果には入れません)。広告に触れたあとでも、検索エンジンやサイト内検索から来た閲覧は、その経路の行に入れています。',
  '視認表示になる前に押されただけの表示は、あとから視認表示になっても「クリックされた視認表示」には入れません(視認前クリックにだけ数えます)。右クリックは数えません(左クリック・中クリック・キーボードの Enter を数えます)。',
  '除外しているアクセス: 運営者自身の閲覧、確認用の環境、機械的なアクセス、画像の読み込みに失敗した表示、背面のタブ、クッキーの案内で「拒否」を選んだ方、各アプリの法的文書・サポートのページ。',
  '資料箱への保存・比較に選ばれた回数は、メーカー単位で数えているサイト全体の参考値です。広告ごとの成果としては、このレポートに載せていません。',
  'メーカー側での問い合わせ成立・見積依頼・製品の採用・売上は「未計測」です(当サイトからは確認できません。クリック数から推定しません)。',
  MEASURE_START ? `集計は ${MEASURE_START} に始めました。それより前の日は 0 ではなく未計測で、合計にも入れていません。` : '本番での集計はまだ始めていません。数字はすべて未計測です(0 回という意味ではありません)。',
];

const md = [];
md.push(`# ${title}`, '', `${who} / 集計日 ${jst(0)}(日本時間)/ データのある日 ${days.length} 日`, '');
if (!measuredFrom) md.push(`> この期間は未計測です。${MEASURE_START ? `集計は ${MEASURE_START} に始めました(期間より後)。` : '本番での集計をまだ始めていません(src/data/measurement.ts の MEASUREMENT_START が空)。'}下の表の「未計測」は、0 回という意味ではありません。`, '');
else if (beforeStart) md.push(`> 期間のうち、集計を始めた ${MEASURE_START} より前の日(${from} から)は未計測です。下の数字は ${measuredFrom} 〜 ${to} のものです。`, '');
if (!ads.length) md.push('対象の広告がありません(src/data/ads.ts に、この条件に合う広告が無い)。', '');
else {
  md.push('## 掲載内容', '', '| 広告 | 提供 | 製品 | 掲載期間 | 枠 |', '| --- | --- | --- | --- | --- |');
  for (const a of ads) md.push(`| ${a.id} | ${a.company} | ${a.productName} | ${a.startAt.slice(0, 10)} 〜 ${a.endAt.slice(0, 10)} | ${a.slots.map((s) => AD_SLOTS[s]?.label ?? s).join('、')} |`);
  md.push('', '## 広告の表示とクリック', '');
  if (!measuredFrom) md.push('未計測(集計を始める前の期間です)。', '');
  else if (!lines.length) md.push('この期間の表示・クリックの記録はありません(0 件)。', '');
  else {
    md.push('| 広告 | 掲載場所 | 表示 | 視認表示 | クリックされた視認表示 | クリック率 | 延べクリック | 視認前クリック |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const r of lines) md.push(`| ${r.ad} | ${AD_SLOTS[r.slot]?.label ?? r.slot} | ${r.impression} | ${r.viewable} | ${r.viewedClick} | ${rate(r.viewedClick, r.viewable)} | ${r.click} | ${r.earlyClick} |`);
    md.push(`| 合計 | | ${total.impression} | ${total.viewable} | ${total.viewedClick} | ${rate(total.viewedClick, total.viewable)} | ${total.click} | ${total.earlyClick} |`, '');
  }
  md.push('## 製品紹介ページと資料への遷移', '');
  if (!productIds.size) md.push('製品紹介ページの無い掲載です。', '');
  else {
    md.push('| 製品 | 来た経路 | ページの閲覧 | 商品情報 | カタログ | CAD | サンプル窓口 | 技術相談窓口 | そのほかの資料 |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const id of productIds) {
      const name = PRODUCTS.find((p) => p.id === id)?.name ?? id;
      for (const via of VIAS) {
        const r = prow(id, via);
        md.push(`| ${name} | ${VIA_LABEL[via]}${via === 'ad' ? '(広告の成果)' : '(参考)'} | ${num(r.view)} | ${num(r.products)} | ${num(r.catalog)} | ${num(r.cad)} | ${num(r.sample)} | ${num(r.contact)} | ${num(r.detail + r.site)} |`);
      }
    }
    md.push('');
  }
  md.push('## 未計測', '', '| 項目 | 状態 |', '| --- | --- |', '| メーカー側での問い合わせ成立 | 未計測 |', '| 見積依頼の成立 | 未計測 |', '| 製品の採用 | 未計測 |', '| 売上 | 未計測 |', '');
}
md.push('## 数え方と除外', '', ...NOTES.map((n) => `- ${n}`), '');
console.log(md.join('\n'));

const stem = `ad-report_${advertiser || 'all'}${campaign ? `_${campaign}` : ''}_${from}_${to}`;
if (flag('csv') || flag('html')) fs.mkdirSync(outDir, { recursive: true });
if (flag('csv')) {
  const csv = [['広告ID', '提供', '製品', '掲載場所', '表示', '視認表示', 'クリックされた視認表示', 'クリック率', '延べクリック', '視認前クリック'].join(',')];
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  for (const r of lines) csv.push([r.ad, adOf(r.ad)?.company ?? '', adOf(r.ad)?.productName ?? '', AD_SLOTS[r.slot]?.label ?? r.slot, r.impression, r.viewable, r.viewedClick, rate(r.viewedClick, r.viewable), r.click, r.earlyClick].map(q).join(','));
  csv.push('', ['製品', '来た経路', 'ページの閲覧', '商品情報', 'カタログ', 'CAD', 'サンプル窓口', '技術相談窓口', 'そのほかの資料'].join(','));
  for (const id of productIds) for (const via of VIAS) { const r = prow(id, via); csv.push([PRODUCTS.find((p) => p.id === id)?.name ?? id, VIA_LABEL[via], r.view, r.products, r.catalog, r.cad, r.sample, r.contact, r.detail + r.site].map(q).join(',')); }
  // Excel で文字化けしないよう BOM を付ける
  fs.writeFileSync(path.join(outDir, `${stem}.csv`), `\uFEFF${csv.join('\r\n')}\r\n`);
  console.error(`CSV: ${path.join(outDir, `${stem}.csv`)}`);
}
if (flag('html')) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // Markdown の表を HTML の表に(このレポートが作る形だけを扱う)
  const html = [];
  let inTable = false;
  let inList = false;
  for (const line of md) {
    const closeAll = () => {
      if (inTable) html.push('</tbody></table>');
      if (inList) html.push('</ul>');
      inTable = inList = false;
    };
    if (line.startsWith('|')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (!inTable) {
        closeAll();
        html.push(`<table><thead><tr>${cells.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>`);
        inTable = true;
      } else html.push(`<tr>${cells.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`);
    } else if (line.startsWith('- ')) {
      if (!inList) {
        closeAll();
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${esc(line.slice(2))}</li>`);
    } else {
      closeAll();
      if (line.startsWith('# ')) html.push(`<h1>${esc(line.slice(2))}</h1>`);
      else if (line.startsWith('## ')) html.push(`<h2>${esc(line.slice(3))}</h2>`);
      else if (line.startsWith('> ')) html.push(`<p class="note">${esc(line.slice(2))}</p>`);
      else if (line) html.push(`<p>${esc(line)}</p>`);
    }
  }
  if (inTable) html.push('</tbody></table>');
  if (inList) html.push('</ul>');
  const page = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>${esc(title)}</title><meta name="robots" content="noindex">
<style>@page{size:A4;margin:16mm}body{font:13px/1.8 "Hiragino Sans","Yu Gothic",sans-serif;color:#161a18;max-width:180mm;margin:24px auto;padding:0 12px}h1{font:400 24px/1.4 "Hiragino Mincho ProN","Yu Mincho",serif;border-bottom:3px double #161a18;padding-bottom:10px}h2{font:500 17px/1.4 "Hiragino Mincho ProN","Yu Mincho",serif;border-bottom:1px solid #161a18;padding-bottom:6px;margin-top:28px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:6px 8px 6px 0;border-bottom:1px solid #d9ded9;text-align:left;vertical-align:top}td{text-align:right;font-variant-numeric:tabular-nums}thead th{font-weight:400;color:#46504b;border-bottom-color:#161a18}.note{border-left:3px solid #8a5a00;padding-left:10px;color:#5c4200}ul{padding-left:1.2em}footer{margin-top:30px;padding-top:8px;border-top:1px solid #d9ded9;font-size:11px;color:#46504b}</style>
${html.join('\n')}
<footer>yaneyuka — 合同会社slime — info@yaneyuka.com</footer></html>`;
  fs.writeFileSync(path.join(outDir, `${stem}.html`), page);
  console.error(`HTML: ${path.join(outDir, `${stem}.html`)}`);
}
