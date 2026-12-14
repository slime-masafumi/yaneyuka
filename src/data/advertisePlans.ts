/**
 * 掲載メニュー(/advertise/ と媒体資料が読む)。
 *
 * 料金は未決定。price が null のあいだは画面に「個別にお見積り」と出る。
 * 決まったら price に表示する文字列(例 '月額 00,000 円(税別)')を入れるだけでよい。
 * ⚠️ 社内で検討中の金額をここに書かない(このリポジトリは公開されている)。
 */
export type Plan = {
  id: string;
  name: string;
  paid: boolean;
  summary: string;
  items: string[];
  /** null = 個別にお見積り */
  price: string | null;
  /** いま提供できるか。false は「準備中」と出す */
  available: boolean;
};

export const PLANS: Plan[] = [
  {
    id: 'basic',
    name: '通常掲載',
    paid: false,
    summary: '建材メーカー一覧への掲載。費用はかかりません。',
    items: ['メーカー名', '公式サイト・商品ページへのリンク', 'カタログ・CAD・問い合わせ窓口へのリンク', '掲載情報の訂正・追加の受付(随時)'],
    price: '無料',
    available: true,
  },
  {
    id: 'product',
    name: '製品紹介プラン',
    paid: true,
    summary: '1 製品を 1 ページで紹介し、関係する建材ページから案内します。',
    items: ['製品紹介ページ(写真・用途・仕様)', '公式カタログ・CAD・技術資料へのリンク', 'メーカーの問い合わせ窓口への導線', '建材ページの協賛枠からの案内', '月ごとの掲載結果のご報告'],
    price: null,
    available: true,
  },
  {
    id: 'category',
    name: 'カテゴリ協賛プラン',
    paid: true,
    summary: '建材の分類・小分類のページに、関連製品として継続して表示します。',
    items: ['対象の分類・小分類ページの協賛枠', '関連する設計ツール・解説記事の「この後に確認する資料」', '製品紹介ページ', '月ごとの掲載結果のご報告'],
    price: null,
    available: true,
  },
  {
    id: 'tieup',
    name: '特集・タイアッププラン',
    paid: true,
    summary: '製品の技術解説や施工事例を、編集記事と区別した「PR」表示付きで掲載します。',
    items: ['製品特集・技術解説', '施工事例の紹介', 'メーカー提供資料の紹介'],
    price: null,
    available: false,
  },
];

/** 掲載までの流れ */
export const FLOW: { title: string; text: string }[] = [
  { title: 'お問い合わせ', text: 'このページのフォーム、またはメールでご連絡ください。' },
  { title: '掲載内容の確認', text: '掲載したい製品・分類・時期を伺い、掲載できる内容かを確認します。' },
  { title: '掲載プランとお見積り', text: '掲載場所・期間・制作の範囲を決め、お見積りをお送りします。' },
  { title: '素材・製品情報のご提供', text: '製品写真、仕様、公式資料の URL などをご提供いただきます。' },
  { title: '掲載イメージのご確認', text: '公開前に PC とスマートフォンの表示をご確認いただきます。' },
  { title: '掲載開始', text: '取り決めた開始日に公開し、終了日に自動で掲載を終えます。' },
  { title: '掲載結果のご報告', text: '表示回数や資料ごとの遷移数を、月ごとにご報告します。' },
];
