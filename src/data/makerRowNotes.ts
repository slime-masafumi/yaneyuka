/**
 * 比較表の行に添える、材質・種類の補足(メーカー名の下に小さく出す)。2026-12-15
 *
 * 小分類や材質の見出しだけでは誤解されるものに付ける(例: 折板の一覧にある樹脂製の折板、瓦の一覧にある粘土でない瓦)。
 * 公式の製品ページ・仕様書・カタログで確かめた内容だけを書く。確かめられていない材質は書かない。
 * 「取扱いの確認(その小分類の本体を扱う)」と「材質・工法の確認」は別のもの。後者の根拠は evidence に残す。
 *
 * category は makers.json のキー(屋根・外壁 …)、page は小分類(makers.json の pages の値)、group は材質の見出し(無ければ '')。
 */
export type MakerRowNote = { category: string; page: string; group: string; name: string; note: string; evidence: string };

export const MAKER_ROW_NOTES: MakerRowNote[] = [
  { category: "外壁", page: "metal-panel", group: "アルミ", name: "YKK AP", note: "アルカベール: アルミ外装材", evidence: "https://www.ykkap.co.jp/business/products/exterior/alukaveil" },
  { category: "外壁", page: "metal-panel", group: "アルミ", name: "三協立山", note: "スパンドレル: アルミ(公式カタログの名称による)", evidence: "http://appsp.st-grp.co.jp/iportal/CatalogViewInterfaceStartUpAction.do?method=startUp&mode=PAGE&volumeID=STAWC001&catalogId=19191430000&pageGroupId=1&designID=WCAT001&catalogCategoryId=" },
  { category: "外壁", page: "metal-panel", group: "ガルバリウム鋼板", name: "三晃金属工業", note: "サイディング: アルミ亜鉛合金めっき鋼板(ガルバリウム鋼板)。美段パネルはカラーアルミも選択可", evidence: "https://www.sankometal.co.jp/products/list/detail.php?p=653" },
  { category: "外壁", page: "metal-panel", group: "アルミ", name: "アルミック", note: "パッとパネル: パネル材はアルミ・スチール・アルミ樹脂複合板から選択", evidence: "https://www.almic.co.jp/pdf/catalog-patpanel.pdf" },
  { category: "外壁", page: "metal-panel", group: "ガルバリウム鋼板", name: "アイジー工業", note: "一部の製品はマグネシウム入りの高耐久めっき鋼板", evidence: "https://www.igkogyo.co.jp/syohin/wand/point03.html" },
  { category: "外壁", page: "metal-panel", group: "ガルバリウム鋼板", name: "月星商事", note: "ガルバリウム鋼板(GL)のほか、SGL の製品あり", evidence: "https://www.tsukiboshi-shoji.co.jp/building_material/wall/square-d1/" },
  { category: "外壁", page: "金属パネル", group: "", name: "日鉄鋼板", note: "SGL・ガルバリウム鋼板のサイディング。角波・スパンドレルはめっきの種類の記載なし", evidence: "https://www.niscs.nipponsteel.com/products/siding/sgl-siding/ns.html" },
  { category: "屋根", page: "折板", group: "", name: "住友ベークライト", note: "樹脂製(ポリカーボネート)の折板", evidence: "https://www.sumibe.co.jp/product/plate/polycarbonate/policanami-seppan/index.html" },
  { category: "屋根", page: "スレート", group: "", name: "井桁スレート", note: "厚形スレート(プレスセメントがわら・JIS A 5402)。化粧スレートではありません", evidence: "https://www.igetaslate.com/" },
  { category: "屋根", page: "瓦", group: "瓦", name: "ケイミュー", note: "ROOGA: 樹脂繊維混入軽量セメント瓦(粘土瓦ではありません)", evidence: "https://www.kmew.co.jp/shouhin/roof/pdf/rg_spec_tobihi.pdf" },
  { category: "内装壁材", page: "内装壁石レンガ", group: "擬石・ブリックタイル(セメント系)", name: "キャンエンタープライゼズ", note: "CAN'STONE(擬石)・CAN'BRICK(ブリックタイル): セメント二次製品。天然石・焼成レンガではありません", evidence: "https://www.can-net.co.jp/products/canstone/ledge/" },
  { category: "内装壁材", page: "内装壁石レンガ", group: "石", name: "丸鹿セラミックス", note: "ナチュラルストーン: 天然石(輸入品)", evidence: "https://www.marushika.com/others/product/naturalstone/" },
  { category: "内装壁材", page: "内装壁石レンガ", group: "ブロック", name: "キャンエンタープライゼズ", note: "ブロックフェイス: モルタル製のブロック調タイル(張って使う)", evidence: "https://www.can-net.co.jp/products/canstyle/block-face" },
  { category: "内装壁材", page: "内装壁機能性", group: "木質吸音壁", name: "三洋工業", note: "カベックス: 合板基材・突板張りの有孔壁面材とスリット目地で吸音する内壁システム", evidence: "https://www.sanyo-industries.co.jp/products/floorsystem/kabex.html" },
  { category: "電気設備", page: "スイッチコンセント", group: "", name: "スガツネ工業", note: "スイッチ・コンセントのカバー(プレート)。スイッチ・コンセント本体ではありません", evidence: "https://search.sugatsune.co.jp/product/arch/c/c2016/" },
];

const KEY = (category: string, page: string, group: string, name: string) => `${category}|${page}|${group}|${name}`;
const INDEX = new Map(MAKER_ROW_NOTES.map((n) => [KEY(n.category, n.page, n.group, n.name), n.note]));
export const makerRowNote = (category: string, page: string, group: string, name: string): string => INDEX.get(KEY(category, page, group, name)) ?? '';
