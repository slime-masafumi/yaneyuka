/**
 * 社名が変わった・事業が別の会社へ移ったメーカー。公式の資料で確かめたものだけ(2026-12-15)。
 *
 * ⚠️ makers.json の name は書き換えない。name から ID(makerIdOf)を作っていて、資料箱の保存・問い合わせの記録・
 *    利用集計・ページ内の位置(#m-…)がその値を使っている。単純に置き換えると、利用者が保存したものと集計が切れる。
 *    ここに「掲載している名前 → 現在の名前」を書くと、
 *      - 画面には現在の名前を出し、旧名を小さく添える(src/components/MakerRows.tsx)
 *      - 社数は現在の名前で数える(旧名の行と新名の行があっても 1 社。src/lib/makerStats.ts)
 *      - 検索は旧名でも新名でも当たる(src/lib/siteIndex.ts)
 *
 * kind: rename = 商号変更 / merged = 合併・事業の承継 / site-name = 公式サイトの表記(法人の承継は公式資料で確かめられていない)
 */
export type MakerRename = { current: string; kind: 'rename' | 'merged' | 'site-name'; since: string; evidence: string; note: string };

export const MAKER_RENAMES: Readonly<Record<string, MakerRename>> = {
  淀川製鋼所: { current: 'ヨドコウ', kind: 'rename', since: '2025', evidence: 'https://www.yodoko.co.jp/company/history.html', note: '沿革に、2025 年に商号を株式会社ヨドコウへ変更とある' },
  大建工業: { current: 'DAIKEN', kind: 'rename', since: '2025', evidence: 'https://www.daiken.jp/about/chronicle.html', note: '沿革に、2025 年に社名を DAIKEN株式会社へ変更とある。株式会社ダイケン(別の会社)とは別' },
  東芝エネルギーシステムズ: { current: '東芝', kind: 'merged', since: '2026-04', evidence: 'https://www.global.toshiba/jp/company/energy.html', note: '2026 年 4 月 1 日付で株式会社東芝と統合' },
  旭トステム外装: { current: 'LIXIL', kind: 'merged', since: '2026-04', evidence: 'https://at.lixil.co.jp/', note: '金属・樹脂サイディング事業を株式会社LIXIL へ譲渡(2025-10-01 発表・2026-04-01 完了予定)。窯業サイディングは撤退。LIXIL の外壁商品サイトに「旧旭トステム外装株式会社の商品」とある' },
  帝人フロンティア: { current: 'TAフロンティア', kind: 'merged', since: '2026-10', evidence: 'https://www.tafrontier-grp.com/', note: '2026 年 10 月 1 日に旭化成アドバンスと経営統合し、TAフロンティア株式会社が発足(公式サイトのニュース)' },
  大和スレート: { current: 'ヤマトC&C', kind: 'rename', since: '2025-07', evidence: 'https://yamatocc.co.jp/company/history/', note: '2025 年 7 月 1 日に大和スレート株式会社からヤマトC&C株式会社へ社名変更(公式のお知らせ・沿革)。波形スレートは継続' },
  ダントー: { current: '淡陶社(Danto Tile)', kind: 'site-name', since: '', evidence: 'https://danto.jp/', note: 'www.danto.co.jp は持株会社(ダントーホールディングス)のサイト。タイルの製品サイトは danto.jp で、運営は株式会社淡陶社。承継の時期は公式資料で確かめられていない' },
  オーウェンスコーニングジャパン: { current: 'オーウェンスコーニング・アジアパシフィック', kind: 'site-name', since: '2026-01', evidence: 'https://owenscorning.jp/company/', note: '公式サイトの会社案内・問い合わせ先の表記。事業体制の変更の案内はあるが、法人の承継は書かれていない' },
};
