/**
 * 製品紹介ページへ来た経路を決める。広告の成果(広告を押して来た閲覧・資料への遷移)と、
 * 広告と関係のない閲覧(検索エンジン・サイト内検索・ほかのページから)を、レポートで分けるため。
 *
 * 経路(via)のきまり(2026-12-15 に決め直した):
 *   ad          … 広告を押して、そのまま製品のページへ来た閲覧。広告のクリック 1 回につき 1 回だけ。
 *                 そのページでの資料への遷移は、広告を押してから 30 分以内(ちょうど 30 分まで)のものだけ ad
 *   post-ad     … 広告に触れたあとの、別の閲覧や期限後の操作。広告の成果には入れない(レポートでは別の行)
 *                 - 広告を押して 30 分以内に、同じ製品のページを再読み込み・戻る / 進む・別のタブ・URL の直接入力で開いた
 *                 - 広告から来たページで、広告を押してから 30 分を超えて資料を開いた
 *   site-search … サイト内検索の結果から来た(広告に触れたあとでも、新しい入口を優先する)
 *   search      … 検索エンジンから来た(同上)
 *   internal    … サイト内のほかのページから / direct … 参照元なし / other … ほかのサイトから
 *
 * 2026-12-15 まで: 30 分以内なら、サイト内検索や Google から来た再訪まで「広告から」に数えていた。
 * また、ページを開いたときに決めた経路を使い続けたので、30 分を過ぎて開いた資料まで広告の成果になっていた。
 *
 * 端末に残す印(個人を識別する情報は入れない。クッキーの案内で「拒否」のあいだは残さない):
 *   localStorage   yy-ad-ref  … 押した広告の ID・企画 ID・製品 ID・時刻・使ったかどうか。30 分を過ぎたら使わない
 *                               (別のタブで開いた製品ページでも読めるよう、タブをまたぐ保存にしている)
 *   sessionStorage yy-nav-via … サイト内検索の結果から開いた行き先のパスと時刻。5 分・1 回だけ
 * 集計に送るのは経路の種類(via)と広告・企画の ID だけ。
 */
import type { Via } from './trackSpec';

export const AD_REF_KEY = 'yy-ad-ref';
export const NAV_VIA_KEY = 'yy-nav-via';
export const AD_REF_TTL_MS = 30 * 60_000;
export const NAV_VIA_TTL_MS = 5 * 60_000;

export type AdRef = { ad: string; campaign: string; product: string; t: number; used?: boolean };
export type NavRef = { path: string; t: number };
/** adAt = 広告を押した時刻(ad・post-ad のとき) */
export type Attribution = { via: Via; ad?: string; campaign?: string; adAt?: number };
/** ページの開き方。navigate = リンクや URL から / reload = 再読み込み / back_forward = 戻る・進む */
export type NavType = 'navigate' | 'reload' | 'back_forward';

const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|yahoo\.co\.jp|yahoo\.com|duckduckgo\.com|ecosia\.org|baidu\.com|naver\.com)$/;
const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);
const within = (now: number, t: number, ttl: number) => now - t >= 0 && now - t <= ttl;

/**
 * 経路を決める(時計・保存先・参照元は引数で受ける。テストが実物なしで確かめる)。
 * referrer は「このページへ来る直前のページ」。サイトの中をリンクで移ったときは、呼ぶ側がサイト内の URL を渡す
 * (document.referrer は最初に開いたときのままなので、そのまま使うと、サイト内の移動まで検索エンジンから来たことになる)。
 */
export function resolveVia(input: { product: string; path: string; adRef: AdRef | null; navRef: NavRef | null; referrer: string; host: string; now: number; navType?: NavType }): Attribution {
  const { product, path, adRef, navRef, referrer, host, now, navType = 'navigate' } = input;
  const ad = adRef && adRef.product === product && within(now, adRef.t, AD_REF_TTL_MS) ? adRef : null;
  // 1. 広告を押して、そのまま来た(その広告のクリックでは初めての閲覧)
  if (ad && !ad.used && navType === 'navigate') return { via: 'ad', ad: ad.ad, campaign: ad.campaign, adAt: ad.t };
  // 2. 新しい入口がはっきりしていれば、そちらを優先する(広告に触れたあとでも、広告の成果にしない)
  if (navRef && norm(navRef.path) === norm(path) && within(now, navRef.t, NAV_VIA_TTL_MS)) return { via: 'site-search' };
  let refHost = '';
  try {
    refHost = referrer ? new URL(referrer).hostname : '';
  } catch {
    refHost = '';
  }
  if (refHost && refHost !== host && SEARCH.test(refHost) && navType === 'navigate') return { via: 'search' };
  // 3. 広告に触れてから 30 分以内の、別の閲覧(再読み込み・戻る・別のタブ・直接)
  if (ad) return { via: 'post-ad', ad: ad.ad, campaign: ad.campaign, adAt: ad.t };
  if (!refHost) return { via: 'direct' };
  if (refHost === host) return { via: 'internal' };
  if (SEARCH.test(refHost)) return { via: 'search' };
  return { via: 'other' };
}

/**
 * 資料を開いた時点の経路。ページを開いたときの経路をそのまま使わず、押した時刻でもう一度確かめる。
 * 広告から来たページでも、広告を押してから 30 分を超えた操作は広告の成果にしない(post-ad)。
 */
export function actionVia(view: Attribution, now: number): Attribution {
  if (view.via === 'ad' && !(view.adAt !== undefined && within(now, view.adAt, AD_REF_TTL_MS))) return { ...view, via: 'post-ad' };
  return view;
}

/* ───────── ブラウザ側 ───────── */

/** クッキーの案内で「拒否」を選んでいるあいだは、広告の印を残さない・使わない */
function allowed(): boolean {
  try {
    return JSON.parse(localStorage.getItem('consent:v1') || 'null')?.status !== 'deny';
  } catch {
    return true;
  }
}
const read = <T,>(store: 'local' | 'session', key: string): T | null => {
  try {
    return JSON.parse((store === 'local' ? localStorage : sessionStorage).getItem(key) || 'null') as T | null;
  } catch {
    return null;
  }
};
const write = (store: 'local' | 'session', key: string, value: unknown) => {
  try {
    const s = store === 'local' ? localStorage : sessionStorage;
    if (value === null) s.removeItem(key);
    else s.setItem(key, JSON.stringify(value));
  } catch {
    /* 保存できない端末では、経路は参照元だけで決まる */
  }
};

/** 広告を押した(行き先がサイト内の製品紹介ページのとき) */
export function rememberAdClick(ad: { id: string; campaignId: string; productId: string }) {
  if (ad.productId && allowed()) write('local', AD_REF_KEY, { ad: ad.id, campaign: ad.campaignId, product: ad.productId, t: Date.now(), used: false } satisfies AdRef);
}

/** サイト内検索の結果から開いた */
export function rememberSiteSearch(href: string) {
  if (href.startsWith('/') && allowed()) write('session', NAV_VIA_KEY, { path: href.split(/[?#]/)[0], t: Date.now() } satisfies NavRef);
}

/** 拒否を選んだとき:残っている印を消す(あとで同意に戻しても、拒否のあいだ・その前の接触を広告の成果にしない) */
export function forgetAttribution() {
  write('local', AD_REF_KEY, null);
  write('session', NAV_VIA_KEY, null);
}

/** サイトの中をリンクで移ったかどうかの手がかり(最初に開いたページのパスと、移った回数) */
const initialPath = typeof location !== 'undefined' ? location.pathname : '';
let routeChanges = 0;
let lastPath = '';
/** いまのページ表示で決めた経路。同じページ表示のあいだは決め直さない(部品が組み直されても、閲覧を 2 回に数えない) */
let decided: { path: string; product: string; result: Attribution } | null = null;
/** パスが変わるたびに呼ぶ(同じパスで重ねて呼ばれても 1 回) */
export function noteRouteChange(path: string) {
  if (path === lastPath) return;
  lastPath = path;
  routeChanges++;
  if (decided && decided.path !== path) decided = null;
}

/** いまの製品ページの経路(ブラウザで呼ぶ)。1 回のページ表示につき 1 回だけ決める。使った印はここで「使用済み」にする */
export function attributionOf(product: string): Attribution {
  if (decided && decided.path === location.pathname && decided.product === product && allowed()) return decided.result;
  const result = decide(product);
  decided = { path: location.pathname, product, result };
  return result;
}
function decide(product: string): Attribution {
  if (!allowed()) {
    forgetAttribution();
    return { via: 'direct' };
  }
  const adRef = read<AdRef>('local', AD_REF_KEY);
  const navRef = read<NavRef>('session', NAV_VIA_KEY);
  // 最初に開いたページと違うパスに居る、または 2 回以上移っている = サイトの中をリンクで移って来た
  const spa = location.pathname !== initialPath || routeChanges > 1;
  let navType: NavType = 'navigate';
  if (!spa) {
    try {
      const t = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
      if (t === 'reload' || t === 'back_forward') navType = t;
    } catch {
      /* 分からなければ navigate */
    }
  }
  const a = resolveVia({ product, path: location.pathname, adRef, navRef, referrer: spa ? location.origin : document.referrer, host: location.hostname, now: Date.now(), navType });
  if (a.via === 'ad' && adRef) write('local', AD_REF_KEY, { ...adRef, used: true });
  if (a.via === 'site-search') write('session', NAV_VIA_KEY, null);
  return a;
}
