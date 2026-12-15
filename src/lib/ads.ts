/**
 * 自社の広告(建材メーカー・設備メーカーの協賛)の型と、どの枠に何を出すかの判定。
 * 広告のデータは src/data/ads.ts(本番)と src/data/adSamples.ts(掲載見本・架空)に分けてある。
 *
 * - 公開するのは status が active で、掲載期間の中にあるものだけ。下書き・承認前・停止中・期間外は出ない
 * - 並びは priority(大きい順)→ id。開くたびに入れ替えない(同じページで広告が無意味に変わらないように)
 * - 外部の広告ネットワーク(A8・アクセストレード)とは別物。あちらは MainLayout の右列
 *
 * @/ の別名や Node 専用の API を使わない(scripts/test-ads.ts が node で直接読む)。
 */

export type AdStatus = 'draft' | 'preview' | 'scheduled' | 'active' | 'paused' | 'expired';

/** 広告枠。A〜F は /advertise/ の「掲載できる場所」と同じ並び */
export const AD_SLOTS = {
  sidebar: { label: '建材ページの協賛枠', note: '建材の分類・小分類ページ。画面の幅が 1366px 以上ではメーカー比較表の横、1365px 以下(狭いノート PC・タブレット・スマートフォン)では表の下' },
  related: { label: '小分類ページの関連製品', note: 'メーカー比較表の下。その小分類に関係する製品' },
  product: { label: '製品紹介ページ', note: '1 製品 1 ページ。仕様・公式資料・問い合わせ先' },
  tool: { label: '設計ツールの関連資料', note: '計算結果とは別の欄「この後に確認する資料」の中' },
  article: { label: '解説記事の関連製品', note: '建築の調べものの記事・早見表の末尾' },
  'new-products': { label: '新製品紹介', note: '新製品の一覧の中' },
} as const;
export type AdSlotId = keyof typeof AD_SLOTS;

export type AdLinkKind = 'detail' | 'products' | 'catalog' | 'cad' | 'sample' | 'contact' | 'site';

export type Ad = {
  /** 広告 ID(集計のキー。英小文字・数字・ハイフン) */
  id: string;
  advertiserId: string;
  campaignId: string;
  /** 製品紹介ページ(src/data/products.ts)の ID。無ければ空 */
  productId: string;
  /** 広告原稿 ID(画像や文言を差し替えたら変える) */
  creativeId: string;
  slots: AdSlotId[];
  /** 提供企業名(広告の表示に必ず出す) */
  company: string;
  productName: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  imageWidth: number;
  imageHeight: number;
  /** 遷移先。サイト内(/products/…)か外部(https://…) */
  href: string;
  linkKind: AdLinkKind;
  /** 出す場所の条件。空の配列 = その条件では絞らない */
  categories: string[];
  subcategories: string[];
  tools: string[];
  posts: string[];
  /** 掲載期間(ISO 8601。日本時間なら +09:00 を付ける) */
  startAt: string;
  endAt: string;
  status: AdStatus;
  priority: number;
  devices: AdDevice[];
  /** 掲載内容(リンク先・表記)を最後に確かめた日 */
  verifiedAt: string;
  /** true = 掲載見本(架空)。本番の枠には出さず、集計もしない */
  sample?: boolean;
};

export type AdContext = {
  slot: AdSlotId;
  category?: string;
  subcategory?: string;
  tool?: string;
  post?: string;
  /** 端末の区分。渡さないと端末で絞らない(SponsorSlot は必ず渡す) */
  device?: AdDevice;
};

/**
 * 端末の区分(広告の devices: 'pc' / 'sp')。画面の幅で決める。
 *   sp = 767px 以下(スマートフォン)/ pc = 768px 以上(タブレット・ノート PC・デスクトップ)
 * 比較表のスマホ表示(1 社ずつの縦組み)と同じ境目。
 * ⚠️ 協賛枠の置き場所の切り替え(AD_SIDE_MIN_WIDTH)とは別のもの。1280px のノート PC は「pc」で、枠は表の下に出る。
 */
export const AD_SP_MAX_WIDTH = 767;
export type AdDevice = 'pc' | 'sp';
export const deviceOf = (viewportWidth: number): AdDevice => (viewportWidth <= AD_SP_MAX_WIDTH ? 'sp' : 'pc');
/** 協賛枠(sidebar)がメーカー比較表の横に出る、画面の幅の下限。これ未満は表の下(globals.css・ads.css の 1365px と同じ値) */
export const AD_SIDE_MIN_WIDTH = 1366;
/** 協賛枠の置き場所の説明(広告案内・媒体資料・媒体概要が同じ文を使う) */
export const AD_SIDE_PLACEMENT = `画面の幅が ${AD_SIDE_MIN_WIDTH}px 以上ではメーカー比較表の横、${AD_SIDE_MIN_WIDTH - 1}px 以下(狭いノート PC・タブレット・スマートフォン)では表の下`;

/**
 * 次に公開の状態が変わる時刻(いまより後で、いちばん近い開始・終了)。無ければ null。
 * ページを開いたまま掲載期間をまたいだときに、その時刻で広告を出し直す・下げるために使う。
 */
export function nextBoundary(ads: Ad[], now: Date): number | null {
  const t = now.getTime();
  let next: number | null = null;
  for (const ad of ads) {
    if (ad.status !== 'active' || ad.sample) continue;
    for (const at of [Date.parse(ad.startAt), Date.parse(ad.endAt)]) if (Number.isFinite(at) && at > t && (next === null || at < next)) next = at;
  }
  return next;
}

/** いま公開してよいか(状態と期間) */
export function isLive(ad: Ad, now: Date): boolean {
  if (ad.status !== 'active' || ad.sample) return false;
  const start = Date.parse(ad.startAt);
  const end = Date.parse(ad.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  const t = now.getTime();
  return t >= start && t < end;
}

/** 掲載期間から見た実際の状態(管理・レポート用)。active でも期間前は scheduled、期間後は expired */
export function effectiveStatus(ad: Ad, now: Date): AdStatus {
  if (ad.status !== 'active' && ad.status !== 'scheduled') return ad.status;
  const t = now.getTime();
  if (t < Date.parse(ad.startAt)) return 'scheduled';
  if (t >= Date.parse(ad.endAt)) return 'expired';
  return ad.status === 'active' ? 'active' : 'scheduled';
}

/**
 * その枠・その文脈に合うか(期間は見ない)。
 *   設計ツールの中(ctx.tool)… 広告の tools にそのツールがある
 *   記事の中(ctx.post)………… 広告の posts にその記事がある
 *   建材ページ ……………… 広告の categories / subcategories に合う(両方あるときは両方)
 * 1 本の広告に、建材ページ用の条件とツール用の条件を両方持たせられる(場面ごとに、その場面の条件だけを見る)。
 */
export function matches(ad: Ad, ctx: AdContext): boolean {
  if (!ad.slots.includes(ctx.slot)) return false;
  if (ctx.device && !ad.devices.includes(ctx.device)) return false;
  if (ctx.tool !== undefined) return ad.tools.includes(ctx.tool);
  if (ctx.post !== undefined) return ad.posts.includes(ctx.post);
  // 条件の無い広告はどこにも出さない(設定漏れで全ページに出るのを防ぐ)
  if (!ad.categories.length && !ad.subcategories.length) return false;
  if (ad.categories.length && !(ctx.category !== undefined && ad.categories.includes(ctx.category))) return false;
  if (ad.subcategories.length && !(ctx.subcategory !== undefined && ad.subcategories.includes(ctx.subcategory))) return false;
  return true;
}

/**
 * 広告 1 本ぶんの表示の単位(原稿)。広告 ID・枠・原稿 ID・画像が同じあいだは同じもの。
 * 画像の読み込み状態(読めた / 失敗した)・表示回数・視認の計時は、この単位ごとに持つ。
 * 2026-12-15 まで: 読み込み状態を枠の部品が持ち続けていて、PC 用の広告の画像が失敗したあと、
 * 画面の幅を変えてスマートフォン用の広告に替わっても「失敗」のままで、何も出なかった(読み込み直すまで)。
 */
export const adRenderKey = (ad: Pick<Ad, 'id' | 'creativeId' | 'image'>, slot: AdSlotId): string => `${ad.id}|${slot}|${ad.creativeId}|${ad.image}`;

/**
 * 画像の読み込みに失敗した原稿を除いて、出す広告を決める(候補の順のまま、最初に残ったもの)。
 * 全部失敗していれば null(枠には掲載の案内を出す。空白を残さない)。
 */
export function firstLoadable(candidates: Ad[], slot: AdSlotId, failed: ReadonlySet<string>): Ad | null {
  return candidates.find((ad) => !failed.has(adRenderKey(ad, slot))) ?? null;
}

/** その枠に出す広告(公開中のものだけ)。並びは決まった順 */
export function pickAds(ads: Ad[], ctx: AdContext, now: Date, limit = 1): Ad[] {
  return ads
    .filter((ad) => isLive(ad, now) && matches(ad, ctx))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** データの誤りを探す(ビルド前の検査・テスト用)。問題なければ空 */
export function lintAds(ads: Ad[]): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const ad of ads) {
    const at = `ad ${ad.id}`;
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(ad.id)) out.push(`${at}: id の形が違う`);
    if (ids.has(ad.id)) out.push(`${at}: id が重複`);
    ids.add(ad.id);
    for (const k of ['advertiserId', 'campaignId', 'creativeId'] as const) if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(ad[k])) out.push(`${at}: ${k} の形が違う`);
    if (!ad.company.trim()) out.push(`${at}: 提供企業名が無い`);
    if (!ad.imageAlt.trim()) out.push(`${at}: 画像の代替テキストが無い`);
    if (!(ad.imageWidth > 0 && ad.imageHeight > 0)) out.push(`${at}: 画像の寸法が無い(読み込みで位置がずれる)`);
    if (!(Date.parse(ad.startAt) < Date.parse(ad.endAt))) out.push(`${at}: 掲載期間が逆、または日付が読めない`);
    if (!/^(\/|https:\/\/)/.test(ad.href)) out.push(`${at}: 遷移先はサイト内のパスか https の URL`);
    if (!ad.slots.length) out.push(`${at}: 枠が無い`);
    if (!ad.devices.length) out.push(`${at}: 端末が無い`);
    if (!ad.categories.length && !ad.subcategories.length && !ad.tools.length && !ad.posts.length) out.push(`${at}: 出す場所の条件が無い`);
    if (ad.status === 'active' && !/^\d{4}-\d{2}-\d{2}$/.test(ad.verifiedAt)) out.push(`${at}: 公開中なのに確認日が無い`);
  }
  return out;
}
