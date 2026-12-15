'use client';

import React from 'react';
import Link from 'next/link';
import { useMakerFilter } from '@/components/MakerFilter';
import MakerLink from '@/components/MakerLink';
import AdvertiseLink from '@/components/AdvertiseLink';
import makerIcons from '@/data/maker-icons.json';
import { makerHost } from '@/lib/makerHost';
import { PICK_MAX, useMakerPick } from '@/components/MakerPick';
import SaveRowToMakerBox from '@/components/materials/SaveRowToMakerBox';
import MakerLinkLogger from '@/components/MakerLinkLogger';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel, subSlug } from '@/lib/materialCategories';
import { makerRowNote } from '@/data/makerRowNotes';
import { isProfilePage } from '@/lib/makerLinkState';
import { categoryOfKey, currentMakerName, formerMakerName, isOpenable, makerIdOf, rowsOfPage, type MakerRow, type MakerSlot } from '@/lib/makerStats';
import { linkState } from '@/lib/makerLinkState';
import { correctionHref } from '@/lib/advertiseLink';
import { track } from '@/lib/track';
import type { TrackEvent } from '@/lib/trackSpec';
import '@/components/materials/makerRows.css';

/**
 * 建材メーカーの比較表。
 *
 * データは src/data/makers.json、数え方と「実在メーカーの行」は src/lib/makerStats.ts、
 * リンクの状態(要更新・確認中)は src/lib/makerLinkState.ts。ここが唯一の描画箇所。
 *
 * 2026-12 に組み直した:
 *   - リンクは「↗」だけでなく資料の種類を文字で出す(商品・カタログ・CAD・相談・営業所)。
 *     読み上げは「社名 + 資料の種類 + 外部サイト」
 *   - その表のどの社にも無い資料は列ごと出さない
 *   - スマホは 1 社ずつ:社名 → 資料のボタン(指で押せる高さ)→ 選ぶ・資料箱・訂正
 *   - 行ごとに「訂正・追加」(メーカー名・分類・小分類を引き継いで /advertise/correction/ へ。無料)
 *   - 仮の行(掲載準備中)は出さない・選べない
 *
 * ⚠️ pages は意図的に歯抜けにしてある。
 * メーカーが扱っている分類でも、あえて載せない分類を残しておくことで
 * 「ウチはそっちもやってますよ」と先方から掲載依頼が来ることを狙っている。
 * 網羅されていないのは不備ではないので、確認なしに pages を足さないこと。
 * 掲載依頼が来たときに、その分類を足すのが正規の流れ。
 *
 * ログイン中に「お問い合わせ」「カタログ」「サンプル」を押すと、担当者連絡先の
 * やり取りの履歴に自動で残る（MakerLinkLogger。data-maker-slot で押したリンクを見分ける）。
 */

// 会社のシンボル(各社サイトのアイコン。scripts/collect-maker-icons.ts が集める。相手のサーバーから直接出す)
const ICONS = makerIcons as Record<string, string>;
const iconOf = (m: MakerRow) => ICONS[makerHost(m)] || '';

/** 列の並び。label = 読み上げ・スマホのボタン / short = 表の列見出し / go = セルの文字 */
const SLOTS: { key: MakerSlot; label: string; short: string; go: string; event: TrackEvent }[] = [
  { key: 'products', label: '商品情報', short: '商品', go: '詳細', event: 'maker_product_click' },
  { key: 'catalog', label: 'カタログ', short: 'カタログ', go: '閲覧', event: 'maker_catalog_click' },
  { key: 'cad', label: 'CAD', short: 'CAD', go: 'CAD', event: 'maker_cad_click' },
  { key: 'sample', label: 'サンプル', short: 'サンプル', go: '請求', event: 'maker_sample_click' },
  { key: 'contact', label: '問い合わせ', short: '問合せ', go: '窓口', event: 'maker_contact_click' },
  { key: 'office', label: '営業所', short: '営業所', go: '一覧', event: 'maker_office_click' },
];
const usable = (u?: string) => Boolean(u && u !== '#' && u.trim() !== '');
/** 集計に送る小分類は URL の slug(英字)。日本語の ID は ID の形ではないので送れない */
const subId2slug = (category: string, sub: string) => subSlug(category, sub);

type MakerRowsProps = {
  /** makers.json のキー（例: 屋根） */
  category: string;
  /** 小分類。makers.json の pages に入っている値（ID か表示名） */
  page: string;
  /** ページ内の見出し（例: 立平葺）。省略時は見出しに属さない行 */
  group?: string;
  /** 旧レイアウト用。表になってからは使わない（呼び出し側の互換のため残す） */
  nameWidth?: '180px' | '200px';
  topMargin?: boolean;
  /** 1 社も無いとき、何も出さずに「いまは載せていません」の 1 行を出す */
  empty?: boolean;
};

const MakerRows: React.FC<MakerRowsProps> = ({ category, page, group = '', empty = false }) => {
  const { filter } = useMakerFilter();
  const pick = useMakerPick();
  const tableRef = React.useRef<HTMLDivElement>(null);
  // サイト内検索でメーカーを選ぶと #m-xxxxxxx を付けて開く。その社の行まで送って印を付ける
  React.useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!/^m-[a-z0-9]{7}$/.test(id)) return;
    const row = tableRef.current?.querySelector<HTMLElement>(`[data-maker="${id}"]`);
    // 同じ社が複数の表にあるときは、ページで最初の行だけ
    if (!row || document.querySelector(`[data-maker="${id}"]`) !== row) return;
    row.classList.add('is-target');
    row.scrollIntoView({ block: 'center' });
  }, [page, group]);
  // 見出しの「CAD ◯」などで絞り込み中なら、その資料を開ける社だけ(切れているリンクは資料ありに数えない)
  const rows = rowsOfPage(category, page, group).filter((m) => !filter || isOpenable(linkState(m[filter])));

  if (!rows.length) {
    // その小分類に 1 社も載っていないとき(群に分けていても、ページ全体で 0 社)。空の表を出さず、調査中であることと、情報の送り先を出す。
    // 掲載は、公式サイトで本体の取扱いを確かめられた会社だけ(src/data/maker-classification-review.json)。確かめて外した結果 0 社になった分類もある
    const none = !filter && rowsOfPage(category, page).length === 0;
    if (none && group === '')
      return (
        <p className="yy-mk2-empty" data-empty="researching">
          この分類は、掲載するメーカーを調査中です。公式サイトで製品の取扱いを確かめられた会社から順に載せています。掲載すべきメーカーをご存じの方は{' '}
          <a href="/advertise/correction/" className="yy-mk2-emptylink">
            掲載情報の訂正・追加(無料)
          </a>{' '}
          からお知らせください。メーカーの方は{' '}
          <AdvertiseLink placement="empty" className="yy-mk2-emptylink">
            掲載のご案内
          </AdvertiseLink>{' '}
          をご覧ください。
        </p>
      );
    return empty && !filter && !none ? (
      <p className="yy-mk2-empty">
        この分類のメーカーは、いまは載せていません。建材の検索や Chatbot で探せます。メーカーの方は{' '}
        <AdvertiseLink placement="empty" className="yy-mk2-emptylink">
          掲載のご案内
        </AdvertiseLink>{' '}
        をご覧ください。
      </p>
    ) : null;
  }

  const hasPic = rows.some((m) => iconOf(m));
  // その表のどの行にも無い資料は列ごと出さない(空の列で表を狭くしない)
  const slots = SLOTS.filter((s) => rows.some((m) => usable(m[s.key])));
  const part = subcategoryLabel(page);
  const categoryId = categoryOfKey(category);
  const subId = (CATEGORY_SUBCATEGORIES[categoryId] || []).find((id) => id === page || subcategoryLabel(id) === page);
  const others = rows.some((m) => m.pages.some((p) => p !== page));

  return (
    <div
      className={`yy-mk${hasPic ? '' : ' is-nopic'}${others ? '' : ' is-nopages'}`}
      role="table"
      ref={tableRef}
      aria-label={`${part}${group ? `(${group})` : ''}のメーカー比較`}
      style={{ ['--yy-mk-cols' as string]: slots.length }}
    >
      <div className="yy-mk__row yy-mk__row--head" role="row">
        <span className="yy-mk__no" role="columnheader">
          {pick ? <span title={`選んだ社を比べる・依頼文をまとめて作る(${PICK_MAX} 社まで)`}>選ぶ</span> : <span className="sr-only">番号</span>}
        </span>
        <span className="yy-mk__maker" role="columnheader">
          メーカー
        </span>
        {slots.map((slot) => (
          <span key={slot.key} className="yy-mk__cell" role="columnheader" data-col={slot.key}>
            {slot.short}
          </span>
        ))}
        <span className="yy-mk__acts" role="columnheader">
          <span className="sr-only">資料箱・訂正</span>
        </span>
      </div>
      {rows.map((m, i) => {
        const id = makerIdOf(m.name);
        const picked = pick?.picked.includes(m.name) ?? false;
        const full = Boolean(pick && !picked && pick.picked.length >= PICK_MAX);
        return (
          <div key={`${m.name}-${i}`} className={`yy-mk__row${picked ? ' is-picked' : ''}`} role="row" data-maker={id}>
            <span className="yy-mk__no" role="cell">
              {pick && (
                <label className="yy-mk__pickl">
                  <input
                    type="checkbox"
                    className="yy-mk__pick"
                    checked={picked}
                    disabled={full}
                    onChange={() => {
                      if (!picked) track('maker_compare', { maker: id, category: categoryId, ...(subId ? { sub: subId2slug(categoryId, subId) } : {}) });
                      pick.toggle(m.name, part);
                    }}
                    aria-label={`${m.name} を比較・問い合わせ先に選ぶ${full ? `(${PICK_MAX} 社まで)` : ''}`}
                  />
                  <span className="yy-mk__pickt">比較に選ぶ</span>
                </label>
              )}
              <span className="yy-mk__num" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
            </span>
            <span className="yy-mk__maker" role="rowheader">
              {hasPic && (
                <span className="yy-mk__logo" aria-hidden="true">
                  {iconOf(m) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 相手のサーバーの画像をそのまま出す
                    <img src={iconOf(m)} alt="" width={22} height={22} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  ) : null}
                </span>
              )}
              <span className="yy-mk__nametext">
                <span className="yy-mk__name">
                  {currentMakerName(m.name)}
                  {formerMakerName(m.name) && <span className="yy-mk__former">旧 {m.name}</span>}
                </span>
                {/* 材質・種類の補足(src/data/makerRowNotes.ts)。色の付いた印にはしない */}
                {makerRowNote(category, page, m.group || '', m.name) && <span className="yy-mk__matnote">{makerRowNote(category, page, m.group || '', m.name)}</span>}
                {/* この表の分類は見出しで分かるので、ほかに扱っている分類だけ */}
                {m.pages.some((p) => p !== page) && (
                  <span className="yy-mk__pages">
                    <span className="sr-only">ほかの掲載分類:</span>
                    {m.pages.filter((p) => p !== page).map(subcategoryLabel).join(' · ')}
                  </span>
                )}
              </span>
            </span>
            {/* MakerLinkLogger の span は CSS で display: contents にして、中のセルを表の列に並べる */}
            <MakerLinkLogger name={m.name} page={page}>
              {slots.map((slot) => (
                <span
                  key={slot.key}
                  className="yy-mk__cell"
                  role="cell"
                  data-maker-slot={slot.key}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('a')) track(slot.event, { maker: id, category: categoryId, ...(subId ? { sub: subId2slug(categoryId, subId) } : {}), resource: slot.key });
                  }}
                >
                  {/* 営業所の欄: 行き先が営業所の一覧ではなく会社概要(所在地)のときは「所在地」と出す(src/data/maker-link-review.json の profilePages) */}
                  <MakerLink url={m[slot.key]} label={slot.key === 'office' && isProfilePage(m[slot.key]) ? '所在地(会社概要)' : slot.label} go={slot.key === 'office' && isProfilePage(m[slot.key]) ? '所在地' : slot.go} maker={m.name} variant="cell" />
                </span>
              ))}
            </MakerLinkLogger>
            <span className="yy-mk__acts" role="cell">
              <SaveRowToMakerBox name={m.name} category={category} page={page} group={group} />
              <Link
                className="yy-mk__fix"
                href={correctionHref({ maker: m.name, category: categoryId, subcategory: subId })}
                aria-label={`${m.name} の掲載情報の訂正・追加`}
                title="リンク切れ・掲載内容の訂正・資料の追加(無料)"
              >
                訂正
              </Link>
            </span>
          </div>
        );
      })}
    </div>
  );
};

export default MakerRows;
