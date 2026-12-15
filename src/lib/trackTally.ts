/**
 * /api/track が受け取った出来事を、保存する形(日ごとの合計)にまとめる。
 * API(src/app/api/track/route.ts)とテストが、同じこの処理を使う
 * (テスト用のデータを手で書くと、実際には作られない形になる。2026-12-15 の利用実績レポートの不具合はそれで見逃した)。
 *
 * 保存する形:
 *   ev: { 出来事: 回数 }                … **全部の出来事**の合計
 *   by: { '出来事|ad=…|slot=…': 回数 }  … 内訳。DETAILED の出来事で、付ける値があるときだけ
 * 合計を読むときは ev、内訳を読むときは by(by は ev の内訳。足し合わせない)。
 *
 * @/ の別名や Node 専用の API を使わない(テストが node で直接読む)。
 */
import { cleanParams, counterKey, isTrackEvent, type TrackEvent, type TrackParams } from './trackSpec';

/** 機械的なアクセス(User-Agent)。数えない */
export const BOT = /bot|crawl|spider|slurp|bingpreview|headless|lighthouse|facebookexternalhit|embedly|preview|monitor|curl|wget|python|axios|node-fetch/i;
export const MAX_EVENTS = 30;
const MAKER_ID = /^m-[a-z0-9]{7}$/;

/** 細かい内訳を残す出来事。それ以外(広告案内の 5 つなど)は出来事ごとの合計(ev)だけ */
export const DETAILED = new Set<TrackEvent>([
  'ad_impression', 'ad_viewable', 'ad_click', 'ad_viewed_click', 'ad_early_click', 'product_view',
  'maker_product_click', 'maker_catalog_click', 'maker_cad_click', 'maker_sample_click', 'maker_contact_click', 'maker_office_click',
  'maker_save', 'maker_compare', 'material_view', 'material_filter', 'screen_view', 'site_search', 'search_no_result', 'search_result_click',
]);

export type KnownIds = { ads: ReadonlySet<string>; products: ReadonlySet<string> };

/** 内訳のキーに使う ID を、知っているものだけに絞る。null = その出来事は数えない */
export function trusted(event: TrackEvent, p: TrackParams, ids: KnownIds): TrackParams | null {
  const out: TrackParams = {};
  if (p.ad) {
    if (!ids.ads.has(p.ad)) return null; // 契約中の広告以外(掲載見本・でたらめな ID)は数えない
    out.ad = p.ad;
    if (p.slot) out.slot = p.slot;
    if (p.creative) out.creative = p.creative;
    if (p.campaign) out.campaign = p.campaign;
  }
  if (p.product) {
    if (!ids.products.has(p.product)) return null;
    out.product = p.product;
  }
  if (p.maker) {
    if (!MAKER_ID.test(p.maker)) return null;
    out.maker = p.maker;
  }
  if (p.resource) out.resource = p.resource;
  if (p.category) out.category = p.category;
  if (p.sub) out.sub = p.sub;
  if (p.term) out.term = p.term;
  // 画面 ID は、広告・製品・メーカーに結び付かない出来事(画面の表示・分類の表示)のときだけ内訳に入れる
  if (p.screen && (event === 'screen_view' || event === 'material_view')) out.screen = p.screen;
  if (p.from) out.from = p.from;
  // 製品ページへ来た経路(広告 / 検索 / サイト内検索 / ほか)。広告経由と名乗れるのは、登録のある広告 ID が付いているときだけ
  if (p.via) out.via = p.via === 'ad' && !out.ad ? 'other' : p.via;
  return out;
}

/** 受け取った出来事の配列を、ev と by の増分にまとめる(1 回の送信で最大 30 件) */
export function tally(events: unknown[], ids: KnownIds): { ev: Record<string, number>; by: Record<string, number>; counted: number } {
  const ev: Record<string, number> = {};
  const by: Record<string, number> = {};
  let counted = 0;
  for (const raw of events.slice(0, MAX_EVENTS)) {
    const e = (raw as { e?: unknown })?.e;
    if (!isTrackEvent(e)) continue;
    const p = trusted(e, cleanParams((raw as { p?: unknown }).p), ids);
    if (!p) continue;
    ev[e] = (ev[e] || 0) + 1;
    if (DETAILED.has(e) && Object.keys(p).length) {
      const key = counterKey(e, p);
      if (key.length <= 200) by[key] = (by[key] || 0) + 1;
    }
    counted++;
  }
  return { ev, by, counted };
}
