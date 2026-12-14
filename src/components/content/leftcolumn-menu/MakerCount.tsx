'use client';

import React from 'react';
import { rowsOfPage, statsOf } from '@/lib/makerStats';
import { track } from '@/lib/track';
import { useMakerFilter, type MakerFilterKey } from '@/components/MakerFilter';

/**
 * 建材ページの見出しの右に出す「◯ 社」。数えるのは MakerRows と同じ makers.json。
 * group を省くとそのページの全社（群をまたいで同じ社は 1 社）、group を渡すとその群だけ。
 * 0 社なら何も出さない（見出しだけのページで「0 社」と出さないため）。
 *
 * group を省いた(小分類の見出しの)ときは、比べるための集計も出す:
 *   カタログ ◯ · CAD ◯ · サンプル ◯ … 押すとその有無で表を絞る(もう一度押すと解除)
 */
/** 数え方は src/lib/makerStats.ts(同じ社は 1 社・仮の行は数えない・切れたリンクは資料ありに数えない) */
export function makerCount(category: string, page: string, group?: string): number {
  return statsOf(rowsOfPage(category, page, group)).count;
}

const KEYS: { key: MakerFilterKey; label: string }[] = [
  { key: 'catalog', label: 'カタログ' },
  { key: 'cad', label: 'CAD' },
  { key: 'sample', label: 'サンプル' },
];

export default function MakerCount({ category, page, group }: { category: string; page: string; group?: string }) {
  const { filter, setFilter } = useMakerFilter();
  const stats = statsOf(rowsOfPage(category, page, group));
  const n = stats.count;
  if (!n) return null;
  if (group !== undefined) return <span className="yy-mk2-count">{n} 社</span>;
  const has = (k: MakerFilterKey) => stats[k];
  return (
    <>
      <span className="yy-mk2-count">{n} 社</span>
      <span className="yy-mkf" role="group" aria-label="メーカーを絞り込む">
        {/* サンプルはほぼ載っていないので、載せている社が 0 のときは出さない(2026-11-16) */}
        {KEYS.filter(({ key }) => key !== 'sample' || has(key) > 0).map(({ key, label }) => {
          const c = has(key);
          return (
            <button
              key={key}
              type="button"
              className="yy-mkf__btn"
              aria-pressed={filter === key}
              disabled={!c}
              onClick={() => {
                if (filter !== key) track('material_filter', { resource: key });
                setFilter(filter === key ? null : key);
              }}
              title={c ? `${label}を開ける ${c} 社だけ表示` : `${label}を開ける社はありません`}
            >
              {label} <b>{c}</b>
            </button>
          );
        })}
      </span>
    </>
  );
}
