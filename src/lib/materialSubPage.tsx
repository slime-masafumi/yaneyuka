import type { Metadata } from 'next';
import { isOpenable, subStats } from './makerStats';
import { SCREEN_LABEL } from './siteScreens';
import { CATEGORY_ROUTES, CATEGORY_SUBCATEGORIES, materialSubPath, subFromSlug, subSlug, subcategoryLabel } from './materialCategories';

/**
 * 建材の小分類ページ(/roof/seppan/ など)の、サーバー側で決めるもの。
 * 画面そのものは MainLayout が URL から小分類を読んで組む(建材のメーカー表・右列・お知らせ)。
 * ここでは「検索結果に出る題と説明」「正規の URL」「メーカーの一覧(構造化データ)」だけを出す。
 *
 * 各分類のフォルダの [sub]/page.tsx が materialSubPage('roof') を呼ぶだけにしてある。
 */

const SITE = 'https://yaneyuka.com';

/** その小分類に載っているメーカー(同じ社は 1 回・仮の行は除く)。数え方は src/lib/makerStats.ts */
export function makersOfSub(category: string, sub: string) {
  return subStats(category, sub).makers.map((m) => ({ name: m.name, catalog: isOpenable(m.links.catalog), cad: isOpenable(m.links.cad), sample: isOpenable(m.links.sample) }));
}

type Params = Promise<{ sub: string }>;

export function materialSubPage(category: string) {
  const catLabel = SCREEN_LABEL[category] || category;

  const generateStaticParams = () => (CATEGORY_SUBCATEGORIES[category] || []).map((s) => ({ sub: subSlug(category, s) }));

  async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { sub: slug } = await params;
    const sub = subFromSlug(category, slug);
    if (!sub) return {};
    const label = subcategoryLabel(sub);
    // 社数・資料の数は src/lib/makerStats.ts(画面の見出し・建材トップの索引・構造化データと同じ関数)
    const list = makersOfSub(category, sub);
    const n = list.length;
    const cad = list.filter((m) => m.cad).length;
    const catalog = list.filter((m) => m.catalog).length;
    // 題で訴えるのは、実際に開ける資料だけ(CAD を開ける社が無い小分類の題に CAD と書かない)
    const docs = [catalog ? 'カタログ' : '', cad ? 'CAD' : '', '製品情報'].filter(Boolean).join('・');
    const url = `${SITE}${materialSubPath(category, sub)}`;
    // 「装飾材」「機能性」のように分類をまたいで同じ名前があるので、分類名も入れる
    const title = n ? `${label}のメーカー一覧・比較(${catLabel}・${n} 社)｜${docs}` : `${label}(${catLabel})のメーカー`;
    const description = n
      ? `${catLabel}「${label}」のメーカー ${n} 社の比較表。${catalog ? `カタログを開ける ${catalog} 社` : ''}${catalog && cad ? '、' : ''}${cad ? `CAD を開ける ${cad} 社` : ''}${catalog || cad ? '。' : ''}${list.slice(0, 5).map((m) => m.name).join('、')}${n > 5 ? ' ほか' : ''}。各社の商品ページ・営業所・問い合わせ窓口へ直接進めます。`
      : `${catLabel}「${label}」のメーカー情報。掲載メーカーを募集しています。`;
    return {
      // 分類の layout が題を文字列で決めているため、サイト共通の「 | yaneyuka」が付かない。ここで付ける
      title: { absolute: `${title} | yaneyuka` },
      description,
      alternates: { canonical: url },
      openGraph: { title: `yaneyuka | ${title}`, description, type: 'website', url },
    };
  }

  async function Page({ params }: { params: Params }) {
    const { sub: slug } = await params;
    const sub = subFromSlug(category, slug);
    if (!sub) return null;
    const label = subcategoryLabel(sub);
    const list = makersOfSub(category, sub);
    const url = `${SITE}${materialSubPath(category, sub)}`;
    const data = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: `${label}のメーカー一覧・比較`,
        url,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: list.length,
          itemListElement: list.map((m, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Organization', name: m.name } })),
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'ホーム', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: catLabel, item: `${SITE}${CATEGORY_ROUTES[category]}/` },
          { '@type': 'ListItem', position: 3, name: label, item: url },
        ],
      },
    ];
    // 画面の見出しは小分類のタブ(見た目)なので、ページの題を h1 として読み上げ・検索エンジン向けに置く(2026-11-15)
    return (
      <>
        <h1 className="sr-only">{`${label}(${catLabel})のメーカー一覧`}</h1>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
      </>
    );
  }

  return { generateStaticParams, generateMetadata, Page };
}
