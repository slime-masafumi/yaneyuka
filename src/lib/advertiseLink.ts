/**
 * 広告掲載のご案内(/advertise/)への URL。
 * 元のページの分類・小分類・掲載位置をクエリで引き継ぐ(別タブ・再読み込み・URL のコピーでも同じ画面になる)。
 *
 *   /advertise/?category=exterior-wall&subcategory=alc&placement=sidebar
 *
 * category は画面台帳の ID(exterior-wall)、subcategory は URL の slug(alc / metal-roof)。
 * 2026-12 まで: リンクは href="/register"(404)で、MainLayout が「掲載希望はコチラ」という文字を見て
 * クリックを横取りし、URL を変えずにフォームへ切り替えていた。
 */
import { CATEGORY_SUBCATEGORIES, subSlug } from './materialCategories';

export type AdvertiseTarget = {
  /** 画面 ID(roof / exterior-wall …、または calc / lookup / new-products) */
  category?: string;
  /** 小分類の ID(makers.json・MainLayout が持つ値)。URL には slug に直して入れる */
  subcategory?: string;
  /** 掲載位置(src/components/content/ContactForms.tsx の PLACEMENT_LABEL のキー) */
  placement?: string;
};

export const ADVERTISE_PATH = '/advertise/';
export const CORRECTION_PATH = '/advertise/correction/';

export function advertiseHref({ category, subcategory, placement }: AdvertiseTarget = {}): string {
  const q = new URLSearchParams();
  if (category) q.set('category', category);
  if (category && subcategory && CATEGORY_SUBCATEGORIES[category]?.includes(subcategory)) q.set('subcategory', subSlug(category, subcategory));
  if (placement) q.set('placement', placement);
  const s = q.toString();
  return s ? `${ADVERTISE_PATH}?${s}#contact` : ADVERTISE_PATH;
}

export type CorrectionTarget = AdvertiseTarget & {
  maker: string;
  /** makers.json の欄(products / catalog / cad / sample / office / contact) */
  resource?: string;
  url?: string;
  /** broken = リンク切れの報告として開く */
  reason?: 'broken';
};

/** 掲載情報の訂正・追加(/advertise/correction/)。メーカー名・分類・対象の資料を引き継ぐ */
export function correctionHref({ maker, category, subcategory, resource, url, reason }: CorrectionTarget): string {
  const q = new URLSearchParams({ maker });
  if (category) q.set('category', category);
  if (category && subcategory && CATEGORY_SUBCATEGORIES[category]?.includes(subcategory)) q.set('subcategory', subSlug(category, subcategory));
  if (resource) q.set('resource', resource);
  if (url && /^https?:\/\//.test(url)) q.set('url', url);
  if (reason) q.set('reason', reason);
  return `${CORRECTION_PATH}?${q.toString()}`;
}
