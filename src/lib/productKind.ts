/**
 * 新製品の一覧に流れてくる記事を、題と要約から「製品の話」か「企業の話」かに分ける。2026-12
 *
 * 収集(src/lib/productCollect.ts)は「建材の語を含むプレスリリース」を広く拾うので、
 * 工場の雨どい洗浄サービス・不動産業への参入・設備投資・工場アートのような、製品ではない記事も入る。
 * 一覧とホームの「新製品」には、製品の話と判定できたものを先に出し、それ以外は「企業ニュース」「施工事例」に分ける。
 * 記事は消さない(「すべて」で読める)。
 *
 * @/ の別名や Node 専用の API を使わない(テストが node で直接読む)。
 */
export type ProductKind = 'new' | 'series' | 'color' | 'spec' | 'sale' | 'upcoming' | 'catalog' | 'case' | 'corporate';

export const PRODUCT_KIND_LABEL: Record<ProductKind, string> = {
  new: '新製品',
  series: '新シリーズ',
  color: '新色追加',
  spec: '仕様変更',
  sale: '販売開始',
  upcoming: '発売予定',
  catalog: 'カタログ更新',
  case: '施工事例',
  corporate: '企業ニュース',
};

/** 新製品の一覧の主役にしてよい種類 */
export const isProductNews = (k: ProductKind): boolean => k !== 'case' && k !== 'corporate';

const norm = (s: string) => s.normalize('NFKC');

// 題に「製品が出る」ことがはっきり書いてある
const LAUNCH = /新発売|発売(?!元)|販売(を)?開始|販売開始|受注(を)?開始|新登場|登場|新製品|新商品|新型|新モデル|ラインアップ(に|を)?(追加|拡充)|ラインナップ(に|を)?(追加|拡充)|追加発売|上市|リリース/;
// 企業の話(製品が出る語が無ければ企業ニュース)
const CORPORATE =
  /参入|提携|協業|出資|資本|買収|M&A|子会社|合併|設立|設備投資|新工場|工場(を|が|の)?(新設|増設|竣工|稼働|完成|建設|見学|アート)|稼働(開始)?|竣工|移転|開設|オープン|ショールーム|寄贈|寄付|協定|締結|採択|認定|受賞|表彰|アワード|グッドデザイン|調査|アンケート|レポート|白書|ランキング|セミナー|ウェビナー|イベント|展示会|出展|登壇|キャンペーン|プレゼント|募集|コンテスト|採用|人事|役員|決算|業績|価格改定|値上げ|サービス(を)?(開始|提供)|洗浄|清掃|点検|メンテナンス|保守|不動産|分譲|賃貸|物件|アプリ|サイト(を)?(公開|開設|リニューアル)|プロジェクト(始動|開始)|実証(実験)?|共同(研究|開発)|SDGs|脱炭素宣言|統合報告|サステナビリティ|周年|記念/;
const CASE = /施工事例|納入事例|導入事例|採用事例|採用され|納入(しました|実績)|事例紹介|竣工事例|に採用$/;
const CATALOG = /(総合|新|デジタル|WEB|ウェブ)?カタログ(を|が|の)?(発刊|発行|刊行|更新|公開|改訂|リニューアル)|カタログ\d{4}|新カタログ/i;
const COLOR = /新色|カラー(を|の)?追加|色柄(を|の)?追加|新柄|柄(を)?追加|カラーバリエーション/;
const SPEC = /仕様変更|モデルチェンジ|リニューアル|改良|性能向上|バージョンアップ|グレードアップ|刷新/;
const UPCOMING = /発売予定|発売へ|発売を予定|販売予定|受注開始へ|\d+月(より|から|に)?(順次)?発売(予定)?$|来春|来年.*発売/;
const SERIES = /新シリーズ|シリーズ(に|を)?(追加|拡充|発売|新発売)|新ライン/;

/**
 * 記事の種類。題を主に見る(要約は販促の決まり文句が多く、判定を誤らせるので補助にだけ使う)。
 */
export function productKind(title: string, description = ''): ProductKind {
  const t = norm(title);
  const d = norm(description).slice(0, 200);
  if (CASE.test(t)) return 'case';
  const launch = LAUNCH.test(t);
  if (CATALOG.test(t)) return 'catalog';
  if (CORPORATE.test(t) && !launch) return 'corporate';
  if (UPCOMING.test(t)) return 'upcoming';
  if (COLOR.test(t)) return 'color';
  if (SERIES.test(t)) return 'series';
  if (SPEC.test(t) && !/新製品|新商品/.test(t)) return 'spec';
  if (launch) return /新製品|新商品|新型|新モデル|新登場/.test(t) ? 'new' : 'sale';
  // 題に製品が出る語が無い。要約に「発売」「新製品」があれば製品の話、無ければ企業ニュース
  if (/新発売|発売(し|いた|を開始)|販売を開始|新製品|新商品/.test(d) && !CORPORATE.test(t)) return 'new';
  return 'corporate';
}
