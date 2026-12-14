'use client';
/**
 * 「この後に確認する資料」。設計ツールの計算結果の下・解説記事の末尾に置く。
 * 関係する早見表・建材のメーカー比較・ほかのツールを 3〜5 件(src/lib/relatedLinks.ts)。
 * 広告の有無に関係なく出す。契約中の広告があれば、同じ欄の最後に「広告｜提供 企業名」付きで足す。
 *
 * 計算結果の枠とは別の節にする。計算結果が特定の製品を推奨・保証しているように見せない。
 */
import React from 'react';
import Link from 'next/link';
import type { RelatedLink } from '@/lib/relatedLinks';
import SponsorSlot from '@/components/ads/SponsorSlot';
import { track } from '@/lib/track';
import './nextSteps.css';

const KIND_LABEL: Record<RelatedLink['kind'], string> = { material: '建材', table: '早見表', tool: 'ツール', article: '記事' };

export default function NextSteps({ links, tool, post, note }: { links: RelatedLink[]; tool?: string; post?: string; note?: string }) {
  if (!links.length) return null;
  return (
    <section className="yy-next" aria-labelledby="yy-next-h">
      <h2 className="yy-sec yy-next__h" id="yy-next-h">
        <span className="yy-sec__no">—</span>
        <span className="yy-sec__title">この後に確認する資料</span>
      </h2>
      <ul className="yy-next__list">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} onClick={() => track(l.kind === 'tool' ? 'related_tool_click' : 'related_material_click', { from: tool ? 'calc' : 'lookup' })}>
              <span className="yy-next__kind">{KIND_LABEL[l.kind]}</span>
              <span className="yy-next__label">{l.label}</span>
              <span className="yy-next__note">{l.note}</span>
              <span className="yy-next__go" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="yy-next__disc">{note ?? '計算の条件に合う製品かどうかは、各メーカーの技術資料で確かめてください。このツールの結果は、特定の製品の適否を判定するものではありません。'}</p>
      <SponsorSlot slot={tool ? 'tool' : 'article'} tool={tool} post={post} layout="row" empty="none" />
    </section>
  );
}
