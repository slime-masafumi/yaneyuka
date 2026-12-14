import { MetadataRoute } from 'next'
import { allLegalPaths } from '@/lib/legalPages'
import { FLOW_ARTICLES } from '@/lib/forceFlowArticles'
import { FORCE_FLOW_PUBLIC } from '@/lib/forceFlowGate'
import { TOOL_PAGES } from '@/lib/designToolPages'
import { designPosts } from '@/data/design-posts'
import { ZONE_GUIDES } from '@/lib/zoneGuide'
import { ROUTED_SCREENS, screenPath, type ChangeFreq } from '@/lib/siteScreens'
import { CATEGORY_SUBCATEGORIES, materialSubPath } from '@/lib/materialCategories'
import { PRODUCTS } from '@/data/products'

interface SitemapEntry {
  path: string;
  changeFrequency: ChangeFreq;
  priority: number;
}

// next.config.js の trailingSlash: true により、末尾スラッシュ無しの URL は 308 で
// リダイレクトされる。sitemap には最終形（スラッシュ付き）を載せる。
const withSlash = (p: string) => (p.endsWith('/') ? p : `${p}/`);

// 安定コンテンツの更新日。内容を改訂したらこの定数を更新する。
const STABLE_LAST_MODIFIED = new Date('2026-08-02');
// 頻繁に中身が変わるページはビルド日を使う。
const BUILD_TIME = new Date();

export default function sitemap(): MetadataRoute.Sitemap {
  const base = 'https://yaneyuka.com'

  // トップページ
  const top: SitemapEntry[] = [
    { path: '/', changeFrequency: 'daily', priority: 1.0 },
  ];

  // 上部ナビの情報ページと建材 16 分類。定義は画面台帳 src/lib/siteScreens.ts。
  const screens: SitemapEntry[] = ROUTED_SCREENS.map((s) => ({
    path: screenPath(s.id),
    changeFrequency: s.sitemap.changeFrequency,
    priority: s.sitemap.priority,
  }));
  const freshScreenPaths = ROUTED_SCREENS.filter((s) => s.sitemap.fresh).map((s) => screenPath(s.id));

  // 建材の小分類ページ（/roof/seppan/ など。メーカーの比較表）。2026-11-14 から
  const materialSubs: SitemapEntry[] = Object.entries(CATEGORY_SUBCATEGORIES).flatMap(([cat, subs]) =>
    subs.map((sub) => ({ path: materialSubPath(cat, sub), changeFrequency: 'monthly' as ChangeFreq, priority: 0.6 })),
  );

  // 建築の調べもの（逆引き索引・計算ツール・物件カルテ）。
  // 索引ページは検索流入の受け皿なので優先度を高めに置く。カルテは端末内アプリなので低め。
  const lookup: SitemapEntry[] = [
    { path: '/lookup', changeFrequency: 'monthly', priority: 0.8 },
    { path: '/materials', changeFrequency: 'weekly', priority: 0.8 },
    // /lookup/{分野}/(旧・条文の目次)は 2026-11-14 に載せるのをやめた。ページは公開済みの URL なので残している
    { path: '/calc', changeFrequency: 'monthly', priority: 0.6 },
    { path: '/calc/glass-thickness', changeFrequency: 'monthly', priority: 0.7 },
    // 構造フローは公開前は載せない(src/lib/forceFlowGate.ts)
    ...(FORCE_FLOW_PUBLIC
      ? [
          { path: '/calc/force-flow', changeFrequency: 'monthly' as ChangeFreq, priority: 0.7 },
          ...FLOW_ARTICLES.map((a) => ({ path: `/calc/force-flow/${a.slug}`, changeFrequency: 'monthly' as ChangeFreq, priority: 0.7 })),
        ]
      : []),
    // 設計ツールの単体ページ(2026-11-15)
    ...TOOL_PAGES.map((t) => ({ path: `/calc/${t.id}`, changeFrequency: 'monthly' as ChangeFreq, priority: 0.6 })),
    // 材料情報(早見表 48 章)の単体ページ(2026-11-15)
    { path: '/lookup/material', changeFrequency: 'monthly' as ChangeFreq, priority: 0.8 },
    // 用途地域 13 種類の一覧と解説(2026-11-15)
    { path: '/lookup/zone', changeFrequency: 'yearly' as ChangeFreq, priority: 0.8 },
    ...ZONE_GUIDES.map((z) => ({ path: `/lookup/zone/${z.id}`, changeFrequency: 'yearly' as ChangeFreq, priority: 0.7 })),
    // 設計情報の記事 1 本 1 URL(2026-11-15)
    ...designPosts.map((p) => ({ path: `/lookup/post/${encodeURIComponent(p.id)}`, changeFrequency: 'monthly' as ChangeFreq, priority: 0.7 })),
    { path: '/karte', changeFrequency: 'monthly', priority: 0.4 },
  ];

  // 広告掲載のご案内・運営者情報・サイト本体のプライバシーポリシー・製品紹介(2026-12)。
  // 製品紹介は掲載中の製品だけ(掲載見本は検索に出さない)
  const about: SitemapEntry[] = [
    { path: '/advertise', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/advertise/media-kit', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/advertise/summary', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/advertise/correction', changeFrequency: 'yearly', priority: 0.4 },
    { path: '/about', changeFrequency: 'yearly', priority: 0.5 },
    { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
    ...PRODUCTS.filter((p) => !p.sample).map((p) => ({ path: `/products/${p.slug}`, changeFrequency: 'monthly' as ChangeFreq, priority: 0.6 })),
  ];

  // iOS アプリの法的文書 + 全アプリ共通サポート。
  // App Store のメタデータから参照されるので、インデックスされている必要がある。
  // 一覧は src/lib/legalPages.ts が唯一の定義。新規アプリ追加時はそちらに 1 行足せば、
  // 右カラムのリンク一覧・その表示判定・この sitemap の 3 つすべてに反映される。
  const legal: SitemapEntry[] = allLegalPaths().map((path) => ({
    path,
    changeFrequency: 'yearly' as ChangeFreq,
    priority: 0.3,
  }));

  // /userpage は robots.txt で Disallow しているため sitemap にも載せない。

  const frequentPaths = new Set<string>([...freshScreenPaths, '/']);
  const allEntries = [...top, ...screens, ...materialSubs, ...lookup, ...about, ...legal];

  return allEntries.map((entry) => ({
    url: `${base}${withSlash(entry.path)}`,
    lastModified: frequentPaths.has(entry.path) ? BUILD_TIME : STABLE_LAST_MODIFIED,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
