/**
 * 掲載見本(架空の広告)。/advertise/ と媒体資料の「掲載イメージ」にだけ使う。
 * 実在の企業・製品ではない。本番の広告枠には出さず(src/lib/ads.ts の isLive が sample を弾く)、集計もしない。
 */
import type { Ad } from '@/lib/ads';

export const SAMPLE_ADVERTISER = '見本建材(架空の会社)';

export const SAMPLE_ADS: Ad[] = [
  {
    id: 'sample-alc-panel',
    advertiserId: 'sample-kenzai',
    campaignId: 'sample-2026',
    productId: 'sample-alc-panel',
    creativeId: 'sample-alc-panel-a',
    slots: ['sidebar', 'related', 'tool', 'article'],
    company: SAMPLE_ADVERTISER,
    productName: 'サンプル ALC パネル 100',
    title: '外壁パネルの取付部を、標準納まり図で確認する',
    description: '厚さ 100mm の外壁用パネル(架空の製品)。標準納まり図・CAD・技術相談窓口をまとめています。',
    image: '/image/mat/exterior-wall.jpg',
    imageAlt: '外壁材の質感が分かる写真(掲載見本)',
    imageWidth: 1200,
    imageHeight: 800,
    href: '/products/sample-alc-panel/',
    linkKind: 'detail',
    categories: ['exterior-wall'],
    subcategories: ['alc'],
    tools: ['condensation'],
    posts: [],
    startAt: '2026-01-01T00:00:00+09:00',
    endAt: '2099-01-01T00:00:00+09:00',
    status: 'preview',
    priority: 0,
    devices: ['pc', 'sp'],
    verifiedAt: '2026-12-14',
    sample: true,
  },
];
