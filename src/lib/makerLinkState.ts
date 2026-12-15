/**
 * 建材メーカーの外部リンクの状態。表・絞り込み・件数・資料箱・問い合わせ支援が同じ判定を使う。
 *
 *   verified        … 人が開いて、資料の種類まで合っていることを確かめた(src/data/maker-link-review.json)
 *   available       … 自動検査で異常なし(人は未確認)
 *   login_required  … 会員登録・ログインが要るページ(人が確かめた)
 *   needs_review    … 自動検査で 403・429・5xx など。切れているとは限らないので「確認中」
 *   unreachable     … つながらなかった(タイムアウト・DNS・証明書)。「確認中」
 *   broken          … 404・410 が続いた。「要更新」
 *   none            … リンクを載せていない
 *
 * 自動検査の結果は src/data/broken-maker-links.json(scripts/check-maker-links.mjs が週次で書く)。
 * 自動検査の日と、人が確かめた日は別に持つ。
 */
import report from '@/data/broken-maker-links.json';
import review from '@/data/maker-link-review.json';

export type LinkState = 'verified' | 'available' | 'login_required' | 'needs_review' | 'unreachable' | 'broken' | 'none';

type Entry = { url: string; status?: number; fallback?: string; reason?: string; final?: string; fails?: number };
type Report = { generatedAt?: string; broken?: Entry[]; unreachable?: Entry[]; error?: Entry[]; redirectedToTop?: Entry[] };
const R = report as Report;
const REVIEW = review as { verified: Record<string, string>; loginRequired: Record<string, string>; profilePages?: Record<string, string> };

/** 営業所の欄に入れているが、中身は営業所の一覧ではなく会社概要・所在地のページ(人が確かめたもの)。表では「所在地」と出す */
export const isProfilePage = (url?: string): boolean => Boolean(url && REVIEW.profilePages?.[url]);

const index = (list: Entry[] | undefined) => new Map((list ?? []).map((e) => [e.url, e]));
const BROKEN = index(R.broken);
const UNREACHABLE = index(R.unreachable);
const ERROR = index(R.error);
/** 開けるが会社のトップへ転送された(元のページは無くなっている可能性が高い) */
const TO_TOP = index(R.redirectedToTop);

/** 自動検査の日(YYYY-MM-DD) */
export const LINK_CHECKED_AT = String(R.generatedAt || '');

const isUsable = (url?: string): url is string => Boolean(url && url !== '#' && url.trim() !== '');

export function linkState(url?: string): LinkState {
  if (!isUsable(url)) return 'none';
  // 人が確かめた結果を優先する。ただし確かめた日より後の自動検査で 404 になっていたら、切れた扱いに戻す
  const seenAt = REVIEW.verified[url] || REVIEW.loginRequired[url];
  const broken = BROKEN.get(url);
  if (broken && !(seenAt && seenAt >= LINK_CHECKED_AT)) {
    // 今回はじめて 404 になったリンクは、まだ「切れている」と決めない(一時的な不調のことがある)。2 回続いたら要更新。
    // fails の無い記録は以前の版のもの(すでに何週も続いている)
    return (broken.fails ?? 2) >= 2 ? 'broken' : 'needs_review';
  }
  if (REVIEW.loginRequired[url]) return 'login_required';
  if (REVIEW.verified[url]) return 'verified';
  if (UNREACHABLE.has(url)) return 'unreachable';
  if (ERROR.has(url) || TO_TOP.has(url)) return 'needs_review';
  return 'available';
}

export type LinkInfo = {
  state: LinkState;
  /** 表に出す短い印。空なら印なし */
  badge: '' | '要更新' | '確認中' | '要登録';
  /** 読み上げ・題に出す説明 */
  note: string;
  /** 切れているときに代わりに開く会社のトップ(あれば) */
  fallback: string;
};

const md = (d: string) => d.slice(5).replace('-', '/');

export function linkInfo(url?: string): LinkInfo {
  const state = linkState(url);
  if (!isUsable(url)) return { state, badge: '', note: '掲載なし', fallback: '' };
  switch (state) {
    case 'broken': {
      const b = BROKEN.get(url)!;
      return { state, badge: '要更新', note: `登録しているページが見つかりません(${md(LINK_CHECKED_AT)} の自動検査)。${b.fallback ? '代わりに企業サイトを開きます' : ''}`, fallback: b.fallback || '' };
    }
    case 'unreachable':
      return { state, badge: '確認中', note: `${md(LINK_CHECKED_AT)} の自動検査でつながりませんでした。リンク先を確認中です`, fallback: '' };
    case 'needs_review':
      return { state, badge: '確認中', note: TO_TOP.has(url) ? `${md(LINK_CHECKED_AT)} の自動検査で、企業サイトのトップへ転送されました。ページが移動した可能性があります` : `${md(LINK_CHECKED_AT)} の自動検査で確認できませんでした。開ける場合があります`, fallback: '' };
    case 'login_required':
      return { state, badge: '要登録', note: `メーカーのサイトで会員登録・ログインが必要です(${md(REVIEW.loginRequired[url])} に確認)`, fallback: '' };
    case 'verified':
      return { state, badge: '', note: `${md(REVIEW.verified[url])} にリンク先を確認`, fallback: '' };
    default:
      return { state, badge: '', note: '', fallback: '' };
  }
}
