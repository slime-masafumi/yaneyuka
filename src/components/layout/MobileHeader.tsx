'use client';
/**
 * 1024px 未満の上部(左カラムが出ない幅)。ロゴ / 検索 / メニュー。2026-12
 * それまでスマホには情報ページ 15 本の横スクロールだけが出ていて、ロゴもサイト内検索も
 * 建材・計算ツール・調べものへの入口も、最初の画面に無かった。
 * 情報ページ 15 本の横並び(Navigation)と下のバー(UserpageBottomBar)はそのまま残している。
 */
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FiMenu, FiSearch, FiX } from 'react-icons/fi';
import SiteSearch from '@/components/SiteSearch';
import { TOP_NAV_SCREENS, screenPath } from '@/lib/siteScreens';
import './mobileHeader.css';

const MAIN: { href: string; label: string; note: string }[] = [
  { href: '/materials/', label: '建材を探す', note: '16 分類・メーカー比較' },
  { href: '/calc/', label: '設計ツール', note: '計算・検討' },
  { href: '/lookup/', label: '建築の調べもの', note: '記事・早見表' },
  { href: '/landscape-cad/', label: 'CAD・添景', note: '素材' },
];

export default function MobileHeader({ onMenuClick }: { onMenuClick?: (menu: string) => void }) {
  const pathname = usePathname();
  const [panel, setPanel] = useState<'search' | 'menu' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // ページを移ったら閉じる
  useEffect(() => setPanel(null), [pathname]);
  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null);
    document.addEventListener('keydown', onKey);
    if (panel === 'menu') menuRef.current?.querySelector<HTMLElement>('a,button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [panel]);

  return (
    <div className="yy-mhead lg:hidden">
      <div className="yy-mhead__bar">
        <Link href="/" className="yy-mhead__logo" aria-label="yaneyuka ホーム">
          yaneyuka
        </Link>
        <button type="button" className="yy-mhead__btn" aria-expanded={panel === 'search'} aria-controls="yy-mhead-search" onClick={() => setPanel(panel === 'search' ? null : 'search')}>
          <FiSearch aria-hidden="true" />
          <span>検索</span>
        </button>
        <button type="button" className="yy-mhead__btn" aria-expanded={panel === 'menu'} aria-controls="yy-mhead-menu" onClick={() => setPanel(panel === 'menu' ? null : 'menu')}>
          {panel === 'menu' ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
          <span>メニュー</span>
        </button>
      </div>
      <div id="yy-mhead-search" className="yy-mhead__search" hidden={panel !== 'search'}>
        {panel === 'search' && <SiteSearch variant="hero" placeholder="メーカー名・建材・計算ツール" id="yy-mhead-search-input" />}
      </div>
      <div id="yy-mhead-menu" className="yy-mhead__menu" hidden={panel !== 'menu'} ref={menuRef}>
        <ul className="yy-mhead__main">
          {MAIN.map((m) => (
            <li key={m.href}>
              <Link href={m.href}>
                <b>{m.label}</b>
                <span>{m.note}</span>
              </Link>
            </li>
          ))}
        </ul>
        <ul className="yy-mhead__sub">
          {TOP_NAV_SCREENS.map((s) => (
            <li key={s.id}>
              <Link href={`${screenPath(s.id)}/`}>{s.label}</Link>
            </li>
          ))}
        </ul>
        <ul className="yy-mhead__foot">
          <li>
            <Link href="/advertise/">メーカーの方へ(広告掲載のご案内)</Link>
          </li>
          <li>
            <Link href="/advertise/correction/">掲載情報の訂正・追加</Link>
          </li>
          <li>
            <button type="button" onClick={() => { setPanel(null); onMenuClick?.('feedback'); }}>
              お問い合わせ
            </button>
          </li>
          <li>
            <Link href="/about/">運営者情報</Link>
          </li>
        </ul>
      </div>
    </div>
  );
}
