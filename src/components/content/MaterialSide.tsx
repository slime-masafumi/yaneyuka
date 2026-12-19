'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { MATERIAL_LINKS } from '@/lib/materialLinks';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel, subSlug } from '@/lib/materialCategories';
import { track } from '@/lib/track';
import { DESIGN_TOOL_MENU } from '@/lib/designToolsMenu';
import { FAVORITES } from '@/lib/featuredTools';
import { TOOL_ART } from '@/components/home/toolArt';
import { ScreenLink } from '@/components/home/HomeParts';
import { useInfoRows } from '@/lib/useInfoRows';
import CaseMaterials from '@/components/materials/CaseMaterials';
import SponsorSlot from '@/components/ads/SponsorSlot';
import MakerNotesList from '@/components/home/MakerNotesList';
import type { MakerNotesFile } from '@/lib/makerNotes';
import { MAKERS_KEY, summarize, rowsOfPage } from '@/lib/makerStats';
import '@/components/home/home.css';

/**
 * 建材ページの周り(モック「高級感 3」Q9)。
 *   MaterialSponsor … 左 210px の協賛枠(src/components/ads/SponsorSlot.tsx。契約中の広告が無ければ掲載の案内)
 *   MakerNews       … II メーカーのお知らせ(src/data/maker-feeds.json。各社サイトの更新情報)
 *   MaterialSide    … 右列。案件で使う建材(CaseMaterials) / III この分類のツール / IV 調べもの
 */

function SecHead({ no, title, right }: { no: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="yy-sec">
      {no && <span className="yy-sec__no">{no}</span>}
      <span className="yy-sec__title">{title}</span>
      {right && <span className="yy-sec__right">{right}</span>}
    </div>
  );
}

export function MaterialSponsor({ category, subcategory }: { category: string; subcategory: string }) {
  return (
    <aside className="yy-matpage__spon" aria-label="協賛・掲載のご案内">
      <SponsorSlot slot="sidebar" category={category} subcategory={subcategory} />
    </aside>
  );
}

/** II メーカーのお知らせ(その分類を扱う社の、記事ごとの案内。src/data/maker-notes.json)。出せるものが無ければ何も出さない */
export function MakerNews({ category }: { category: string }) {
  const key = MATERIAL_LINKS[category]?.maker;
  const [file, setFile] = useState<MakerNotesFile | null>(null);
  useEffect(() => {
    let alive = true;
    // 建材ページを開いたときだけ読む
    import('@/data/maker-notes.json').then((m) => alive && setFile(m.default as MakerNotesFile));
    return () => {
      alive = false;
    };
  }, []);
  if (!key || !file) return null;
  return (
    <section className="yy-matnews">
      <MakerNotesList file={file} category={key} limit={3} title={`メーカーのお知らせ · ${key}`} headClass="yy-sec yy-matnews__head" />
    </section>
  );
}

const toolLabel = (cat: string, sub: string) =>
  DESIGN_TOOL_MENU.find((c) => c.id === cat)?.subTabs.find((t) => t.id === sub)?.label ?? sub;

export function MaterialSide({ category, subcategory }: { category: string; subcategory: string }) {
  const link = MATERIAL_LINKS[category];
  // 案件の欄でメーカーの候補に出す、この小分類に載っている社(同じ社は 1 回・仮の行は出さない。src/lib/makerStats.ts)
  const subMakers = React.useMemo(() => summarize(rowsOfPage(MAKERS_KEY[category] ?? '', subcategory)).map((m) => m.name), [category, subcategory]);

  // 建築の調べもの(材料情報の章・設計情報の記事)。2026-11-14 まで条文の目次を出していた
  const info = useInfoRows(link?.info.sections, link?.info.posts);
  // 小分類のページを開いた回数(分類と小分類の slug だけを送る)
  useEffect(() => {
    track('material_view', { category, ...(CATEGORY_SUBCATEGORIES[category]?.includes(subcategory) ? { sub: subSlug(category, subcategory) } : {}) }, { once: true });
  }, [category, subcategory]);

  return (
    <aside className="yy-matpage__side">
      <CaseMaterials category={category} subcategory={subcategory} makers={subMakers} />

      {link && link.tools.length > 0 && (
        <section>
          <SecHead no="III" title="この分類のツール" />
          <ul className="yy-matside__tools">
            {link.tools.map((t, i) => {
              const drawing = FAVORITES.find((f) => f.sub === t.sub);
              return (
                <li key={t.sub}>
                  <ScreenLink target={{ menu: 'design-tools', category: t.cat, sub: t.sub }} className="yy-matside__tool">
                    {drawing ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="yy-matside__art" src={`/image/home/tool-${drawing.art}.svg`} alt="" width={40} height={28} />
                    ) : t.art ? (
                      <svg className="yy-thumb yy-thumb--s" viewBox="0 0 270 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TOOL_ART[t.art] ?? '' }} />
                    ) : (
                      <span className="yy-matside__number" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                    )}
                    <span className="yy-matside__name">{toolLabel(t.cat, t.sub)}</span>
                    <span className="yy-matside__why">{t.why}</span>
                  </ScreenLink>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {info.length > 0 && (
        <section>
          <SecHead no="IV" title="建築の調べもの" right={`${info.length} 件`} />
          <ul className="yy-matside__idx">
            {info.map((r) => (
              <li key={r.href}>
                <a href={r.href} title={`${r.kind} · ${r.title}`}>
                  <span className="yy-matside__it">{r.title}</span>
                  <span className="yy-leader" />
                  <span className="yy-fmt">{r.kind === '材料情報' ? '早見表' : '読みもの'}</span>
                </a>
              </li>
            ))}
          </ul>
          <Link className="yy-home__more" href="/lookup/?tab=material">
            材料情報をすべて <span aria-hidden="true">›</span>
          </Link>
        </section>
      )}
    </aside>
  );
}
