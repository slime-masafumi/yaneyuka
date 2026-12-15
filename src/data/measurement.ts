/**
 * 利用集計(広告の表示・資料への遷移など)を本番で数え始めた日。日本時間の YYYY-MM-DD。
 *
 * ⚠️ 本番に反映して、/api/track が本番の Firestore(site_events_daily)に書き始めた日を入れる。
 *    空のあいだ、広告主向けレポート(scripts/ad-report.mjs)は数字を 0 ではなく「未計測」と出す。
 *    開始日より前の日は、集計に入れず「未計測」と書く(記録が無いことと、0 回だったことを混ぜない)。
 *
 * 2026-12-15 時点: 本番には未反映。数え始めていないので空。
 */
export const MEASUREMENT_START = '';

/**
 * 出来事ごとの計測開始日(全体の開始日より後に数え始めたものだけを書く。日本時間の YYYY-MM-DD)。
 * 例: あとから足した出来事を { maker_office_click: '2027-02-01' } のように書くと、
 *     利用実績レポートはその日より前のその数字を集計に入れず、注記を出す。
 * 2026-12-15 時点: 全部の出来事を同じ日から数え始める予定なので空。
 */
export const MEASUREMENT_EVENT_START: Readonly<Record<string, string>> = {};
