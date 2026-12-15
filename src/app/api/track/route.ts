import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb, getFieldValue } from '@/lib/firebaseAdmin';
import { BOT, tally } from '@/lib/trackTally';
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
 *   ev: { 出来事: 回数 }                … 全部の出来事の合計(合計はここから読む)
 *   by: { '出来事|ad=…|slot=…': 回数 }  … 内訳(広告・製品・メーカー・資料の種類・分類・画面ごと)。ev の内訳なので、ev と足し合わせない
 * 誰が押したかは残さない(端末やアカウントの印を付けない)。
 * Admin SDK で書く。firestore.rules では管理者だけが読める(他社の成果を公開ページから読めない)。
 *
 * 書き込みの量: ブラウザは出来事をためて 5 秒ごとに 1 回送る。ここは 1 回の送信を 1 回の書き込みにまとめる。
 * 広告が 1 回表示されるたびに 1 回書くことはしない。
 *
 * 数えないもの: 検索エンジンなどの機械的なアクセス(User-Agent)、仕様に無い出来事、
 * 登録の無い広告 ID・製品 ID(でたらめな ID を送られて記録が膨らまないように)。
 */

/** 登録のある広告・製品の ID(でたらめな ID を送られて記録が膨らまないように) */
const IDS = { ads: new Set(ADS.map((a) => a.id)), products: new Set(PRODUCTS.map((p) => p.id)) };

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

  // 数えて、保存する形(ev = 合計 / by = 内訳)にまとめる(src/lib/trackTally.ts。テストと同じ処理)
  const { ev, by, counted } = tally(events, IDS);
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
