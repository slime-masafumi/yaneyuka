// 媒体資料・媒体概要・レポート見本(A4 の紙面)で共通に使う部品。
// ⚠️ 紙の下の帯は <footer> を使わない。globals.css の印刷用の指定が footer を消すので、印刷すると版・連絡先が出なかった(2026-12-15)。
import React from 'react';

export const MAIL = 'info@yaneyuka.com';
export const SITE = 'https://yaneyuka.com';
/** 文字のまま読める URL を、PDF でも押せるリンクにする */
export function Url({ href, children }: { href: string; children?: React.ReactNode }) {
  return <a href={href}>{children ?? href.replace(/^mailto:/, '')}</a>;
}

/** 紙の下の帯(運営会社・連絡先・版・ページ番号) */
export function SheetFoot({ edition, page, total, note }: { edition: string; page?: number; total?: number; note?: string }) {
  return (
    <div className="yy-mkit__foot">
      <span>
        合同会社slime — <Url href={`mailto:${MAIL}`} /> — <Url href={`${SITE}/advertise/`}>yaneyuka.com/advertise</Url>
      </span>
      <span>
        {note ? `${note} · ` : ''}
        {edition} 版{page ? ` · ${page} / ${total}` : ''}
      </span>
    </div>
  );
}

export type Shot = { src: string; w: number; h: number; marks: { n: number; label: string; x: number; y: number; w: number; h: number }[] };

/**
 * 実際の画面の写真に、番号の付いた細い枠を重ねる(位置は scripts/make-media-kit-assets.mjs が測って src/data/mediaKitShots.json に書く)。
 * 写真が未作成(src が空)のあいだは何も出さない。
 */
export function ShotFigure({ shot, alt, caption, className }: { shot: Shot; alt: string; caption?: React.ReactNode; className?: string }) {
  if (!shot.src) return null;
  return (
    <figure className={`yy-mkit__shot${className ? ` ${className}` : ''}`}>
      <div className="yy-mkit__shotimg">
        {/* eslint-disable-next-line @next/next/no-img-element -- 印刷・PDF にそのまま入れる */}
        <img src={shot.src} alt={alt} width={shot.w} height={shot.h} />
        {shot.marks.map((m) => (
          <span key={m.n} className="yy-mkit__mark" style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }} aria-hidden="true">
            <b>{m.n}</b>
          </span>
        ))}
      </div>
      {(caption || shot.marks.length > 0) && (
        <figcaption>
          {shot.marks.map((m) => (
            <span key={m.n}>
              <b>{m.n}</b>
              {m.label}
            </span>
          ))}
          {caption && <em>{caption}</em>}
        </figcaption>
      )}
    </figure>
  );
}
