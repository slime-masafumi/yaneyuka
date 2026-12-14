'use client';
/**
 * 「広告掲載のご案内」への通常のリンク(/advertise/)。
 * いま開いている建材の分類・小分類は MainLayout が AdvertiseContext で渡す。
 * 建材テンプレート(mak_*.tsx)の見出し・掲載枠・空の分類の案内が、これ 1 つを使う。
 */
import React, { createContext, useContext } from 'react';
import Link from 'next/link';
import { advertiseHref, type AdvertiseTarget } from '@/lib/advertiseLink';

const AdvertiseContext = createContext<AdvertiseTarget>({});

export function AdvertiseContextProvider({ category, subcategory, children }: { category?: string; subcategory?: string; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ category, subcategory }), [category, subcategory]);
  return <AdvertiseContext.Provider value={value}>{children}</AdvertiseContext.Provider>;
}

/** いまの分類・小分類を引き継いだ /advertise/ の URL */
export function useAdvertiseHref(over: AdvertiseTarget = {}): string {
  const ctx = useContext(AdvertiseContext);
  return advertiseHref({ ...ctx, ...over });
}

type Props = AdvertiseTarget & {
  className?: string;
  children?: React.ReactNode;
  title?: string;
  'aria-label'?: string;
};

export default function AdvertiseLink({ category, subcategory, placement, className = 'yy-mk2-reg', children = 'メーカーの方へ:掲載のご案内', ...rest }: Props) {
  const over: AdvertiseTarget = {};
  if (category) over.category = category;
  if (subcategory) over.subcategory = subcategory;
  if (placement) over.placement = placement;
  const href = useAdvertiseHref(over);
  return (
    <Link href={href} className={className} {...rest}>
      {children}
    </Link>
  );
}
