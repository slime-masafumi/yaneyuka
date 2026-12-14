/**
 * 製品紹介ページ(/products/{slug}/)のデータ。
 *
 * ⚠️ PRODUCTS に書くのは、メーカーから掲載の了承と素材(写真・図・仕様)の提供を受けた製品だけ。
 *    実在メーカーの写真や技術資料を無断で転載しない。許諾が無いものは公式サイトへのリンクにとどめる。
 *    性能値・認定番号は、根拠資料(sources)で確かめられるものだけを書く。分からない項目は書かない(画面に出ない)。
 *
 * SAMPLE_PRODUCTS は掲載見本(架空の製品)。ページの頭に「掲載例・架空の製品」と出し、検索エンジンには載せない(noindex)。
 *
 * 2026-12-14 時点: 掲載中の製品は無い。
 */

import { EMULATOR_ONLY, FIXTURE_PRODUCTS } from './adFixtures';

export type ProductDoc = {
  kind: 'catalog' | 'cad' | 'bim' | 'spec' | 'manual' | 'tech' | 'sample' | 'contact' | 'site';
  label: string;
  /** 公式サイトの URL。掲載見本は空(リンクにしない) */
  url: string;
  /** 形式や版(例 'DXF / JWW'、'2026 年版')。分かるときだけ */
  note?: string;
};

export type Product = {
  /** URL の slug。公開したら変えない */
  slug: string;
  /** 集計用の製品 ID(広告の productId と同じ) */
  id: string;
  maker: string;
  name: string;
  series?: string;
  /** 建材の分類(画面 ID)と小分類(ID) */
  category: string;
  subcategory?: string;
  summary: string;
  /** 写真。提供元と利用条件を必ず持つ */
  images: { src: string; alt: string; width: number; height: number; caption?: string; credit: string }[];
  uses?: string[];
  methods?: string[];
  /** 仕様の表(項目 → 値)。確かめられた値だけ */
  specs: { label: string; value: string; note?: string }[];
  certifications?: { label: string; value: string }[];
  docs: ProductDoc[];
  /** 関連する設計ツール(designToolsMenu の ID)と調べもの(材料情報の章 ID) */
  tools?: string[];
  sections?: string[];
  /** 情報の提供元と、最後に確かめた日 */
  source: string;
  verifiedAt: string;
  /** 広告(有料の掲載)か。true なら「広告｜提供 企業名」を出す */
  sponsored: boolean;
  sample?: boolean;
};

/** 掲載中の製品 */
const LIVE_PRODUCTS: Product[] = [];

// エミュレーターでの確認(npm run dev:emu)のときだけ、確認用の製品を足す。本番のビルドには入らない
export const PRODUCTS: Product[] = EMULATOR_ONLY ? [...LIVE_PRODUCTS, ...FIXTURE_PRODUCTS] : LIVE_PRODUCTS;

export const SAMPLE_PRODUCTS: Product[] = [
  {
    slug: 'sample-alc-panel',
    id: 'sample-alc-panel',
    maker: '見本建材(架空の会社)',
    name: 'サンプル ALC パネル 100',
    series: 'サンプルシリーズ',
    category: 'exterior-wall',
    subcategory: 'alc',
    summary:
      'これは掲載イメージを確かめるための架空の製品です。実際の掲載では、メーカーから提供された製品の概要・写真・仕様・公式資料へのリンクがここに入ります。',
    images: [
      { src: '/image/mat/exterior-wall.jpg', alt: '外壁材の質感が分かる写真(掲載見本)', width: 1200, height: 800, caption: '製品写真の位置(見本)', credit: 'yaneyuka の素材写真。実際の掲載ではメーカー提供の写真を使います' },
    ],
    uses: ['(見本)中高層建築の外壁', '(見本)間仕切壁'],
    methods: ['(見本)縦壁ロッキング構法'],
    specs: [
      { label: '厚さ', value: '100 mm', note: '見本の値' },
      { label: '幅', value: '600 mm', note: '見本の値' },
      { label: '長さ', value: '〜 4,000 mm', note: '見本の値' },
      { label: '仕上げ', value: '現場塗装', note: '見本の値' },
    ],
    certifications: [{ label: '耐火構造の認定', value: '実際の掲載では認定番号と根拠資料を記載します' }],
    docs: [
      { kind: 'catalog', label: '総合カタログ', url: '', note: '実際の掲載では公式カタログへ' },
      { kind: 'cad', label: '標準納まり図(CAD)', url: '', note: 'DXF / JWW など形式を表示' },
      { kind: 'manual', label: '施工要領書', url: '' },
      { kind: 'contact', label: '技術相談窓口', url: '' },
    ],
    tools: ['condensation'],
    sections: ['section-6', 'section-11'],
    source: '掲載見本(yaneyuka が作成した架空の内容)',
    verifiedAt: '2026-12-14',
    sponsored: true,
    sample: true,
  },
];

export const ALL_PRODUCTS = [...PRODUCTS, ...SAMPLE_PRODUCTS];
export const productBySlug = (slug: string) => ALL_PRODUCTS.find((p) => p.slug === slug);

export const DOC_KIND_LABEL: Record<ProductDoc['kind'], string> = {
  catalog: 'カタログ',
  cad: 'CAD',
  bim: 'BIM',
  spec: '仕様書',
  manual: '施工要領書',
  tech: '技術資料',
  sample: 'サンプル請求',
  contact: '技術相談',
  site: '公式サイト',
};
