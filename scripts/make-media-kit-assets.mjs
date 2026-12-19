// 媒体資料に載せる画面の写真と QR コードを作る。
//   先に: npm run build → npx next start -p 3100(本番のビルド。開発用の表示や確認用の広告が写らない)
//   node scripts/make-media-kit-assets.mjs            (BASE=http://localhost:3100)
//
// 作るもの:
//   public/image/advertise/kit-*.jpg         … 実際の画面の写真(トップ / 建材ページ PC・狭い PC・スマートフォン / 製品紹介ページ)
//   public/image/advertise/qr-advertise-contact.svg … 掲載のご相談ページの QR コード
//   src/data/mediaKitShots.json              … 写真の大きさと、番号の枠を重ねる位置(%)
//
// ⚠️ 写真は JPEG にする。WebP だと、Chrome の PDF 出力(printToPDF)が終わらなかった(2026-12-15)。
// 写真に写す広告は掲載見本(架空の会社・架空の製品)。URL に ?adsample=1 を付けると、広告枠に掲載見本が出る
// (src/components/ads/SponsorSlot.tsx。「掲載例」「架空の製品です」と表示され、集計はされない)。
// クッキーの案内は写さない(撮る前に、案内で「拒否」を選んだ状態にする。集計も Google のアクセス解析も動かない)。
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { launch } from './lib/cdp.mjs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = 'public/image/advertise';
const CONTACT_URL = 'https://yaneyuka.com/advertise/#contact';
fs.mkdirSync(OUT, { recursive: true });

/** 撮る画面。marks = 番号の枠を付ける場所(セレクタと説明) */
const SHOTS = [
  { key: 'home', path: '/', w: 1440, h: 900, marks: [] },
  { key: 'alcPc', path: '/exterior-wall/alc/?adsample=1', w: 1440, h: 760, wait: '.yy-adslot--sidebar .yy-ad', marks: [['.yy-adslot--sidebar .yy-ad', '協賛枠'], ['.yy-mk', 'メーカー比較表(通常掲載)']] },
  { key: 'alcNote', path: '/exterior-wall/alc/?adsample=1', w: 1280, h: 700, wait: '.yy-adslot--sidebar .yy-ad', into: '.yy-adslot--sidebar .yy-ad', marks: [['.yy-adslot--sidebar .yy-ad', '協賛枠'], ['.yy-mk', 'メーカー比較表']] },
  { key: 'alcSp', path: '/exterior-wall/alc/?adsample=1', w: 390, h: 844, scale: 2, wait: '.yy-adslot--sidebar .yy-ad', into: '.yy-adslot--sidebar .yy-ad', marks: [['.yy-adslot--sidebar .yy-ad', '協賛枠'], ['.yy-mk', 'メーカー比較表']] },
  { key: 'product', path: '/products/sample-alc-panel/', w: 1180, h: 1500, wait: '.yy-prod__docs', marks: [['.yy-prod__top', '製品名・概要・写真'], ['.yy-prod__docs', '公式カタログ・CAD・技術資料・窓口へのリンク'], ['.yy-prod__spec', '仕様']] },
];

const b = await launch();
const data = { generatedAt: new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10) };
try {
  const page = await b.page();
  await page.preload(`try { localStorage.setItem('consent:v1', JSON.stringify({ status: 'deny', timestamp: Date.now() })); } catch {}`);
  for (const s of SHOTS) {
    await page.goto(BASE + s.path, { width: s.w, height: s.h, scale: s.scale || 1, settle: 2500 });
    if (s.wait) for (let i = 0; i < 60 && !(await page.eval(`!!document.querySelector(${JSON.stringify(s.wait)})`)); i++) await page.sleep(250);
    // 画像が全部読み込まれるのを待つ
    for (let i = 0; i < 40 && !(await page.eval(`[...document.images].filter((im) => { const r = im.getBoundingClientRect(); return r.top < innerHeight * 2 && r.width > 0; }).every((im) => im.complete)`)); i++) await page.sleep(250);
    if (s.into) {
      // 広告枠が画面の下寄りに来るまで送る(上に比較表も写るように)
      await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(s.into)}); const sc = [document.getElementById('yy-main-scroll'), document.scrollingElement].find((e) => e && e.scrollHeight > e.clientHeight + 10); const r = el.getBoundingClientRect(); sc.scrollTop += r.bottom - innerHeight + 72; return true; })()`);
      await page.sleep(900);
    }
    const info = await page.eval(`(() => {
      const bad = [...document.querySelectorAll('nextjs-portal, [data-nextjs-toast]')].length;
      const banner = [...document.querySelectorAll('button')].some((x) => x.textContent.trim() === '拒否する' && x.getBoundingClientRect().width > 0);
      const text = document.body.innerText;
      return { bad, banner, test: /確認用|エミュレーター|localhost/.test(text), sample: /掲載例|見本|架空/.test(text) };
    })()`);
    if (info.bad || info.banner || info.test) throw new Error(`${s.key}: 写してはいけないものが写る ${JSON.stringify(info)}`);
    const marks = [];
    for (const [sel, label] of s.marks) {
      const r = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
      if (!r) throw new Error(`${s.key}: ${sel} が無い`);
      // 画面の中に見えている部分だけを枠にする
      const x0 = Math.max(r.x, 2), y0 = Math.max(r.y, 2), x1 = Math.min(r.x + r.w, s.w - 2), y1 = Math.min(r.y + r.h, s.h - 2);
      if (x1 - x0 < 20 || y1 - y0 < 20) throw new Error(`${s.key}: ${sel} が画面の中に無い`);
      const pct = (v, total) => Math.round((v / total) * 10000) / 100;
      marks.push({ n: marks.length + 1, label, x: pct(x0, s.w), y: pct(y0, s.h), w: pct(x1 - x0, s.w), h: pct(y1 - y0, s.h) });
    }
    const file = `${OUT}/kit-${s.key}.jpg`;
    await page.screenshot(file, { format: 'jpeg', quality: 90 });
    // /image/** は 1 年間 immutable。写真と番号枠が別の版にならないようにする。
    const version = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
    data[s.key] = { src: `/image/advertise/kit-${s.key}.jpg?v=${version}`, w: s.w * (s.scale || 1), h: s.h * (s.scale || 1), marks };
    console.log(`${file}  ${Math.round(fs.statSync(file).size / 1024)} KB  枠 ${marks.length}${s.key.startsWith('alc') ? `  掲載見本の表示: ${info.sample}` : ''}`);
  }
} finally {
  await b.close();
}
fs.writeFileSync('src/data/mediaKitShots.json', JSON.stringify(data, null, 1) + '\n');

// QR コード(誤り訂正 M。まわりの余白 4 マス)
const svg = await QRCode.toString(CONTACT_URL, { type: 'svg', errorCorrectionLevel: 'M', margin: 4, color: { dark: '#161a18', light: '#ffffff' } });
fs.writeFileSync(`${OUT}/qr-advertise-contact.svg`, svg);
console.log(`${OUT}/qr-advertise-contact.svg -> ${CONTACT_URL}`);
