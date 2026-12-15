'use client';
/**
 * 選んだメーカー(最大 5 社)を横に並べて比べる表。2026-12
 * 比べるのは、いま確かめられている「資料へのリンクの有無と状態」。
 * 載せていない資料は「未確認」と出す(無い、とは書かない。当サイトが把握していないだけのことがある)。
 * 製品ごとの寸法・性能の比較は、製品紹介(src/data/products.ts)にデータがある製品が増えてから。推測では埋めない。
 */
import { currentMakerName } from '@/lib/makerName';
import React from 'react';
import MakerLink from '@/components/MakerLink';
import { MAKER_SLOTS, makerLinks, type MakerSlot } from '@/lib/makerStats';
import { subcategoryLabel } from '@/lib/materialCategories';
import { LINK_CHECKED_AT } from '@/lib/makerLinkState';

const LABEL: Record<MakerSlot, string> = { products: '商品情報', catalog: 'カタログ', cad: 'CAD', sample: 'サンプル', contact: '問い合わせ', office: '営業所' };
const ORDER: MakerSlot[] = ['products', 'catalog', 'cad', 'sample', 'contact', 'office'];

export default function MakerCompare({ names, part, onClose }: { names: string[]; part: string; onClose: () => void }) {
  const rows = names.map((n) => makerLinks(n, part)).filter((r): r is NonNullable<typeof r> => Boolean(r));
  if (!rows.length) return null;
  void MAKER_SLOTS;
  return (
    <div className="yy-mkcmp" role="region" aria-label="選んだメーカーの比較">
      <div className="yy-mkcmp__head">
        <b>{part ? `${subcategoryLabel(part)} — ` : ''}選んだ {rows.length} 社を比べる</b>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
      <div className="yy-mkcmp__scroll" tabIndex={0} role="group" aria-label="比較表(横にスクロールできます)">
        <table>
          <thead>
            <tr>
              <th scope="col">資料</th>
              {rows.map((r) => (
                <th key={r.name} scope="col">
                  {currentMakerName(r.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ORDER.map((slot) => (
              <tr key={slot}>
                <th scope="row">{LABEL[slot]}</th>
                {rows.map((r) => (
                  <td key={r.name}>
                    {r.links[slot].url ? <MakerLink url={r.links[slot].url} label={LABEL[slot]} go="開く" maker={r.name} variant="cell" /> : <span className="yy-mkcmp__na">未確認</span>}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">掲載分類</th>
              {rows.map((r) => (
                <td key={r.name} className="yy-mkcmp__pages">
                  {r.pages.map(subcategoryLabel).join(' · ')}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="yy-mkcmp__note">
        リンクの自動検査 {LINK_CHECKED_AT.slice(5).replace('-', '/')}。「未確認」は当サイトに掲載が無い資料で、メーカーに資料が無いことを示すものではありません。製品の寸法・性能は各社の資料でご確認ください。
      </p>
    </div>
  );
}
