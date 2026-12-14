'use client';
import React, { useEffect } from 'react';
import { track } from '@/lib/track';
import type { ProductDoc } from '@/data/products';
import { actionVia, attributionOf, type Attribution } from '@/lib/adAttribution';

/**
 * いま開いている製品ページへ来た経路(ページを開いたときに 1 回決める)。
 * 資料を開いたときは、この経路をそのまま使わず、押した時刻でもう一度確かめる(actionVia)。
 * 広告から来たページでも、広告を押してから 30 分を超えた操作は広告の成果にしない。
 */
const viaOf = (product: string): Attribution => attributionOf(product);

/** 製品紹介ページを開いたことを 1 回数える(掲載見本は数えない) */
export function ProductViewTracker({ product, sample }: { product: string; sample: boolean }) {
  useEffect(() => {
    if (sample) return;
    // 経路は 1 回のページ表示につき 1 回だけ決まる(src/lib/adAttribution.ts。ページを移れば決め直す)
    const { via, ad, campaign } = viaOf(product);
    track('product_view', { product, via, ...(ad ? { ad, campaign } : {}) }, { once: true });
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
  // 数えるのは、左クリック・Enter(click)と中クリック。右クリックは数えない
  const onClick = () => {
    const { via, ad, campaign } = actionVia(viaOf(product), Date.now());
    track(EVENT[kind as keyof typeof EVENT] ?? 'maker_product_click', { product, resource: RESOURCE[kind], via, ...(ad ? { ad, campaign } : {}) });
  };
  return (
    <a className="yy-prod__doc" href={url} target="_blank" rel={`${sponsored ? 'sponsored ' : ''}noopener noreferrer`} onClick={onClick} onAuxClick={(e) => e.button === 1 && onClick()}>
      {children}
      <span className="yy-prod__docgo">
        メーカーのサイトで開く <span aria-hidden="true">↗</span>
      </span>
    </a>
  );
}
