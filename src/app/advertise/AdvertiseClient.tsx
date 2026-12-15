'use client';
/** /advertise/ の、ブラウザで動く部分(掲載見本の表示と閲覧の集計)。本文はサーバーで組む(page.tsx) */
import { AD_SIDE_MIN_WIDTH } from '@/lib/ads';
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
          <span>PC(幅 {AD_SIDE_MIN_WIDTH}px 以上)</span>建材ページの協賛枠(メーカー比較表の横)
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
          <span>狭いノート PC・タブレット・スマートフォン(幅 {AD_SIDE_MIN_WIDTH - 1}px 以下)</span>比較表・解説・計算結果の後ろ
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

/**
 * URL の #contact などで開いたとき、その節の見出しを画面の上に合わせる。
 *
 * 建材ページの「掲載のご案内」は /advertise/?category=…#contact を開く。ブラウザと Next.js は開いた瞬間に 1 回だけ
 * その位置へ送るが、そのあとで上の写真や掲載見本が組み上がってページの高さが変わるので、フォームの途中に着地していた
 * (390px 幅で、必須の「ご相談の内容」が画面の上 455px に隠れ、連絡先の欄から見えていた。2026-12-15)。
 * 高さが落ち着くまで(最長 3 秒)見出しに合わせ直す。利用者が触った(スクロール・タップ・入力)時点でやめる。
 */
export function HashScroll({ id }: { id: string }) {
  useEffect(() => {
    const target = () => (location.hash === `#${id}` ? document.getElementById(id) : null);
    let ro: ResizeObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    const stop = () => {
      ro?.disconnect();
      ro = null;
      if (timer) clearTimeout(timer);
      EVENTS.forEach((e) => window.removeEventListener(e, stop, true));
    };
    const start = () => {
      stop();
      const el = target();
      if (!el) return;
      const go = () => target()?.scrollIntoView({ block: 'start' });
      go();
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(go);
        ro.observe(document.body);
        const main = document.getElementById('yy-main-scroll');
        if (main) ro.observe(main);
      }
      timer = setTimeout(stop, 3000);
      EVENTS.forEach((e) => window.addEventListener(e, stop, { capture: true, passive: true }));
    };
    start();
    // ページ内の「掲載について相談する」など(同じページでハッシュだけ変わる)
    window.addEventListener('hashchange', start);
    return () => {
      stop();
      window.removeEventListener('hashchange', start);
    };
  }, [id]);
  return null;
}
