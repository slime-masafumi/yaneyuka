/**
 * 月次レポートの見本に使う数値。⚠️ すべて架空(実際の掲載・アクセス・成果ではない)。
 * /advertise/report-sample/ と媒体資料(7 枚目)が同じ値を使う。出す場所には必ず「見本 — 数値はすべて架空」を付ける。
 * 数え方の定義どおりに作ってある(クリックされた視認表示 ≦ 視認表示 ≦ 表示、広告からの閲覧 ≦ 延べクリック)。
 */
export const REPORT_SAMPLE = {
  advertiser: '見本建材株式会社(架空の企業です)',
  period: '20XX 年 ○ 月 1 日 〜 末日(日本時間)',
  content: '建材ページの協賛枠(外壁材 / ALC)1 枠 + 製品紹介ページ 1 製品',
  ad: { place: '建材ページの協賛枠(ALC)', impression: 1240, viewable: 820, viewedClick: 23, rate: '2.8%', click: 31, early: 4 },
  /** 経路ごとの行。n = [閲覧, カタログ, CAD, サンプル窓口, 技術相談窓口] */
  routes: [
    { label: 'この広告から', kind: '広告の成果', main: true, n: [25, 6, 3, 1, 1] },
    { label: '広告に触れたあとの再訪・30 分を過ぎた操作', kind: '参考', main: false, n: [7, 2, 1, 0, 0] },
    { label: '検索エンジンから', kind: '参考', main: false, n: [41, 5, 2, 0, 1] },
    { label: 'サイト内検索から', kind: '参考', main: false, n: [12, 3, 1, 0, 0] },
    { label: 'そのほか', kind: '参考', main: false, n: [18, 2, 0, 0, 0] },
  ],
} as const;
