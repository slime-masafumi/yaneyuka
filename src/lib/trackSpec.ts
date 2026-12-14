/**
 * 利用状況の集計(広告の表示・資料への遷移・検索・掲載相談)の仕様。
 * ブラウザ(src/lib/track.ts)・サーバー(/api/track)・集計(scripts/ad-report.mjs)・テストが同じ表を読む。
 *
 * 送るのは「出来事の名前」と「サイトが決めた ID」だけ。
 *   送らないもの: 氏名・メール・電話・物件名・顧客名・問い合わせの本文・住所・図面・
 *                 自由に入力された検索語・個人や案件が分かる URL
 * 値は ID の形(英小文字・数字・- _ . :)だけを受け付け、それ以外は捨てる。自由入力の文字は通らない。
 * 検索語は送らず、「メーカー名に当たった」「分類名に当たった」などの種類(term)だけを送る。
 *
 * 保存は日ごとの合計(回数)だけ。誰が押したかは残さない(端末やアカウントの印を付けない)。
 *
 * @/ の別名や Node 専用の API を使わない(テストが node で直接読む)。
 */

export const TRACK_EVENTS = [
  'screen_view',
  'site_search',
  'search_result_click',
  'search_no_result',
  'material_view',
  'material_filter',
  'maker_product_click',
  'maker_catalog_click',
  'maker_cad_click',
  'maker_sample_click',
  'maker_contact_click',
  'maker_office_click',
  'maker_compare',
  'maker_save',
  'project_material_add',
  'product_view',
  'related_material_click',
  'related_tool_click',
  'ad_impression',
  'ad_viewable',
  'ad_click',
  // クリックされた視認表示(視認表示の条件を満たし、かつ 1 回以上押された表示。1 つの表示につき 1 回)
  'ad_viewed_click',
  // 視認表示の条件を満たす前に押された表示(1 つの表示につき 1 回)
  'ad_early_click',
  'advertise_view',
  'advertise_example_view',
  'advertise_form_start',
  'advertise_form_success',
  'advertise_form_error',
  'correction_form_success',
] as const;
export type TrackEvent = (typeof TRACK_EVENTS)[number];

/** 出来事に付けられる ID。ここに無いキーは捨てる */
export const TRACK_KEYS = ['screen', 'category', 'sub', 'maker', 'product', 'ad', 'slot', 'campaign', 'creative', 'advertiser', 'resource', 'from', 'term', 'via'] as const;
export type TrackKey = (typeof TRACK_KEYS)[number];
export type TrackParams = Partial<Record<TrackKey, string>>;

/** 資料の種類 */
export const RESOURCES = ['products', 'catalog', 'cad', 'sample', 'contact', 'office', 'detail', 'site'] as const;
/** 検索語の種類(語そのものは送らない) */
export const TERM_KINDS = ['maker', 'category', 'tool', 'article', 'resource', 'mixed', 'other', 'none'] as const;
/**
 * 製品紹介ページへ来た経路。広告の成果と、広告と関係のない閲覧を分けるために持つ。
 *   ad = 当サイトの広告を押してそのまま来た / post-ad = 広告に触れたあとの別の閲覧・期限後の操作(広告の成果に入れない)/ search = 検索エンジンから / site-search = サイト内検索から /
 *   internal = サイト内のほかのページから / direct = 参照元なし / other = ほかのサイトから
 */
export const VIA_KINDS = ['ad', 'post-ad', 'search', 'site-search', 'internal', 'direct', 'other'] as const;
export type Via = (typeof VIA_KINDS)[number];
/** 遷移元の画面の種類 */
export const FROM_KINDS = ['home', 'materials', 'material', 'calc', 'lookup', 'product', 'advertise', 'search', 'news', 'other'] as const;

const ID = /^[a-z0-9][a-z0-9._:-]{0,63}$/;
/** 画面 ID はサイト内のパスの形(/calc/condensation/)も受ける */
const SCREEN = /^[a-z0-9/][a-z0-9/._:-]{0,79}$/;

const ENUMS: Partial<Record<TrackKey, readonly string[]>> = { resource: RESOURCES, term: TERM_KINDS, from: FROM_KINDS, via: VIA_KINDS };

/** ID の形をしていない値・知らないキーを捨てる */
export function cleanParams(input: unknown): TrackParams {
  const out: TrackParams = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of TRACK_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v !== 'string') continue;
    const allowed = ENUMS[key];
    if (allowed ? allowed.includes(v) : (key === 'screen' ? SCREEN : ID).test(v)) out[key] = v;
  }
  return out;
}

export const isTrackEvent = (v: unknown): v is TrackEvent => typeof v === 'string' && (TRACK_EVENTS as readonly string[]).includes(v);

/**
 * 同じ機能を 1 つの画面 ID にそろえる。
 * トップから開いた設計ツール(/?m=design-tools&c=detail-design&s=condensation)と
 * 検索から来た単体ページ(/calc/condensation/)は同じ「結露検討」。どちらも tool:condensation にする。
 */
export function screenIdOf(pathname: string, search = ''): string {
  const path = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const q = new URLSearchParams(search);
  if (path === '/') {
    const m = q.get('m');
    const s = q.get('s');
    if (m === 'design-tools' && s && ID.test(s)) return `tool:${s}`;
    if (m && ID.test(m)) return `screen:${m}`;
    return 'home';
  }
  const calc = /^\/calc\/([a-z0-9-]+)$/.exec(path);
  if (calc) return `tool:${calc[1]}`;
  if (path === '/calc') return 'tool-index';
  const product = /^\/products\/([a-z0-9-]+)$/.exec(path);
  if (product) return `product:${product[1]}`;
  const post = /^\/lookup\/post\/([a-z0-9-]+)$/.exec(path);
  if (post) return `post:${post[1]}`;
  return SCREEN.test(path) ? path : 'other';
}

/** 広告や掲載の集計に入れないページ(各アプリの法的文書・サポート・ログインなど) */
export function isUntrackedPath(pathname: string): boolean {
  return /-(privacy-policy|terms|support)(-en)?\/?$/.test(pathname) || /^\/(support|terms|login|register|share|sheet|olmt|app-config)(\/|$)/.test(pathname);
}

/** 1 日ぶんの合計に入れるキー。出来事 + ID を決まった順に並べる */
export function counterKey(event: TrackEvent, p: TrackParams): string {
  const order: TrackKey[] = ['ad', 'slot', 'creative', 'campaign', 'advertiser', 'product', 'maker', 'resource', 'category', 'sub', 'screen', 'from', 'term', 'via'];
  const parts = order.filter((k) => p[k]).map((k) => `${k}=${p[k]}`);
  return [event, ...parts].join('|');
}

/** 集計のキーを { event, params } に戻す(レポート用) */
export function parseCounterKey(key: string): { event: string; params: TrackParams } {
  const [event, ...rest] = key.split('|');
  const params: TrackParams = {};
  for (const part of rest) {
    const i = part.indexOf('=');
    if (i > 0) (params as Record<string, string>)[part.slice(0, i)] = part.slice(i + 1);
  }
  return { event, params };
}
