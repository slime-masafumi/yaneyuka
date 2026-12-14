'use client';

import React, { createContext, useContext, useMemo, useState } from 'react';
import { openMakerConect } from '@/lib/makerConectPreset';
import dynamic from 'next/dynamic';

// 比較表は「比べる」を押したときに読む
const MakerCompare = dynamic(() => import('./MakerCompare'));

/**
 * 建材ページの表で「問い合わせるメーカー」を選ぶ仕組み。2026-11-14
 * 表の各行のチェックで選び、画面の下に出る帯から Maker conect にまとめて渡す(相見積・比較)。
 * Maker conect は依頼文を作って各社の公式の窓口を開く機能。yaneyuka から各社へ送信はしないので、「一括送信」「送信完了」と読める文言にしない。
 * Maker conect の宛先は 5 社までなので、ここも 5 社まで。
 */
export const PICK_MAX = 5;

type Pick = { names: string[]; part: string };
type Ctx = {
  picked: string[];
  toggle: (name: string, part: string) => void;
  clear: () => void;
  part: string;
};

const MakerPickContext = createContext<Ctx | null>(null);

export function MakerPickProvider({ children }: { children: React.ReactNode }) {
  const [pick, setPick] = useState<Pick>({ names: [], part: '' });
  const value = useMemo<Ctx>(
    () => ({
      picked: pick.names,
      part: pick.part,
      toggle: (name, part) =>
        setPick((p) => {
          if (p.names.includes(name)) return { ...p, names: p.names.filter((n) => n !== name) };
          if (p.names.length >= PICK_MAX) return p;
          return { names: [...p.names, name], part: p.part || part };
        }),
      clear: () => setPick({ names: [], part: '' }),
    }),
    [pick]
  );
  return (
    <MakerPickContext.Provider value={value}>
      {children}
      <MakerPickBar />
    </MakerPickContext.Provider>
  );
}

/** 表の行から使う。Provider の外(比較ページなど)では null を返し、チェック欄を出さない */
export const useMakerPick = () => useContext(MakerPickContext);

function MakerPickBar() {
  const ctx = useContext(MakerPickContext);
  const [open, setOpen] = useState(false);
  if (!ctx || !ctx.picked.length) return null;
  const { picked, part, clear } = ctx;
  return (
    <>
    {open && <MakerCompare names={picked} part={part} onClose={() => setOpen(false)} />}
    <div className="yy-mkpick" role="region" aria-label="選んだメーカー" title="依頼文を作り、各社の公式の窓口を開きます。yaneyuka から各社へ送信はしません">
      <span className="yy-mkpick__n">
        <b>{picked.length}</b> / {PICK_MAX} 社
      </span>
      <span className="yy-mkpick__names" title={picked.join('、')}>
        {picked.join('、')}
      </span>
      <button type="button" className="yy-mkpick__clear" onClick={() => { setOpen(false); clear(); }}>
        選び直す
      </button>
      <button type="button" className="yy-pill yy-mkpick__cmp" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? '比較を閉じる' : '比べる'}
      </button>
      <button
        type="button"
        className="yy-pill yy-mkpick__go"
        onClick={() => {
          openMakerConect({ makers: picked, part });
          clear();
        }}
      >
        依頼文をまとめて作る(Maker conect)→
      </button>
    </div>
    </>
  );
}
