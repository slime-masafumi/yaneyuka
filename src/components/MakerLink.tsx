import React from 'react';
import { linkInfo } from '@/lib/makerLinkState';
import './materials/makerRows.css';

/**
 * 建材メーカーの外部リンク。状態の判定は src/lib/makerLinkState.ts(表・絞り込み・件数・資料箱と共通)。
 *
 * メーカー各社は製品ページの URL をよく作り替えるため、放っておくと 404 が溜まっていく。
 * scripts/check-maker-links.mjs が週次で全件を確認し、src/data/broken-maker-links.json に書き出す。
 *
 *   要更新(404 が続いた)… 「カタログ」とは出さず「企業サイト」と出して会社のトップを開く。
 *                            カタログがあるように見せて会社トップへ飛ばさない
 *   確認中(つながらない・403 など)… 登録しているリンクをそのまま開く。印で知らせる
 *   要登録 … メーカーのサイトで会員登録が要る
 *
 * 2026-12 まで: 表のセルは「↗」だけで、どの社のどの資料かが読み上げでも見た目でも分からなかった。
 */

const isUsable = (url?: string): url is string => Boolean(url && url !== '#' && url.trim() !== '');

/** 切れたリンクの扱い(リンクが生きていれば null)。旧呼び出しの互換 */
export function staleOf(url?: string): { top: string; title: string } | null {
  const info = linkInfo(url);
  if (info.state !== 'broken' || !isUsable(url)) return null;
  return { top: info.fallback || url, title: info.note };
}

type MakerLinkProps = {
  url?: string;
  /** 資料の種類(商品情報・カタログ・CAD …) */
  label: string;
  /** cell = 表のセル用 */
  variant?: 'text' | 'cell';
  /** 表のセルに出す短い文字(詳細・閲覧 …)。スマホでは label を出す */
  go?: string;
  /** 社名(読み上げ用) */
  maker?: string;
};

const MakerLink: React.FC<MakerLinkProps> = ({ url, label, variant = 'text', go, maker }) => {
  const info = linkInfo(url);
  const who = maker ? `${maker} ` : '';

  if (!isUsable(url)) {
    if (variant === 'cell')
      return (
        <span className="yy-mklink is-none">
          <span aria-hidden="true">—</span>
          <span className="sr-only">
            {who}
            {label}の掲載なし
          </span>
        </span>
      );
    return <span className="text-gray-600 no-underline cursor-not-allowed">{label}</span>;
  }

  const broken = info.state === 'broken';
  const href = broken && info.fallback ? info.fallback : url;
  // 404 のとき、会社トップへ振り替えるなら「企業サイト」と出す
  const shown = broken && info.fallback ? '企業サイト' : label;
  const aria = `${who}${shown}${info.badge ? `(${info.badge})` : ''}(外部サイト)`;
  const title = [shown !== label ? `${label}のページが見つからないため、企業サイトを開きます` : `${who}${label}`, info.note].filter(Boolean).join(' — ');

  if (variant === 'cell') {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={`yy-mklink is-${info.state}`} aria-label={aria} title={title}>
        <span className="yy-mklink__long">{shown}</span>
        <span className="yy-mklink__short">{shown !== label ? '企業サイト' : go || label}</span>
        <span className="yy-mklink__ext" aria-hidden="true">
          ↗
        </span>
        {info.badge && <span className="yy-mklink__badge">{info.badge}</span>}
      </a>
    );
  }

  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={title} aria-label={aria} className={`yy-mklink is-text is-${info.state}`}>
      {shown}
      {info.badge && <span className="yy-mklink__badge">{info.badge}</span>}
    </a>
  );
};

export default MakerLink;
