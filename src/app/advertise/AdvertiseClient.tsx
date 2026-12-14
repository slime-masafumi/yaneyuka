'use client';
/** /advertise/ の、ブラウザで動く部分(掲載見本の表示と閲覧の集計)。本文はサーバーで組む(page.tsx) */
import React, { useEffect, useRef } from 'react';
import { SponsoredProduct, AdvertiseCTA } from '@/components/ads/SponsorSlot';
import { SAMPLE_ADS } from '@/data/adSamples';
import { track } from '@/lib/track';

/** ページを開いたことを 1 回数える */
export function AdvertiseViewTracker({ event = 'advertise_view' as const }: { event?: 'advertise_view' }) {
  useEffect(() => {
    track(event, {}, { once: true });
  }, [event]);
  return null;
}

/** 掲載見本。PC の表示とスマートフォンの表示を並べる。見本は架空の製品(集計しない) */
export function AdvertiseExamples() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          track('advertise_example_view', {}, { once: true });
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const ad = SAMPLE_ADS[0];
  return (
    <div className="yy-adv-ex" ref={ref}>
      <figure className="yy-adv-ex__pc">
        <figcaption>
          <span>PC</span>建材ページの協賛枠(メーカー比較表の横)
        </figcaption>
        <div className="yy-adv-ex__frame">
          <div className="yy-adv-ex__col">
            <SponsoredProduct ad={ad} slot="sidebar" layout="card" />
          </div>
          <div className="yy-adv-ex__table" aria-hidden="true">
            <p>ALC — メーカー比較</p>
            {['メーカー A', 'メーカー B', 'メーカー C', 'メーカー D'].map((n) => (
              <div key={n}>
                <b>{n}</b>
                <i>商品</i>
                <i>カタログ</i>
                <i>CAD</i>
              </div>
            ))}
            <small>通常掲載(無料)。並び順は広告と無関係です</small>
          </div>
        </div>
      </figure>
      <figure className="yy-adv-ex__sp">
        <figcaption>
          <span>スマートフォン</span>比較表・解説・計算結果の後ろ
        </figcaption>
        <div className="yy-adv-ex__phone">
          <SponsoredProduct ad={ad} slot="tool" layout="row" />
        </div>
      </figure>
      <figure className="yy-adv-ex__none">
        <figcaption>
          <span>広告が無いとき</span>控えめな掲載の案内だけを出します
        </figcaption>
        <div className="yy-adv-ex__phone">
          <AdvertiseCTA slot="related" category="exterior-wall" subcategory="alc" variant="line" />
        </div>
      </figure>
    </div>
  );
}
