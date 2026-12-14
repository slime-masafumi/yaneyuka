'use client';
/**
 * サイト内検索の窓。上部の帯(PC)・スマホの上部・ホーム・建材トップが同じ部品を使う。
 *
 *   variant="bar"  … 上部の濃い緑の帯の中(小さい)
 *   variant="hero" … ホーム・建材トップの本文の中(大きい。検索例つき)
 *
 * 索引(メーカー 419 社・記事・早見表を含む)は重いので、窓に触れたときに初めて読む(src/lib/siteIndex.ts)。
 * キーボード: ↓↑ で選ぶ / Enter で開く / Esc で閉じる / 「/」で窓へ(bar のみ)。
 * 読み上げ: combobox + listbox。選んでいる項目は aria-activedescendant で伝える。
 *
 * 集計には検索語を送らない。先頭に出た項目の種類(メーカー・分類・ツール…)だけを送る。
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FiSearch } from 'react-icons/fi';
import type { SearchEntry, SearchResult } from '@/lib/siteIndex';
import { openScreen } from '@/lib/openScreen';
import { requestGeneralTool, type GeneralToolId } from '@/lib/generalToolsMenu';
import { requestDesignToolsTarget } from '@/lib/designToolsNav';
import { track } from '@/lib/track';
import { rememberSiteSearch } from '@/lib/adAttribution';
import './siteSearch.css';

const GROUPS = ['メーカー', '建材・製品', 'カタログ・CAD', '設計ツール', '建築の調べもの', 'その他'] as const;

type Props = {
  variant?: 'bar' | 'hero';
  placeholder?: string;
  /** hero のとき、窓の下に出す検索例 */
  examples?: string[];
  /** 「/」キーで窓へ移る(1 画面に 1 つだけ) */
  hotkey?: boolean;
  id?: string;
};

export default function SiteSearch({ variant = 'bar', placeholder = 'メーカー名・建材・計算ツールを検索', examples, hotkey = false, id }: Props) {
  const router = useRouter();
  const uid = useId();
  const listId = `${uid}-list`;
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [result, setResult] = useState<SearchResult>({ hits: [], suggestions: [], term: 'none' });
  const [cursor, setCursor] = useState(0);
  const engine = useRef<typeof import('@/lib/siteIndex') | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const counted = useRef('');

  const load = async () => {
    if (!engine.current) engine.current = await import('@/lib/siteIndex');
    return engine.current;
  };

  useEffect(() => {
    let alive = true;
    if (!q.trim()) {
      setResult({ hits: [], suggestions: [], term: 'none' });
      return;
    }
    load().then((m) => {
      if (!alive) return;
      const r = m.searchSite(q, 18);
      // 見出しごとにまとめて出す(見出しの中の順位は保つ)
      r.hits = GROUPS.flatMap((g) => r.hits.filter((h) => h.group === g));
      setResult(r);
      setCursor(0);
    });
    return () => {
      alive = false;
    };
  }, [q]);

  // 入力が止まってから 1 回だけ数える(1 文字ごとには数えない)
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    const t = setTimeout(() => {
      if (counted.current === text) return;
      counted.current = text;
      track(result.hits.length ? 'site_search' : 'search_no_result', { term: result.term });
    }, 1500);
    return () => clearTimeout(t);
  }, [q, result]);

  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hotkey]);

  useEffect(() => {
    if (!focused) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setFocused(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [focused]);

  const openEntry = (e: SearchEntry, href = e.href) => {
    track('search_result_click', { term: e.kind });
    setQ('');
    setFocused(false);
    inputRef.current?.blur();
    if (href) {
      // サイト内検索から開いたことを、行き先のページでだけ使える印として残す(製品ページの経路の集計用)
      if (!e.external) rememberSiteSearch(href);
      if (e.external && href === e.href) window.open(href, '_blank', 'noopener,noreferrer');
      else router.push(href);
      return;
    }
    const t = e.target;
    if (!t) return;
    if (t.tool) requestGeneralTool({ toolId: t.tool as GeneralToolId });
    if (t.category) requestDesignToolsTarget({ categoryId: t.category, subTabId: t.sub });
    openScreen(t);
  };

  const rows = result.hits.length ? result.hits : result.suggestions;
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocused(true);
      setCursor((c) => Math.min(c + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'Enter') {
      if (rows[cursor]) {
        e.preventDefault();
        openEntry(rows[cursor]);
      }
    } else if (e.key === 'Escape') {
      if (q) setQ('');
      else inputRef.current?.blur();
      setFocused(false);
    }
  };

  const text = q.trim();
  const showPanel = focused && text !== '';
  const optionId = (i: number) => `${uid}-opt-${i}`;
  const none = showPanel && !result.hits.length;

  const row = (r: SearchEntry, i: number) => (
    <div
      key={`${r.group}-${r.label}-${r.sub}-${i}`}
      id={optionId(i)}
      role="option"
      aria-selected={i === cursor}
      className="yy-ss__row"
      onMouseEnter={() => setCursor(i)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => openEntry(r)}
    >
      <span className="yy-ss__main">
        <span className="yy-ss__label">
          {r.label}
          {r.external && (
            <span className="yy-ss__ext">
              <span aria-hidden="true">↗</span>
              <span className="sr-only">(外部サイト)</span>
            </span>
          )}
        </span>
        <span className="yy-ss__sub">{r.sub}</span>
      </span>
      {(r.chips?.length || r.links?.length) && (
        <span className="yy-ss__more">
          {r.chips?.map((c) => (
            <span key={c} className="yy-ss__chip">
              {c}
            </span>
          ))}
          {r.links?.map((l) => (
            <button
              key={l.href}
              type="button"
              className="yy-ss__link"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                openEntry(r, l.href);
              }}
            >
              {l.label}
            </button>
          ))}
        </span>
      )}
    </div>
  );

  return (
    <div className={`yy-ss yy-ss--${variant}`} ref={boxRef}>
      <div className="yy-ss__field">
        <FiSearch className="yy-ss__icon" aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && rows[cursor] ? optionId(cursor) : undefined}
          aria-label="サイト内を検索(メーカー名・建材・製品・計算ツール)"
          value={q}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => {
            setQ(e.target.value);
            setFocused(true);
          }}
          onFocus={() => {
            setFocused(true);
            void load();
          }}
          onKeyDown={onKeyDown}
        />
        {q && (
          <button type="button" className="yy-ss__clear" aria-label="入力を消す" onClick={() => { setQ(''); inputRef.current?.focus(); }}>
            ×
          </button>
        )}
        {hotkey && !q && <kbd className="yy-ss__key">/</kbd>}
      </div>

      {variant === 'hero' && examples && examples.length > 0 && (
        <p className="yy-ss__examples">
          <span>検索例</span>
          {examples.map((ex) => (
            <button key={ex} type="button" onClick={() => { setQ(ex); setFocused(true); inputRef.current?.focus(); }}>
              {ex}
            </button>
          ))}
        </p>
      )}

      <div id={listId} role="listbox" aria-label="検索結果" className="yy-ss__panel" hidden={!showPanel}>
        {showPanel && result.hits.length > 0 &&
          result.hits.map((r, i) => (
            <React.Fragment key={`${r.group}-${r.label}-${r.sub}-${i}`}>
              {(i === 0 || result.hits[i - 1].group !== r.group) && (
                <div className="yy-ss__group" role="presentation">
                  {r.group}
                </div>
              )}
              {row(r, i)}
            </React.Fragment>
          ))}
        {none && (
          <div className="yy-ss__none">
            <p>「{text}」に当たるものは見つかりませんでした。</p>
            {result.suggestions.length > 0 && (
              <>
                <div className="yy-ss__group" role="presentation">
                  もしかして
                </div>
                {result.suggestions.map(row)}
              </>
            )}
            <p className="yy-ss__help">
              <a href="/materials/">建材の分類から探す</a>
              <a href={`/advertise/correction/?maker=${encodeURIComponent(text.slice(0, 60))}`}>このメーカーの追加を依頼する</a>
            </p>
          </div>
        )}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {showPanel ? (result.hits.length ? `${result.hits.length} 件の候補` : '候補はありません') : ''}
      </p>
    </div>
  );
}
