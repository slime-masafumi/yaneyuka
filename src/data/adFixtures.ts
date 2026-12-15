/**
 * エミュレーターでの確認にだけ使う、テスト用の広告と製品(架空)。
 * npm run dev:emu(NEXT_PUBLIC_USE_EMULATORS=1)のときだけ読み込まれる。本番のビルドにはこの環境変数を入れないので、公開されない。
 * 広告の表示 → 視認表示 → クリック → 製品紹介ページ → カタログへの遷移 → レポート、を通しで確かめるためのもの。
 */
import type { Ad } from '@/lib/ads';
import type { Product } from './products';

export const EMULATOR_ONLY = process.env.NEXT_PUBLIC_USE_EMULATORS === '1';

/** 掲載期間の確認用広告の期間(このファイルがブラウザで読み込まれてから 6 秒後に始まり、14 秒後に終わる) */
const LOADED_AT = Date.now();
export const WINDOW_START_MS = 6000;
export const WINDOW_END_MS = 14000;

export const FIXTURE_ADS: Ad[] = [
  {
    id: 'emu-test-alc',
    advertiserId: 'emu-test-advertiser',
    campaignId: 'emu-test-campaign',
    productId: 'emu-test-product',
    creativeId: 'emu-test-creative-a',
    slots: ['sidebar', 'related', 'tool'],
    company: '確認用メーカー(架空)',
    productName: '確認用パネル',
    title: 'エミュレーターでの動作確認用の広告です',
    description: '本番には出ません。表示・視認・クリックの集計を確かめるためのものです。',
    image: '/image/mat/exterior-wall.jpg',
    imageAlt: '外壁材の写真(確認用)',
    imageWidth: 1200,
    imageHeight: 800,
    href: '/products/emu-test-product/',
    linkKind: 'detail',
    categories: ['exterior-wall'],
    subcategories: ['alc'],
    tools: ['condensation'],
    posts: [],
    startAt: '2026-01-01T00:00:00+09:00',
    endAt: '2099-01-01T00:00:00+09:00',
    status: 'active',
    priority: 0,
    devices: ['pc', 'sp'],
    verifiedAt: '2026-12-14',
  },
  // 端末別の配信の確認(ECP のページ)。PC では emu-test-pc だけ、スマートフォンでは emu-test-sp だけが出る
  ...(['pc', 'sp'] as const).map((device): Ad => ({
    id: `emu-test-${device}`,
    advertiserId: 'emu-test-advertiser',
    campaignId: 'emu-test-device',
    productId: '',
    creativeId: `emu-test-creative-${device}`,
    slots: ['sidebar'],
    company: '確認用メーカー(架空)',
    productName: device === 'pc' ? 'PC 限定の確認用広告' : 'スマートフォン限定の確認用広告',
    title: '端末別の配信の確認用です',
    description: '本番には出ません。',
    // 画像の URL を広告ごとに変えてある(片方だけ読み込みを失敗させる確認のため。同じ写真)
    image: `/image/mat/exterior-wall.jpg?emu=${device}`,
    imageAlt: '外壁材の写真(確認用)',
    imageWidth: 1200,
    imageHeight: 800,
    href: 'https://example.com/device',
    linkKind: 'site',
    categories: ['exterior-wall'],
    subcategories: ['ecp'],
    tools: [],
    posts: [],
    startAt: '2026-01-01T00:00:00+09:00',
    endAt: '2099-01-01T00:00:00+09:00',
    status: 'active',
    priority: 0,
    devices: [device],
    verifiedAt: '2026-12-15',
  })),
  // 掲載期間をまたぐ確認(金属パネル仕上げのページ)。読み込んでから START 秒後に始まり、END 秒後に終わる
  {
    id: 'emu-test-window',
    advertiserId: 'emu-test-advertiser',
    campaignId: 'emu-test-window',
    productId: '',
    creativeId: 'emu-test-creative-window',
    slots: ['sidebar'],
    company: '確認用メーカー(架空)',
    productName: '掲載期間の確認用広告',
    title: '掲載期間をまたぐ確認用です',
    description: '本番には出ません。',
    image: '/image/mat/exterior-wall.jpg?emu=window',
    imageAlt: '外壁材の写真(確認用)',
    imageWidth: 1200,
    imageHeight: 800,
    href: 'https://example.com/window',
    linkKind: 'site',
    categories: ['exterior-wall'],
    subcategories: ['metal-panel'],
    tools: [],
    posts: [],
    startAt: new Date(LOADED_AT + WINDOW_START_MS).toISOString(),
    endAt: new Date(LOADED_AT + WINDOW_END_MS).toISOString(),
    status: 'active',
    priority: 0,
    devices: ['pc', 'sp'],
    verifiedAt: '2026-12-15',
  },
];

export const FIXTURE_PRODUCTS: Product[] = [
  {
    slug: 'emu-test-product',
    id: 'emu-test-product',
    maker: '確認用メーカー(架空)',
    name: '確認用パネル',
    category: 'exterior-wall',
    subcategory: 'alc',
    summary: 'エミュレーターでの動作確認用の製品です。本番には出ません。',
    images: [{ src: '/image/mat/exterior-wall.jpg', alt: '外壁材の写真(確認用)', width: 1200, height: 800, credit: 'yaneyuka の素材写真' }],
    specs: [{ label: '厚さ', value: '100 mm' }],
    docs: [
      { kind: 'catalog', label: '確認用カタログ', url: 'https://example.com/catalog' },
      { kind: 'cad', label: '確認用 CAD', url: 'https://example.com/cad' },
      { kind: 'contact', label: '確認用の窓口', url: 'https://example.com/contact' },
    ],
    tools: ['condensation'],
    sections: ['section-6'],
    source: '確認用(架空)',
    verifiedAt: '2026-12-14',
    sponsored: true,
  },
];
