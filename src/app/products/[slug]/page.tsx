// 製品紹介ページ(/products/{slug}/)。2026-12
// メーカーから了承と素材の提供を受けた製品を、1 製品 1 ページで紹介する。データは src/data/products.ts。
// 掲載見本(架空の製品)は頭に「掲載例」と出し、検索エンジンには載せない。
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ALL_PRODUCTS, DOC_KIND_LABEL, productBySlug } from '@/data/products';
import { SCREEN_LABEL } from '@/lib/siteScreens';
import { CATEGORY_ROUTES, materialSubPath, subcategoryLabel } from '@/lib/materialCategories';
import { toolHref, toolPage } from '@/lib/designToolPages';
import { findMaterialSection } from '@/lib/infoLinks';
import { SponsorLabel } from '@/components/ads/SponsorSlot';
import { ProductDocLink, ProductViewTracker } from './ProductClient';
import '../../advertise/advertise.css';
import './product.css';

export const dynamicParams = false;

export function generateStaticParams() {
  return ALL_PRODUCTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = productBySlug(slug);
  if (!p) return {};
  const title = `${p.name}(${p.maker})${p.sample ? ' — 掲載見本' : ''}`;
  return {
    title,
    description: p.summary.slice(0, 120),
    alternates: { canonical: `/products/${p.slug}/` },
    // 見本は検索結果に出さない(実在の製品と紛れないように)
    robots: p.sample ? { index: false, follow: false } : undefined,
    openGraph: { title, description: p.summary.slice(0, 120), type: 'website', url: `/products/${p.slug}/` },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = productBySlug(slug);
  if (!p) notFound();
  const catLabel = SCREEN_LABEL[p.category] || '';
  const tools = (p.tools || []).map((id) => ({ id, page: toolPage(id), href: toolHref(id) })).filter((t) => t.page && t.href);
  const sections = (p.sections || []).map(findMaterialSection).filter((s): s is NonNullable<typeof s> => Boolean(s));
  const [main, ...rest] = p.images;
  return (
    <article className="yy-adv yy-prod">
      <ProductViewTracker product={p.id} sample={Boolean(p.sample)} />
      {p.sample && (
        <p className="yy-prod__sample" role="note">
          <b>掲載例</b>これは掲載イメージを確かめるための見本で、架空の製品です。実在の企業・製品ではありません。
          <Link href="/advertise/">広告掲載のご案内</Link>
        </p>
      )}
      <div className="yy-prod__crumb" role="navigation" aria-label="パンくず">
        <Link href="/materials/">建材</Link>
        {catLabel && (
          <>
            <span aria-hidden="true">/</span>
            <Link href={`${CATEGORY_ROUTES[p.category]}/`}>{catLabel}</Link>
          </>
        )}
        {p.subcategory && (
          <>
            <span aria-hidden="true">/</span>
            <Link href={materialSubPath(p.category, p.subcategory)}>{subcategoryLabel(p.subcategory)}</Link>
          </>
        )}
      </div>

      <div className="yy-prod__head">
        {p.sponsored && <SponsorLabel company={p.maker} sample={p.sample} />}
        <p className="yy-prod__maker">{p.maker}</p>
        <h1>{p.name}</h1>
        {p.series && <p className="yy-prod__series">{p.series}</p>}
      </div>

      <div className="yy-prod__top">
        {main && (
          <figure className="yy-prod__main">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={main.src} alt={main.alt} width={main.width} height={main.height} fetchPriority="high" />
            <figcaption>
              {main.caption && <span>{main.caption}</span>}
              <span>写真: {main.credit}</span>
            </figcaption>
          </figure>
        )}
        <div className="yy-prod__lead">
          <p>{p.summary}</p>
          {p.uses && p.uses.length > 0 && (
            <dl>
              <dt>用途</dt>
              <dd>{p.uses.join(' / ')}</dd>
            </dl>
          )}
          {p.methods && p.methods.length > 0 && (
            <dl>
              <dt>対応工法</dt>
              <dd>{p.methods.join(' / ')}</dd>
            </dl>
          )}
          <h2 className="yy-prod__h2">公式資料・窓口</h2>
          <ul className="yy-prod__docs">
            {p.docs.map((d) => (
              <li key={`${d.kind}-${d.label}`}>
                <ProductDocLink product={p.id} kind={d.kind} url={d.url} sample={Boolean(p.sample)} sponsored={p.sponsored}>
                  <span className="yy-prod__dockind">{DOC_KIND_LABEL[d.kind]}</span>
                  <span className="yy-prod__doclabel">{d.label}</span>
                  {d.note && <span className="yy-prod__docnote">{d.note}</span>}
                </ProductDocLink>
              </li>
            ))}
          </ul>
          <p className="yy-adv-note">資料と問い合わせは、メーカーの公式サイトで開きます。yaneyuka がメーカーに代わって問い合わせを送ることはありません。</p>
        </div>
      </div>

      {rest.length > 0 && (
        <div className="yy-prod__photos">
          {rest.map((im) => (
            <figure key={im.src}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.src} alt={im.alt} width={im.width} height={im.height} loading="lazy" />
              <figcaption>
                {im.caption} 写真: {im.credit}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {p.specs.length > 0 && (
        <section>
          <h2 className="yy-prod__h2">仕様</h2>
          <table className="yy-prod__spec">
            <tbody>
              {p.specs.map((s) => (
                <tr key={s.label}>
                  <th scope="row">{s.label}</th>
                  <td>
                    {s.value}
                    {s.note && <small>{s.note}</small>}
                  </td>
                </tr>
              ))}
              {(p.certifications || []).map((c) => (
                <tr key={c.label}>
                  <th scope="row">{c.label}</th>
                  <td>{c.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="yy-adv-note">載っていない項目は、未確認の項目です。採用の判断は、メーカーの最新の資料で確かめてください。</p>
        </section>
      )}

      {(tools.length > 0 || sections.length > 0) && (
        <section>
          <h2 className="yy-prod__h2">関連する設計ツール・調べもの</h2>
          <ul className="yy-prod__rel">
            {tools.map((t) => (
              <li key={t.id}>
                <Link href={t.href!}>
                  <span>設計ツール</span>
                  {t.page!.title}
                </Link>
              </li>
            ))}
            {sections.map((s) => (
              <li key={s.id}>
                <Link href={`/lookup/?tab=material&sec=${s.id}`}>
                  <span>早見表</span>
                  {s.title}
                </Link>
              </li>
            ))}
            {p.subcategory && (
              <li>
                <Link href={materialSubPath(p.category, p.subcategory)}>
                  <span>メーカー比較</span>
                  {subcategoryLabel(p.subcategory)}のメーカー一覧
                </Link>
              </li>
            )}
          </ul>
          <p className="yy-adv-note">設計ツールの計算結果は、この製品の適否を判定するものではありません。</p>
        </section>
      )}

      <footer className="yy-prod__foot">
        <dl>
          <div>
            <dt>情報の提供元</dt>
            <dd>{p.source}</dd>
          </div>
          <div>
            <dt>最終確認日</dt>
            <dd>{p.verifiedAt}</dd>
          </div>
        </dl>
        <p>
          掲載内容の誤りは <Link href={`/advertise/correction/?maker=${encodeURIComponent(p.maker)}&category=${p.category}`}>掲載情報の訂正・追加</Link> からお知らせください。
        </p>
      </footer>
    </article>
  );
}
