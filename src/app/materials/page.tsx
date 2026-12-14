// 建材トップ(/materials/)。2026-11-15
// 左メニューの「建材」は以前、屋根材(/roof/)へ直接飛んでいた。16 分類をホームの建材欄と同じ一覧で並べ、
// その下に全小分類の索引を置く。本文はサーバーで組み立てて配信 HTML に載せる(検索エンジン向け)。
import Link from 'next/link';
import type { Metadata } from 'next';
import { screensInGroup, screenPath } from '@/lib/siteScreens';
import { CATEGORY_SUBCATEGORIES, materialSubPath, subcategoryLabel } from '@/lib/materialCategories';
import { matPhoto } from '@/lib/materialPhotos';
import PageHead, { Stat } from '@/components/ui/PageHead';
import AfterMount from '@/components/AfterMount';
import SiteSearch from '@/components/SiteSearch';
import '@/components/home/home.css';
import { categoryMakerCount, subStats, totalMakerCount } from '@/lib/makerStats';

export const metadata: Metadata = {
  title: '建材メーカー一覧(16 分類)',
  description:
    '屋根・外壁・開口部・床・壁・天井・防水・金物・設備・外構など 16 分類の建材メーカー一覧。小分類ごとに商品ページ・カタログ・CAD・営業所・問い合わせ先をまとめています。',
  alternates: { canonical: '/materials/' },
};

/** 社数は src/lib/makerStats.ts(同じ社は 1 社・仮の行は数えない)。見出し・題・構造化データと同じ関数 */
const makerCount = categoryMakerCount;
const subCount = (category: string, sub: string) => subStats(category, sub).count;

function SecHead({ no, title, right }: { no: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="yy-sec">
      <span className="yy-sec__no">{no}</span>
      <span className="yy-sec__title">{title}</span>
      {right && <span className="yy-sec__right">{right}</span>}
    </div>
  );
}

export default function MaterialsPage() {
  const mats = screensInGroup('material');
  const allMakers = totalMakerCount();
  const subTotal = mats.reduce((n, m) => n + (CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0), 0);
  return (
    <div className="yy-kt yy-mats">
      <PageHead
        en="materials"
        title="建材"
        desc="16 分類 · 小分類ごとのメーカーと基本知識"
        right={
          <>
            <Stat n={mats.length} label="分類" />
            <Stat n={subTotal} label="小分類" />
            <Stat n={allMakers} label="社" />
          </>
        }
      />

      {/* 検索と、目的からの入口(2026-12)。実際につながる先があるものだけを並べる */}
      <section className="yy-mats__find" aria-label="建材を探す">
        <AfterMount fallback={<div className="yy-hp__searchph" aria-hidden="true" />}>
          <SiteSearch variant="hero" placeholder="メーカー名・建材名・製品名で探す" examples={['ALC', '金属屋根 CAD', 'フローリング カタログ', '旭化成建材', 'シート防水']} />
        </AfterMount>
        <ul className="yy-mats__purpose">
          <li>
            <a href="#index">
              <b>材料を比べたい</b>
              <span>小分類ごとのメーカー比較表へ</span>
            </a>
          </li>
          <li>
            <a href="#index">
              <b>CAD・カタログを探したい</b>
              <span>比較表で「CAD」「カタログ」を押すと、開ける社だけに絞れます</span>
            </a>
          </li>
          <li>
            <Link href="/calc/">
              <b>設計計算をしたい</b>
              <span>結露・ガラス厚・換気量・雨水 など</span>
            </Link>
          </li>
          <li>
            <Link href="/lookup/material/">
              <b>材料の規格を調べたい</b>
              <span>断熱材・ガラス・鋼材・配管の早見表</span>
            </Link>
          </li>
          <li>
            <Link href="/advertise/">
              <b>メーカーの方へ</b>
              <span>製品の掲載・掲載情報の訂正(無料)</span>
            </Link>
          </li>
        </ul>
      </section>

      <section>
        <SecHead no="I" title="分類" right={`${mats.length} 分類`} />
        <div className="yy-home__grid2">
          {mats.map((m, i) => {
            const photo = matPhoto(m.id);
            return (
              <Link key={m.id} className="yy-home__row" href={`${screenPath(m.id)}/`}>
                {photo ? (
                  <span className="yy-photo yy-photo--mat">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo} alt="" loading="lazy" />
                  </span>
                ) : (
                  <span className="yy-photo yy-photo--none" aria-hidden="true" />
                )}
                <span className="yy-home__no">{String(i + 1).padStart(2, '0')}</span>
                <span className="yy-home__name">{m.label}</span>
                <span className="yy-home__n">
                  {CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0} 分類 · {makerCount(m.id)} 社
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section id="index" style={{ scrollMarginTop: 12 }}>
        <SecHead no="II" title="小分類から探す" right={`${subTotal} 小分類 · 数字は載っているメーカー数`} />
        <div className="yy-mats__index">
          {mats.map((m) => (
            <div key={m.id} className="yy-mats__group">
              <Link className="yy-mats__cat" href={`${screenPath(m.id)}/`}>
                {m.label}
              </Link>
              <ul>
                {(CATEGORY_SUBCATEGORIES[m.id] ?? []).map((sub) => {
                  const n = subCount(m.id, sub);
                  return (
                    <li key={sub}>
                      <Link href={materialSubPath(m.id, sub)}>
                        {subcategoryLabel(sub)}
                        {n > 0 && (
                          <span className="yy-mats__n">
                            {n}
                            <span className="sr-only"> 社</span>
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
