'use client';
/**
 * 利用状況の集計を送る(ブラウザ側)。仕様は src/lib/trackSpec.ts。
 *
 *   track('maker_catalog_click', { maker: 'm-1a2b3c', category: 'exterior-wall', sub: 'alc' })
 *
 * - 送るのは出来事の名前とサイトが決めた ID だけ。個人情報・自由入力の文字は trackSpec の cleanParams で落ちる
 * - 数えない: localhost・プレビュー(yaneyuka.com 以外)、管理者として一度ログインした端末、
 *   背面のタブでの表示、各アプリの法的文書・サポートのページ
 * - まとめて送る: 出来事をためて 5 秒ごと、またはページを離れるときに 1 回。広告が出るたびに通信しない
 * - 同じ出来事の重複: once を付けると、同じページ表示の間は 1 回だけ数える
 *
 * クッキーの案内で「拒否」を選んだ人のぶんは送らない。
 *   - 拒否を選んだ瞬間に、まだ送っていない出来事(送信待ち)を捨てる
 *   - 送る直前にも、もう一度確かめる(別のタブで拒否された場合など)
 *   - 選ぶ前(案内が出ているあいだ)は数える。拒否を選んだ時点で、その後は数えない(プライバシーポリシー 6 と同じ説明)
 * 2026-12-14 まで: 拒否する前にためた広告の表示が、拒否したあとの送信に残っていた。
 */
import { cleanParams, isTrackEvent, isUntrackedPath, screenIdOf, type TrackEvent, type TrackParams } from './trackSpec';

type Item = { e: TrackEvent; p: TrackParams };

const SKIP_KEY = 'yy-visit-skip';
const queue: Item[] = [];
const seen = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let hooked = false;
let pageKey = '';

/** 手元で動きを確かめるとき: localStorage に yy-track-debug=1 を入れると、送らずに window.__yyTrack にためる */
function debugSink(): Item[] | null {
  try {
    if (localStorage.getItem('yy-track-debug') !== '1') return null;
  } catch {
    return null;
  }
  const w = window as unknown as { __yyTrack?: Item[] };
  w.__yyTrack ||= [];
  return w.__yyTrack;
}

function enabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (isUntrackedPath(location.pathname)) return false;
  try {
    if (localStorage.getItem(SKIP_KEY)) return false;
    if (JSON.parse(localStorage.getItem('consent:v1') || 'null')?.status === 'deny') return false;
  } catch {
    /* 読めなければ数える */
  }
  return true;
}

/** 送信待ちを捨てる(拒否を選んだとき・数えない端末になったとき) */
export function dropQueue() {
  queue.length = 0;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

// クッキーの案内で選んだ瞬間(CookieConsent が 'yy-consent' を出す)。拒否なら送信待ちを捨てる。
// ほかのタブで選んだ場合は storage イベントで届く
if (typeof window !== 'undefined') {
  const onChoice = () => {
    if (enabled()) return;
    dropQueue();
    // 拒否したら、広告を押した印・サイト内検索の印も消す(src/lib/adAttribution.ts。あとで同意に戻しても、前の接触を広告の成果にしない)
    try {
      if (JSON.parse(localStorage.getItem('consent:v1') || 'null')?.status === 'deny') {
        localStorage.removeItem('yy-ad-ref');
        sessionStorage.removeItem('yy-nav-via');
      }
    } catch {
      /* 消せなくても、拒否のあいだは使わない */
    }
  };
  window.addEventListener('yy-consent', onChoice);
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === 'consent:v1' || e.key === SKIP_KEY) onChoice();
  });
}

function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  // 送る直前にもう一度確かめる。ためたあとで拒否された・管理者の端末になった・数えないページへ移った場合は送らない
  if (!enabled()) {
    dropQueue();
    return;
  }
  if (!queue.length) return;
  const events = queue.splice(0, queue.length);
  const sink = debugSink();
  if (sink) {
    sink.push(...events);
    return;
  }
  // 本番のドメイン以外(localhost・プレビュー)からは送らない。エミュレーターでの確認(npm run dev:emu)のときだけ、エミュレーターの DB へ送る
  if (location.hostname !== 'yaneyuka.com' && process.env.NEXT_PUBLIC_USE_EMULATORS !== '1') return;
  const body = JSON.stringify({ events });
  try {
    if (navigator.sendBeacon?.('/api/track/', new Blob([body], { type: 'application/json' }))) return;
  } catch {
    /* 下の fetch へ */
  }
  fetch('/api/track/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

/** いまの画面の ID(トップから開いた設計ツールと /calc/ の単体ページを同じ ID にする) */
export const currentScreen = () => (typeof window === 'undefined' ? 'other' : screenIdOf(location.pathname, location.search));

export function track(event: TrackEvent, params: TrackParams = {}, opts: { once?: boolean } = {}) {
  if (!isTrackEvent(event) || !enabled()) return;
  const p = cleanParams({ screen: currentScreen(), ...params });
  // ページ(画面)が変わったら「もう数えた」の印を捨てる
  const nowPage = `${location.pathname}${location.search}`;
  if (nowPage !== pageKey) {
    pageKey = nowPage;
    seen.clear();
  }
  if (opts.once) {
    const k = `${event}|${JSON.stringify(p)}`;
    if (seen.has(k)) return;
    seen.add(k);
  }
  queue.push({ e: event, p });
  if (!hooked) {
    hooked = true;
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(flush, 5000);
}
