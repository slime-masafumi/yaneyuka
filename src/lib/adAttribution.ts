/**
 * 製品紹介ページへ来た経路を決める。広告の成果(広告を押して来た閲覧・資料への遷移)と、
 * 広告と関係のない閲覧(検索エンジン・サイト内検索・ほかのページから)を、レポートで分けるため。
 *
 * 2026-12-14 まで: 製品ページの閲覧と資料への遷移を、経路を見ずに全部その製品の数として合算していた。
 * 自然検索で来た人や、別の企画の広告から来た人のぶんまで、その広告の成果に見えた。
 *
 * 端末に残すのは sessionStorage の小さな印だけ(タブを閉じると消える)。
 *   yy-ad-ref   … 押した広告の ID・企画 ID・製品 ID・時刻。30 分のあいだ、その製品のページでだけ使う
 *   yy-nav-via  … サイト内検索の結果から開いた行き先のパスと時刻。5 分のあいだ、そのパスでだけ使う
 * 個人を識別する情報は入れない。集計に送るのは経路の種類(via)と広告・企画の ID だけ。
 */
import type { Via } from './trackSpec';

export const AD_REF_KEY = 'yy-ad-ref';
export const NAV_VIA_KEY = 'yy-nav-via';
export const AD_REF_TTL_MS = 30 * 60_000;
export const NAV_VIA_TTL_MS = 5 * 60_000;

export type AdRef = { ad: string; campaign: string; product: string; t: number };
export type NavRef = { path: string; t: number };
export type Attribution = { via: Via; ad?: string; campaign?: string };

const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|yahoo\.co\.jp|yahoo\.com|duckduckgo\.com|ecosia\.org|baidu\.com|naver\.com)$/;
const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);

/** 経路を決める(時計・保存先・参照元は引数で受ける。テストが実物なしで確かめる) */
export function resolveVia(input: { product: string; path: string; adRef: AdRef | null; navRef: NavRef | null; referrer: string; host: string; now: number }): Attribution {
  const { product, path, adRef, navRef, referrer, host, now } = input;
  // 当サイトの広告を押して、その製品のページへ来た(30 分以内)
  if (adRef && adRef.product === product && now - adRef.t >= 0 && now - adRef.t <= AD_REF_TTL_MS) return { via: 'ad', ad: adRef.ad, campaign: adRef.campaign };
  if (navRef && norm(navRef.path) === norm(path) && now - navRef.t >= 0 && now - navRef.t <= NAV_VIA_TTL_MS) return { via: 'site-search' };
  let refHost = '';
  try {
    refHost = referrer ? new URL(referrer).hostname : '';
  } catch {
    refHost = '';
  }
  if (!refHost) return { via: 'direct' };
  if (refHost === host) return { via: 'internal' };
  if (SEARCH.test(refHost)) return { via: 'search' };
  return { via: 'other' };
}

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null') as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 保存できない端末では、経路は参照元だけで決まる */
  }
};

/** 広告を押した(行き先がサイト内の製品紹介ページのとき) */
export function rememberAdClick(ad: { id: string; campaignId: string; productId: string }) {
  if (ad.productId) write(AD_REF_KEY, { ad: ad.id, campaign: ad.campaignId, product: ad.productId, t: Date.now() } satisfies AdRef);
}

/** サイト内検索の結果から開いた */
export function rememberSiteSearch(href: string) {
  if (href.startsWith('/')) write(NAV_VIA_KEY, { path: href.split(/[?#]/)[0], t: Date.now() } satisfies NavRef);
}

/** いまの製品ページの経路(ブラウザで呼ぶ) */
export function attributionOf(product: string): Attribution {
  return resolveVia({ product, path: location.pathname, adRef: read<AdRef>(AD_REF_KEY), navRef: read<NavRef>(NAV_VIA_KEY), referrer: document.referrer, host: location.hostname, now: Date.now() });
}
