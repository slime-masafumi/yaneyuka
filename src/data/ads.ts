/**
 * 自社の広告(協賛)の本番データ。型と判定は src/lib/ads.ts。
 *
 * ⚠️ ここに書くのは、契約が成立し、掲載内容をメーカーが承認した広告だけ。
 *    下書きや検討中のものは status を draft / preview にする(公開されない)。
 *    掲載見本(架空)は src/data/adSamples.ts に置く。ここには混ぜない。
 *
 * 足し方:
 *   1. 下の LIVE_ADS に 1 件足す(id・advertiserId・campaignId・creativeId は英小文字とハイフン)
 *   2. categories / subcategories / tools / posts で出す場所を絞る(全部空だと出ない)
 *   3. startAt / endAt に掲載期間(例 '2027-01-15T00:00:00+09:00')。期間外は自動で出なくなる
 *   4. node scripts/test-ads.ts で検査
 *
 * 2026-12-14 時点: 契約中の広告は無い。
 */
import type { Ad } from '@/lib/ads';
import { EMULATOR_ONLY, FIXTURE_ADS } from './adFixtures';

/** 契約中の広告 */
const LIVE_ADS: Ad[] = [];

// エミュレーターでの確認(npm run dev:emu)のときだけ、確認用の広告を足す。本番のビルドには入らない
export const ADS: Ad[] = EMULATOR_ONLY ? [...LIVE_ADS, ...FIXTURE_ADS] : LIVE_ADS;
