import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb, getFieldValue } from '@/lib/firebaseAdmin';
import { cleanParams, counterKey, isTrackEvent, type TrackEvent, type TrackParams } from '@/lib/trackSpec';
import { ADS } from '@/data/ads';
import { PRODUCTS } from '@/data/products';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 利用状況の集計(広告の表示・資料リンク・検索・掲載相談)。仕様は src/lib/trackSpec.ts。
 *
 *   POST /api/track  { events: [{ e: 'ad_click', p: { ad: '…', slot: 'sidebar' } }, …] }
 *
 * 保存先は Firestore の site_events_daily/{YYYY-MM-DD}(日本時間)。日ごとの合計だけ。
 *   ev: { 出来事: 回数 }                … 出来事ごとの合計
 *   by: { '出来事|ad=…|slot=…': 回数 }  … 広告・製品・メーカー・資料の種類ごとの合計
 * 誰が押したかは残さない(端末やアカウントの印を付けない)。
 * Admin SDK で書く。firestore.rules では管理者だけが読める(他社の成果を公開ページから読めない)。
 *
 * 書き込みの量: ブラウザは出来事をためて 5 秒ごとに 1 回送る。ここは 1 回の送信を 1 回の書き込みにまとめる。
 * 広告が 1 回表示されるたびに 1 回書くことはしない。
 *
 * 数えないもの: 検索エンジンなどの機械的なアクセス(User-Agent)、仕様に無い出来事、
 * 登録の無い広告 ID・製品 ID(でたらめな ID を送られて記録が膨らまないように)。
 */

const BOT = /bot|crawl|spider|slurp|bingpreview|headless|lighthouse|facebookexternalhit|embedly|preview|monitor|curl|wget|python|axios|node-fetch/i;
const MAX_EVENTS = 30;
const MAKER_ID = /^m-[a-z0-9]{7}$/;
const AD_IDS = new Set(ADS.map((a) => a.id));
const PRODUCT_IDS = new Set(PRODUCTS.map((p) => p.id));

/** 細かい内訳を残す出来事。それ以外は出来事ごとの合計だけ */
const DETAILED = new Set<TrackEvent>([
  'ad_impression', 'ad_viewable', 'ad_click', 'ad_viewed_click', 'ad_early_click', 'product_view',
  'maker_product_click', 'maker_catalog_click', 'maker_cad_click', 'maker_sample_click', 'maker_contact_click', 'maker_office_click',
  'maker_save', 'maker_compare', 'material_view', 'material_filter', 'screen_view', 'site_search', 'search_no_result', 'search_result_click',
]);

/** 内訳のキーに使う ID を、知っているものだけに絞る */
function trusted(event: TrackEvent, p: TrackParams): TrackParams | null {
  const out: TrackParams = {};
  if (p.ad) {
    if (!AD_IDS.has(p.ad)) return null; // 契約中の広告以外(掲載見本・でたらめな ID)は数えない
    out.ad = p.ad;
    if (p.slot) out.slot = p.slot;
    if (p.creative) out.creative = p.creative;
    if (p.campaign) out.campaign = p.campaign;
  }
  if (p.product) {
    if (!PRODUCT_IDS.has(p.product)) return null;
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
  // 画面 ID は、広告・製品・メーカーに結び付かない出来事(画面の表示・検索)のときだけ内訳に入れる
  if (p.screen && (event === 'screen_view' || event === 'material_view')) out.screen = p.screen;
  if (p.from) out.from = p.from;
  // 製品ページへ来た経路(広告 / 検索 / サイト内検索 / ほか)。広告経由と名乗れるのは、登録のある広告 ID が付いているときだけ
  if (p.via) out.via = p.via === 'ad' && !out.ad ? 'other' : p.via;
  return out;
}

function jstDay(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  const ua = req.headers.get('user-agent') ?? '';
  if (!ua || BOT.test(ua)) return NextResponse.json({ ok: true, counted: 0 });

  let events: unknown;
  try {
    events = ((await req.json()) as { events?: unknown }).events;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!Array.isArray(events)) return NextResponse.json({ ok: false }, { status: 400 });

  const ev: Record<string, number> = {};
  const by: Record<string, number> = {};
  let counted = 0;
  for (const raw of events.slice(0, MAX_EVENTS)) {
    const e = (raw as { e?: unknown })?.e;
    if (!isTrackEvent(e)) continue;
    const p = trusted(e, cleanParams((raw as { p?: unknown }).p));
    if (!p) continue;
    ev[e] = (ev[e] || 0) + 1;
    if (DETAILED.has(e) && Object.keys(p).length) {
      const key = counterKey(e, p);
      if (key.length <= 200) by[key] = (by[key] || 0) + 1;
    }
    counted++;
  }
  if (!counted) return NextResponse.json({ ok: true, counted: 0 });

  const db = getAdminDb();
  const FieldValue = getFieldValue();
  if (!db || !FieldValue) return NextResponse.json({ ok: false }, { status: 503 });
  const inc = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, n]) => [k, FieldValue.increment(n)]));
  try {
    await db.doc(`site_events_daily/${jstDay()}`).set({ day: jstDay(), ev: inc(ev), by: inc(by) }, { merge: true });
    return NextResponse.json({ ok: true, counted });
  } catch {
    console.error('[api/track] write failed');
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
