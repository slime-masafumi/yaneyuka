'use client';
import React, { useEffect } from 'react';
import { track } from '@/lib/track';
import type { ProductDoc } from '@/data/products';
import { attributionOf, type Attribution } from '@/lib/adAttribution';

/** いま開いている製品ページへ来た経路(ページを開いたときに 1 回決め、そのページでの資料への遷移にも同じ経路を付ける) */
const attribution = new Map<string, Attribution>();
function viaOf(product: string): Attribution {
  let a = attribution.get(product);
  if (!a) {
    a = attributionOf(product);
    attribution.set(product, a);
  }
  return a;
}

/** 製品紹介ページを開いたことを 1 回数える(掲載見本は数えない) */
export function ProductViewTracker({ product, sample }: { product: string; sample: boolean }) {
  useEffect(() => {
    if (sample) return;
    // ページを開くたびに経路を決め直す(広告から来た閲覧と、検索などから来た閲覧を分ける。src/lib/adAttribution.ts)
    attribution.delete(product);
    track('product_view', { product, ...viaOf(product) }, { once: true });
  }, [product, sample]);
  return null;
}

const EVENT = { catalog: 'maker_catalog_click', cad: 'maker_cad_click', bim: 'maker_cad_click', sample: 'maker_sample_click', contact: 'maker_contact_click' } as const;
const RESOURCE = { catalog: 'catalog', cad: 'cad', bim: 'cad', spec: 'detail', manual: 'detail', tech: 'detail', sample: 'sample', contact: 'contact', site: 'site' } as const;

/** 公式資料へのリンク。資料の種類ごとに遷移を数える。掲載見本はリンクにしない */
export function ProductDocLink({ product, kind, url, sample, sponsored, children }: { product: string; kind: ProductDoc['kind']; url: string; sample: boolean; sponsored: boolean; children: React.ReactNode }) {
  if (!url || sample) {
    return (
      <span className="yy-prod__doc is-sample">
        {children}
        <span className="yy-prod__docgo">見本のためリンクはありません</span>
      </span>
    );
  }
  const onClick = () => track(EVENT[kind as keyof typeof EVENT] ?? 'maker_product_click', { product, resource: RESOURCE[kind], ...viaOf(product) });
  return (
    <a className="yy-prod__doc" href={url} target="_blank" rel={`${sponsored ? 'sponsored ' : ''}noopener noreferrer`} onClick={onClick} onAuxClick={onClick}>
      {children}
      <span className="yy-prod__docgo">
        メーカーのサイトで開く <span aria-hidden="true">↗</span>
      </span>
    </a>
  );
}
