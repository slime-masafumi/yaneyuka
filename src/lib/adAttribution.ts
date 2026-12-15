/**
 * 製品紹介ページへ来た経路を決める。広告の成果(広告を押して来た閲覧・資料への遷移)と、
 * 広告と関係のない閲覧(検索エンジン・サイト内検索・ほかのページから)を、レポートで分けるため。
 *
 * 経路(via)のきまり:
 *   ad          … 広告を押して、そのまま製品のページへ来た閲覧。広告のクリック 1 回につき 1 回だけ。
 *                 「そのまま」= 押してから 2 分以内に開き、検索エンジン・サイト内検索を経ていない
 *                 (別のタブで開いた場合を含む)。
 *                 そのページでの資料への遷移は、広告を押してから 30 分以内(ちょうど 30 分まで)のものだけ ad
 *   post-ad     … 広告に触れたあとの、別の閲覧や期限後の操作。広告の成果には入れない(レポートでは別の行)
 *                 - 広告を押して 30 分以内に、同じ製品のページを再読み込み・戻る / 進む・URL の直接入力で開き直した
 *                 - 広告を押したが移動をやめ、2 分を過ぎてから同じ製品のページを開いた
 *                 - 広告から来たページで、広告を押してから 30 分を超えて資料を開いた
 *   site-search … サイト内検索の結果から来た(広告を押したあとでも、新しい入口を優先する)
 *   search      … 検索エンジンから来た(同上)
 *   internal    … サイト内のほかのページから / direct … 参照元なし / other … ほかのサイトから
 *
 * 直した経緯:
 *   2026-12-15  30 分以内なら検索から来た再訪まで「広告から」に数えていた。開いたときに決めた経路を使い続け、
 *               30 分を過ぎて開いた資料まで広告の成果になっていた。
 *   2026-12-15 (2) 再監査: ①広告を押して移動をやめたあと、検索から同じ製品を開くと広告の成果になっていた
 *               (未使用の印が、検索より先に評価されていた)。②拒否 → 同じページのまま再同意すると、端末の印は消えても、
 *               メモリに残った判定で資料への遷移が広告の成果になっていた。③印が 1 件だけで、別の製品の広告を押すと
 *               前の印が消えていた(複数のタブ・複数の製品)。
 *
 * 端末に残す印(個人を識別する情報は入れない。クッキーの案内で「拒否」のあいだは残さず、拒否した瞬間に消す):
 *   localStorage   yy-ad-ref  … 押した広告の一覧(製品ごとに 1 件・最大 8 件)。広告の ID・企画 ID・製品 ID・時刻・使ったかどうか。
 *                               30 分を過ぎたら使わない(別のタブで開いた製品ページでも読めるよう、タブをまたぐ保存にしている)
 *   sessionStorage yy-nav-via … サイト内検索の結果から開いた行き先のパスと時刻。5 分・1 回だけ
 * 集計に送るのは経路の種類(via)と広告・企画の ID だけ。
 */
import type { Via } from './trackSpec';

export const AD_REF_KEY = 'yy-ad-ref';
export const NAV_VIA_KEY = 'yy-nav-via';
export const AD_REF_TTL_MS = 30 * 60_000;
/** 広告を押してから、これ以内に製品ページを開いた閲覧だけを「広告から」とする */
export const AD_ARRIVAL_MS = 2 * 60_000;
export const NAV_VIA_TTL_MS = 5 * 60_000;
const AD_REF_MAX = 8;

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
  let refHost = '';
  try {
    refHost = referrer ? new URL(referrer).hostname : '';
  } catch {
    refHost = '';
  }
  // 新しい入口がはっきりしているか。サイト内検索の印は、広告を押したあとのものだけを「新しい」とみなす
  // (検索結果のページに出ていた広告を押した場合などに、古い検索の印で広告の成果を消さない)
  const nav = navRef && norm(navRef.path) === norm(path) && within(now, navRef.t, NAV_VIA_TTL_MS) ? navRef : null;
  const fromSearch = Boolean(refHost && refHost !== host && SEARCH.test(refHost) && navType === 'navigate');
  // 1. 広告を押して、そのまま来た(その広告のクリックでは初めての閲覧・2 分以内・検索を経ていない)
  if (ad && !ad.used && navType === 'navigate' && within(now, ad.t, AD_ARRIVAL_MS) && !fromSearch && !(nav && nav.t > ad.t)) {
    return { via: 'ad', ad: ad.ad, campaign: ad.campaign, adAt: ad.t };
  }
  // 2. 新しい入口がはっきりしていれば、そちらにする(広告に触れたあとでも、広告の成果にしない)
  if (nav) return { via: 'site-search' };
  if (fromSearch) return { via: 'search' };
  // 3. 広告に触れてから 30 分以内の、別の閲覧(再読み込み・戻る・直接・移動をやめたあとの訪問)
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

/** 押した広告の一覧に 1 件足す(同じ製品の古い印は置き換える。期限切れは捨てる。最大 8 件)。保存する前の形を返す */
export function addAdRef(list: AdRef[], ref: AdRef, now: number): AdRef[] {
  return [...list.filter((r) => r.product !== ref.product && within(now, r.t, AD_REF_TTL_MS)), ref].slice(-AD_REF_MAX);
}

/** 経路から、広告に関する部分を外したもの(拒否したあとに使う) */
export function withoutAd(a: Attribution, fallback: Via): Attribution {
  return a.via === 'ad' || a.via === 'post-ad' ? { via: fallback } : a;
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
/** 保存してある印の一覧(以前の版は 1 件だけを入れていたので、その形も読む) */
function readAdRefs(): AdRef[] {
  const v = read<AdRef[] | AdRef>('local', AD_REF_KEY);
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return list.filter((r) => r && typeof r.product === 'string' && typeof r.t === 'number');
}

/** 広告を押した(行き先がサイト内の製品紹介ページのとき) */
export function rememberAdClick(ad: { id: string; campaignId: string; productId: string }) {
  if (!ad.productId || !allowed()) return;
  const now = Date.now();
  write('local', AD_REF_KEY, addAdRef(readAdRefs(), { ad: ad.id, campaign: ad.campaignId, product: ad.productId, t: now, used: false }, now));
}

/** サイト内検索の結果から開いた */
export function rememberSiteSearch(href: string) {
  if (href.startsWith('/') && allowed()) write('session', NAV_VIA_KEY, { path: href.split(/[?#]/)[0], t: Date.now() } satisfies NavRef);
}

/** サイトの中をリンクで移ったかどうかの手がかり(最初に開いたページのパスと、移った回数) */
const initialPath = typeof location !== 'undefined' ? location.pathname : '';
let routeChanges = 0;
let lastPath = '';
/**
 * いまのページ表示で決めた経路。同じページ表示のあいだは決め直さない(部品が組み直されても、閲覧を 2 回に数えない)。
 * fallback = 広告の印が無かったとしたときの経路(拒否されたら、こちらに差し替える)
 */
let decided: { path: string; product: string; result: Attribution; fallback: Via } | null = null;
/** パスが変わるたびに呼ぶ(同じパスで重ねて呼ばれても 1 回) */
export function noteRouteChange(path: string) {
  if (path === lastPath) return;
  lastPath = path;
  routeChanges++;
  if (decided && decided.path !== path) decided = null;
}

/**
 * 拒否を選んだとき:端末の印と、メモリに持っている判定の両方から、広告の接触を消す。
 * あとで同意に戻しても(同じページに居たままでも)、拒否の前の接触を広告の成果にしない。
 */
export function forgetAttribution() {
  write('local', AD_REF_KEY, null);
  write('session', NAV_VIA_KEY, null);
  if (decided) decided = { ...decided, result: withoutAd(decided.result, decided.fallback) };
}

// 拒否された瞬間に消す。この画面で選んだとき('yy-consent')と、ほかのタブで選んだとき(storage)
if (typeof window !== 'undefined') {
  const onChoice = () => {
    if (!allowed()) forgetAttribution();
  };
  window.addEventListener('yy-consent', onChoice);
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === 'consent:v1') onChoice();
  });
}

/** いまの製品ページの経路(ブラウザで呼ぶ)。1 回のページ表示につき 1 回だけ決める。使った印はここで「使用済み」にする */
export function attributionOf(product: string): Attribution {
  if (!allowed()) {
    forgetAttribution();
    return decided && decided.path === location.pathname && decided.product === product ? decided.result : { via: 'direct' };
  }
  if (decided && decided.path === location.pathname && decided.product === product) return decided.result;
  const refs = readAdRefs();
  const adRef = refs.find((r) => r.product === product) ?? null;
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
  const base = { product, path: location.pathname, navRef, referrer: spa ? location.origin : document.referrer, host: location.hostname, now: Date.now(), navType };
  const result = resolveVia({ ...base, adRef });
  const fallback = resolveVia({ ...base, adRef: null }).via;
  if (result.via === 'ad') write('local', AD_REF_KEY, refs.map((r) => (r.product === product ? { ...r, used: true } : r)));
  if (result.via === 'site-search') write('session', NAV_VIA_KEY, null);
  decided = { path: location.pathname, product, result, fallback };
  return result;
}
