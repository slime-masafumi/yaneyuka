'use client';
/**
 * 意匠設計 › 手すり強度 › ガラス手すり。自立型(下端固定の片持ち)とはめ込み型(支柱の間の板)を見る。
 * 計算は src/lib/glassHandrail.ts。荷重のプリセットは金属の手すりと同じ(src/lib/handrail.ts)。2026-12-06
 */
import React, { useMemo, useState } from 'react';
import { ResultRow } from '@/components/ui/Sheet';
import DtResult from './DtResult';
import { DEFL_LOAD, LOAD_PRESETS } from '@/lib/handrail';
import {
  GLASS_KIND_LABEL,
  cantileverMaxHeight,
  cantileverMaxLoad,
  checkCantilever,
  checkInfill,
  compLabel,
  pickGlass,
  type Check,
  type Composition,
  type GlassKind,
  type InfillSupport,
  type Interlayer,
  type Site,
} from '@/lib/glassHandrail';

const field = 'w-full text-[12px] px-2 py-1.5';
const label = 'block text-[11px] font-bold text-gray-700 mb-1';
const box = 'bg-gray-50 p-3 border border-[#3b3b3b] space-y-2';
const fmt = (x: number, d = 0) => (Number.isFinite(x) ? x.toLocaleString('ja-JP', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');

export type GlassType = 'cantilever' | 'infill';
type Mode = 'check' | 'height' | 'load' | 'glass';
const MODES: Record<GlassType, { id: Mode; label: string; desc: string }[]> = {
  cantilever: [
    { id: 'check', label: '判定する', desc: '高さ・荷重・ガラスの構成を入れて、応力度とたわみを見る' },
    { id: 'height', label: '高さの上限', desc: 'ガラスの構成と荷重から、固定部から上をどこまで高くできるか' },
    { id: 'load', label: '耐えられる荷重', desc: '高さと構成から、何 N/m の水平荷重まで耐えるか' },
    { id: 'glass', label: '必要な構成', desc: '高さと荷重から、足りるガラスの構成を薄い順に' },
  ],
  infill: [
    { id: 'check', label: '判定する', desc: '寸法・支持・面荷重・構成を入れて、応力度とたわみを見る' },
    { id: 'glass', label: '必要な構成', desc: '寸法と面荷重から、足りるガラスの構成を薄い順に' },
  ],
};

function Num({ k, v, set, step = '1', disabled }: { k: string; v: string; set: (s: string) => void; step?: string; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="block text-[10px] text-gray-500 mb-1">{k}</span>
      <input type="number" step={step} value={disabled ? '' : v} placeholder={disabled ? '求める' : undefined} disabled={disabled} onChange={(e) => set(e.target.value)} className={`${field}${disabled ? ' bg-gray-100 text-gray-400' : ''}`} />
    </label>
  );
}

/** 構成の入力(1〜3 枚、板ごとの品種と厚さ、中間膜) */
type CompState = { n: 1 | 2 | 3; kinds: GlassKind[]; ts: string[]; inter: Interlayer };
const toComp = (c: CompState): Composition => ({
  plies: Array.from({ length: c.n }, (_, i) => ({ kind: c.kinds[i], t: Number(c.ts[i]) })),
  interlayer: c.inter,
});
const THICK = ['5', '6', '8', '10', '12', '15', '19'];

function CompEditor({ c, set }: { c: CompState; set: (c: CompState) => void }) {
  const up = (p: Partial<CompState>) => set({ ...c, ...p });
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="block text-[10px] text-gray-500 mb-1">枚数</span>
          <select value={c.n} onChange={(e) => up({ n: Number(e.target.value) as 1 | 2 | 3 })} className={field}>
            <option value={1}>単板</option>
            <option value={2}>合わせ 2 枚</option>
            <option value={3}>合わせ 3 枚</option>
          </select>
        </label>
        {c.n > 1 && (
          <label className="block">
            <span className="block text-[10px] text-gray-500 mb-1">中間膜</span>
            <select value={c.inter} onChange={(e) => up({ inter: e.target.value as Interlayer })} className={field}>
              <option value="pvb">PVB(等価板厚の式)</option>
              <option value="none">見ない(各板の荷重分担)</option>
            </select>
          </label>
        )}
      </div>
      {Array.from({ length: c.n }, (_, i) => (
        <div key={i} className="grid grid-cols-[1fr_90px] gap-2">
          <select
            value={c.kinds[i]}
            onChange={(e) => {
              const kinds = [...c.kinds];
              kinds[i] = e.target.value as GlassKind;
              up({ kinds });
            }}
            className={field}
            aria-label={`${i + 1} 枚目の品種`}
          >
            {(Object.keys(GLASS_KIND_LABEL) as GlassKind[]).map((k) => (
              <option key={k} value={k}>
                {i + 1} 枚目 {GLASS_KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            <input
              type="number"
              list="yy-glass-thick"
              value={c.ts[i]}
              onChange={(e) => {
                const ts = [...c.ts];
                ts[i] = e.target.value;
                up({ ts });
              }}
              className={field}
              aria-label={`${i + 1} 枚目の厚さ mm`}
            />
            <span className="text-[10px] text-gray-500">mm</span>
          </label>
        </div>
      ))}
      <datalist id="yy-glass-thick">
        {THICK.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {c.n > 1 && c.inter === 'pvb' && <p className="text-[10px] text-gray-400">等価な単板の厚さ te = 0.866T − 0.268(T = 中間膜を除く合計板厚)。PVB か同等の中間膜で、極端な高温で使わないときの式です。SGP など PVB より硬い中間膜は一体の板に近づくので、この式で見ると安全側の目安になります。</p>}
      {c.n > 1 && c.inter === 'none' && <p className="text-[10px] text-gray-400">中間膜のずれ止めの効果を見ず、曲げを各板の t³ の割合で分け合うとして計算します(NSG 技術資料の「適用範囲外の条件」の計算。安全側)。</p>}
      {c.n === 1 && c.kinds[0] !== 'float' && <p className="text-[10px] text-[#b4402f]">墜落防止の手すりに単板は勧められません。強化ガラスは割れると粒になって全部が抜け落ちます。合わせガラス(強化合わせ)にしてください。</p>}
      {c.kinds.slice(0, c.n).includes('float') && <p className="text-[10px] text-[#b4402f]">フロート板ガラスは許容応力が小さく、割れると鋭い破片になります。手すりには強化・倍強度の合わせガラスを使ってください。</p>}
    </div>
  );
}

/** 自立型の断面の略図(固定部・ガラス・荷重・h) */
function Section({ h, unknown, glass, wind }: { h: string; unknown: Mode; glass: string; wind: boolean }) {
  const top = 28;
  const base = 150;
  const gx = 120;
  return (
    <svg viewBox="0 0 360 200" className="w-full max-w-[420px]" role="img" aria-label="自立型ガラス手すりの断面の略図">
      <line x1={20} y1={base + 30} x2={340} y2={base + 30} stroke="#3b3b3b" strokeWidth={1} />
      {Array.from({ length: 22 }, (_, i) => (
        <line key={i} x1={24 + i * 14} y1={base + 30} x2={16 + i * 14} y2={base + 38} stroke="#8a8a85" strokeWidth={0.6} />
      ))}
      {/* 固定部(アルミの枠) */}
      <path d={`M ${gx - 22} ${base + 30} V ${base - 10} H ${gx - 6} V ${base + 22} H ${gx + 12} V ${base - 10} H ${gx + 28} V ${base + 30} Z`} fill="#e7e7e3" stroke="#3b3b3b" strokeWidth={1} />
      {/* ガラス */}
      <rect x={gx - 4} y={top} width={8} height={base + 22 - top} fill="#d8e9e4" stroke="#2f6f5e" strokeWidth={1} />
      {/* 荷重 */}
      <line x1={gx - 70} y1={top + 4} x2={gx - 10} y2={top + 4} stroke="#2f6f5e" strokeWidth={1.2} />
      <path d={`M ${gx - 10} ${top + 4} l -7 -4 v 8 z`} fill="#2f6f5e" />
      <text x={gx - 72} y={top - 4} fontSize={10} fill="#2f6f5e" fontFamily="monospace">
        w {unknown === 'load' ? '?' : ''}
      </text>
      {wind &&
        [0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line x1={gx + 60} y1={top + 18 + i * 26} x2={gx + 14} y2={top + 18 + i * 26} stroke="#8a8a85" strokeWidth={0.8} />
            <path d={`M ${gx + 14} ${top + 18 + i * 26} l 6 -3 v 6 z`} fill="#8a8a85" />
          </g>
        ))}
      {wind && (
        <text x={gx + 64} y={top + 22} fontSize={9} fill="#8a8a85">
          風圧 q
        </text>
      )}
      {/* h */}
      <line x1={gx + 100} y1={top + 4} x2={gx + 100} y2={base - 10} stroke="#3b3b3b" strokeWidth={0.8} />
      <line x1={gx + 94} y1={top + 4} x2={gx + 106} y2={top + 4} stroke="#3b3b3b" strokeWidth={0.8} />
      <line x1={gx + 94} y1={base - 10} x2={gx + 106} y2={base - 10} stroke="#3b3b3b" strokeWidth={0.8} />
      <text x={gx + 108} y={(top + base) / 2} fontSize={10} fill="#3b3b3b" fontFamily="monospace">
        h {unknown === 'height' ? '?' : h}
      </text>
      <text x={gx + 34} y={base + 8} fontSize={9} fill="#8a8a85">
        固定部の上端
      </text>
      <text x={gx + 10} y={top + 40} fontSize={9} fill="#2f6f5e">
        {unknown === 'glass' ? '構成 ?' : glass}
      </text>
    </svg>
  );
}

function ChecksTable({ checks, title }: { checks: Check[]; title: string }) {
  return (
    <section>
      <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
        <span className="yy-sec__no">—</span>
        <span className="yy-sec__title">{title}</span>
      </h3>
      <table className="w-full text-[11px] border-collapse">
        <thead>
          <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
            <th className="text-left py-1 font-normal">項目</th>
            <th className="text-right py-1 font-normal">値</th>
            <th className="text-right py-1 font-normal">許容</th>
            <th className="text-right py-1 font-normal w-[110px]">検定比</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((c) => (
            <tr key={c.key} className="border-b border-gray-200 align-top">
              <td className="py-1.5 pr-2">
                {c.label}
                <span className="block text-[10px] text-gray-400 font-mono">{c.formula}</span>
              </td>
              <td className="py-1.5 text-right font-mono whitespace-nowrap">
                {fmt(c.value, 2)} {c.unit}
              </td>
              <td className="py-1.5 text-right font-mono whitespace-nowrap">{fmt(c.limit, 2)}</td>
              <td className="py-1.5 text-right">
                <span className={`font-mono ${c.ratio > 1 ? 'text-[#b4402f] font-bold' : ''}`}>{c.ratio.toFixed(2)}</span>
                <span className="block h-px mt-1 bg-gray-200 relative">
                  <span className="absolute left-0 top-0 h-px" style={{ width: `${Math.min(c.ratio, 1) * 100}%`, background: c.ratio > 1 ? '#b4402f' : '#2f6f5e' }} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function GlassHandrailCalc({ type }: { type: GlassType }) {
  const [modeRaw, setMode] = useState<Mode>('check');
  const mode: Mode = MODES[type].some((m) => m.id === modeRaw) ? modeRaw : 'check';
  const [preset, setPreset] = useState('bl150');
  const [w, setW] = useState('1450');
  const [ws, setWs] = useState(String(DEFL_LOAD));
  const [h, setH] = useState('1000');
  const [B, setB] = useState('1200');
  const [pOn, setPOn] = useState(false);
  const [P, setP] = useState('1000');
  const [onEdge, setOnEdge] = useState(true);
  const [windOn, setWindOn] = useState(false);
  const [q, setQ] = useState('1500');
  const [hw, setHw] = useState('1000');
  const [site, setSite] = useState<Site>('edge');
  const [defl, setDefl] = useState('50');
  const [comp, setComp] = useState<CompState>({ n: 2, kinds: ['tempered', 'tempered', 'tempered'], ts: ['10', '10', '8'], inter: 'pvb' });
  // はめ込み
  const [W, setWW] = useState('1100');
  const [Hg, setHg] = useState('800');
  const [support, setSupport] = useState<InfillSupport>('two-posts');
  const [qi, setQi] = useState('1500');
  const [defli, setDefli] = useState('200');

  const lp = LOAD_PRESETS.find((x) => x.id === preset) ?? LOAD_PRESETS[0];
  const c = useMemo(() => toComp(comp), [comp]);
  const compOk = c.plies.every((p) => p.t > 0);

  const cantBase = {
    h: Number(h),
    w: Number(w),
    ws: Number(ws),
    q: windOn ? Number(q) : 0,
    hw: windOn ? Number(hw) : 0,
    B: Number(B),
    P: pOn ? Number(P) : 0,
    onEdge,
    site,
    defl: Number(defl) || 50,
  };

  const res = useMemo(() => {
    if (type === 'infill') {
      const base = { W: Number(W), Hg: Number(Hg), support, q: Number(qi), defl: Number(defli) || 200 };
      if (mode === 'glass') {
        const picks = pickGlass((cc) => checkInfill({ ...base, comp: cc })?.worst.ratio ?? null, comp.inter);
        return { kind: 'pick' as const, picks };
      }
      if (!compOk) return null;
      const r = checkInfill({ ...base, comp: c });
      return r ? { kind: 'infill' as const, r } : null;
    }
    if (mode === 'glass') {
      if (!(cantBase.h > 0 && cantBase.w > 0)) return null;
      const picks = pickGlass((cc) => checkCantilever({ ...cantBase, comp: cc })?.worst.ratio ?? null, comp.inter);
      return { kind: 'pick' as const, picks };
    }
    if (!compOk) return null;
    if (mode === 'height') {
      const l = cantileverMaxHeight({ ...cantBase, comp: c });
      if (!l) return null;
      const r = l.value > 0 ? checkCantilever({ ...cantBase, h: Math.floor(l.value), comp: c }) : null;
      return { kind: 'height' as const, l, r };
    }
    if (mode === 'load') {
      const wm = cantileverMaxLoad({ ...cantBase, comp: c });
      if (wm === null) return null;
      const r = checkCantilever({ ...cantBase, w: Math.floor(wm), comp: c });
      return { kind: 'load' as const, wm, r };
    }
    const r = checkCantilever({ ...cantBase, comp: c });
    return r ? { kind: 'check' as const, r } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, mode, c, compOk, comp.inter, h, w, ws, windOn, q, hw, B, pOn, P, onEdge, site, defl, W, Hg, support, qi, defli]);

  const checks: Check[] | null = res && (res.kind === 'check' || res.kind === 'height' || res.kind === 'load') ? res.r?.checks ?? null : res?.kind === 'infill' ? res.r.checks : null;
  const cant = res && (res.kind === 'check' || res.kind === 'height' || res.kind === 'load') ? res.r : null;

  const head: { label: string; value: string; unit: string; sub: string; text?: boolean; ng?: boolean } = (() => {
    if (!res) return { label: '入力を確かめてください', value: '—', unit: '', sub: '' };
    if (res.kind === 'check' || res.kind === 'infill') {
      const wr = res.r.worst;
      return { label: `いちばん厳しい検討: ${wr.label}`, value: wr.ratio > 1 ? '超える' : '収まる', unit: '', sub: `検定比 ${wr.ratio.toFixed(2)}(${fmt(wr.value, 2)} / ${fmt(wr.limit, 2)} ${wr.unit})`, text: true, ng: wr.ratio > 1 };
    }
    if (res.kind === 'height') return { label: '固定部から荷重点までの高さ h の上限', value: res.l.value > 0 ? fmt(Math.floor(res.l.value)) : '—', unit: 'mm 以下', sub: `決めているのは ${res.l.by}` };
    if (res.kind === 'load') return { label: '耐えられる水平荷重(強さ)', value: fmt(Math.floor(res.wm)), unit: 'N/m', sub: `たわみは ${ws} N/m で別に見る` };
    const p0 = res.picks.find((p) => p.comp.plies.length > 1) ?? res.picks[0];
    return { label: 'いちばん薄い合わせガラス', value: p0 ? compLabel(p0.comp) : '候補なし', unit: '', sub: p0 ? `検定比 ${p0.ratio.toFixed(2)}・${p0.kgm2.toFixed(1)} kg/m²` : '候補の中に足りる構成がありません(高さを下げる・支持を増やす)', text: true };
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4">
      <div className="space-y-3">
        <div className={box}>
          <span className={label}>求めるもの</span>
          <div className="grid grid-cols-2 gap-1">
            {MODES[type].map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setMode(x.id)}
                className={`text-left text-[11px] px-2 py-1.5 border ${mode === x.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
                aria-pressed={mode === x.id}
              >
                {x.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-gray-500">{MODES[type].find((x) => x.id === mode)?.desc}</p>
        </div>

        {type === 'cantilever' ? (
          <>
            <div className={box}>
              <span className={label}>荷重(ガラスの上端・笠木の高さに水平に)</span>
              <select
                value={preset}
                onChange={(e) => {
                  const p = LOAD_PRESETS.find((x) => x.id === e.target.value);
                  setPreset(e.target.value);
                  if (p && p.id !== 'custom') setW(String(p.w));
                }}
                className={field}
              >
                {LOAD_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                    {p.id !== 'custom' ? ` ${p.w.toLocaleString()} N/m` : ''}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Num k="水平荷重 w(N/m)" v={w} set={(x) => { setW(x); setPreset('custom'); }} disabled={mode === 'load'} />
                <Num k="たわみを見る荷重(N/m)" v={ws} set={setWs} />
              </div>
              <label className="flex items-center gap-1 text-[11px]">
                <input type="checkbox" checked={pOn} onChange={(e) => setPOn(e.target.checked)} /> 上端の集中荷重も見る
              </label>
              {pOn && (
                <div className="grid grid-cols-2 gap-2 items-end">
                  <Num k="集中荷重 P(N)" v={P} set={setP} step="10" />
                  <label className="flex items-center gap-1 text-[11px] pb-2">
                    <input type="checkbox" checked={onEdge} onChange={(e) => setOnEdge(e.target.checked)} /> ガラスの端に掛かる
                  </label>
                </div>
              )}
              <p className="text-[10px] text-gray-400">出典: {lp.basis}。笠木(トップレール)がないと、端のガラスは隣から助けを受けられません。集中荷重は固定部まで 45° で広がるとみた目安(端 = h、中ほど = 2h の幅で受ける)。</p>
            </div>

            <div className={box}>
              <span className={label}>寸法</span>
              <div className="grid grid-cols-2 gap-2">
                <Num k="固定部の上端から荷重点まで h(mm)" v={h} set={setH} step="10" disabled={mode === 'height'} />
                <Num k="ガラス 1 枚の幅(mm)" v={B} set={setB} step="10" />
              </div>
              <p className="text-[10px] text-gray-400">h はガラスをくわえる枠・金物の上端から、笠木の上端(人が押す高さ)まで。床からの手すりの高さ 1,100mm から、固定部の高さを引いた値になります。</p>
            </div>

            <div className={box}>
              <label className="flex items-center gap-1 text-[11px] font-bold text-gray-700">
                <input type="checkbox" checked={windOn} onChange={(e) => setWindOn(e.target.checked)} /> 風圧も見る(屋外)
              </label>
              {windOn && (
                <div className="grid grid-cols-2 gap-2">
                  <Num k="風圧力 q(N/m²)" v={q} set={setQ} step="100" />
                  <Num k="風を受ける高さ(固定部より上 mm)" v={hw} set={setHw} step="10" />
                </div>
              )}
              <p className="text-[10px] text-gray-400">風圧力は令 87 条(速度圧 × 風力係数)や外装材の風圧の計算で出した値を入れてください。人が押す荷重とは同時に掛けず、別々に見ます。</p>
            </div>
          </>
        ) : (
          <>
            <div className={box}>
              <span className={label}>ガラスの寸法と支持</span>
              <div className="grid grid-cols-2 gap-2">
                <Num k="幅(支柱の間 mm)" v={W} set={setWW} step="10" />
                <Num k="高さ(mm)" v={Hg} set={setHg} step="10" />
              </div>
              <select value={support} onChange={(e) => setSupport(e.target.value as InfillSupport)} className={field}>
                <option value="two-posts">2 辺支持(左右の支柱で受ける・上下は自由)</option>
                <option value="two-rails">2 辺支持(上の笠木と下の桟で受ける・左右は自由)</option>
                <option value="four">4 辺支持(四周を枠で受ける)</option>
              </select>
            </div>
            <div className={box}>
              <span className={label}>面に掛かる荷重</span>
              <div className="grid grid-cols-2 gap-2">
                <Num k="面荷重 q(N/m²)" v={qi} set={setQi} step="100" />
                <Num k="たわみの限度 a / ○" v={defli} set={setDefli} />
              </div>
              <p className="text-[10px] text-gray-400">屋外は風圧力(令 87 条)を入れてください。人が笠木を押す荷重は笠木と支柱が受けるので、「金属(支柱・笠木)」で別に見ます。たわみの限度は資料に数値がないので、ガラス厚計算と同じ 1/200 を初期値にしています。</p>
            </div>
          </>
        )}

        <div className={box}>
          <span className={label}>ガラス</span>
          {mode === 'glass' ? (
            <>
              <p className="text-[10px] text-gray-500">強化合わせ・倍強度合わせ・フロート合わせ(2 枚)と強化の単板の代表の構成から、足りるものを薄い順に出します。</p>
              <label className="block">
                <span className="block text-[10px] text-gray-500 mb-1">合わせガラスの中間膜</span>
                <select value={comp.inter} onChange={(e) => setComp({ ...comp, inter: e.target.value as Interlayer })} className={field}>
                  <option value="pvb">PVB(等価板厚の式)</option>
                  <option value="none">見ない(各板の荷重分担)</option>
                </select>
              </label>
            </>
          ) : (
            <CompEditor c={comp} set={setComp} />
          )}
          {type === 'cantilever' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] text-gray-500 mb-1">比べる許容応力</span>
                <select value={site} onChange={(e) => setSite(e.target.value as Site)} className={field}>
                  <option value="edge">エッジ(既定)</option>
                  <option value="inPlane">面内</option>
                </select>
              </label>
              <Num k="たわみの限度 h / ○" v={defl} set={setDefl} />
            </div>
          )}
          {type === 'cantilever' && <p className="text-[10px] text-gray-400">固定部の上端に沿った最大の応力は、ガラスの縦の切り口まで同じ大きさで出るので、エッジの許容応力で比べます。たわみの限度は、ガラスが支柱の役をするとみて BL の支柱と同じ h/50 を初期値にしています。</p>}
        </div>
      </div>

      <div className="space-y-3">
        {type === 'cantilever' && <Section h={h} unknown={mode} glass={compOk ? compLabel(c) : ''} wind={windOn} />}
        <div className="max-w-[460px]">
          <DtResult label={head.label} value={head.value} unit={head.unit} sub={head.sub} ng={head.ng} text={head.text}>
            {cant && (
              <>
                <ResultRow k="固定部の曲げ(幅 1m あたり)" v={`${fmt(cant.Mm, 3)} kN·m/m`} />
                <ResultRow k="固定部のせん断(幅 1m あたり)" v={`${fmt(cant.Qm, 3)} kN/m`} />
                {cant.Mpanel > 0 && <ResultRow k="ガラス 1 枚あたり M・Q" v={`${fmt(cant.Mpanel, 3)} kN·m・${fmt(cant.Qpanel, 2)} kN`} />}
                <ResultRow k="等価な単板の厚さ te" v={`${fmt(cant.b.te, 2)} mm(合計 ${fmt(cant.b.T, 1)} mm)`} />
                <ResultRow k="許容応力(短期)" v={cant.b.rows.map((r) => `${fmt(r.fa, 1)}`).join(' / ') + ' N/mm²'} />
              </>
            )}
            {res?.kind === 'infill' && (
              <>
                <ResultRow k="計算に使う辺 a" v={`${fmt(res.r.a)} mm`} />
                <ResultRow k="係数 β・α" v={`${res.r.beta.toFixed(3)}・${res.r.alpha.toFixed(3)}`} />
                <ResultRow k="等価な単板の厚さ te" v={`${fmt(res.r.b.te, 2)} mm`} />
              </>
            )}
            {res?.kind === 'height' && res.l.all.map((x) => <ResultRow key={x.by} k={x.by} v={`${fmt(Math.floor(x.value))} mm${x.by === res.l.by ? '  ← 決まる' : ''}`} />)}
          </DtResult>
        </div>

        {checks && <ChecksTable checks={checks} title={res && res.kind !== 'check' && res.kind !== 'infill' ? '検討の内訳(上限の値で計算し直したもの)' : '検討の内訳'} />}

        {res?.kind === 'pick' && (
          <section>
            <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
              <span className="yy-sec__no">—</span>
              <span className="yy-sec__title">足りるガラスの構成</span>
              <span className="yy-sec__right">薄い順</span>
            </h3>
            {res.picks.length === 0 ? (
              <p className="text-[11px] text-gray-500">候補の中に足りる構成がありません。{type === 'cantilever' ? '高さを下げるか、支柱と笠木で受ける形にしてください。' : '支持を 4 辺にするか、ガラスを小さく割ってください。'}</p>
            ) : (
              <table className="w-full text-[11px] border-collapse">
                <tbody>
                  {/* 墜落防止には合わせガラスを使うので、合わせを先に、単板はあとに並べる */}
                  {[...res.picks.filter((p) => p.comp.plies.length > 1), ...res.picks.filter((p) => p.comp.plies.length === 1)].slice(0, 12).map((p) => (
                    <tr key={compLabel(p.comp)} className="border-b border-gray-200">
                      <td className="py-1 font-mono">
                        {compLabel(p.comp)}
                        {p.comp.plies.length === 1 && <span className="ml-1 text-[10px] text-[#b4402f]">単板</span>}
                      </td>
                      <td className="py-1 text-right font-mono">{p.kgm2.toFixed(1)} kg/m²</td>
                      <td className="py-1 text-right font-mono text-gray-500">比 {p.ratio.toFixed(2)}</td>
                      <td className="py-1 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const n = p.comp.plies.length as 1 | 2 | 3;
                            setComp({ n, kinds: [0, 1, 2].map((i) => p.comp.plies[i]?.kind ?? p.comp.plies[0].kind), ts: [0, 1, 2].map((i) => String(p.comp.plies[i]?.t ?? p.comp.plies[0].t)), inter: p.comp.interlayer });
                            setMode('check');
                          }}
                          className="text-[10px] underline underline-offset-2 text-[#2f6f5e]"
                        >
                          この構成で判定
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="text-[10px] text-gray-400 mt-1">比は検定比の最大(1 以下で足りる)。重さはガラス 2.5 t/m³。メーカーの自立手すりの枠には、くわえられるガラスの厚さと許容荷重の表があるので、その範囲で選んでください。</p>
          </section>
        )}

        <div className="text-[10px] text-gray-500 space-y-1 border-t border-[#3b3b3b] pt-2">
          <p>
            <b>考え方</b> {type === 'cantilever' ? '自立型は、固定部の上端を固定端とした片持ちの板(幅 1mm の帯)として、M = w·h、σ = 6M/t²、δ = 4ws·h³/(E t³)。' : 'はめ込み型は、支柱・笠木・桟で受ける板として NSG 技術資料 5-3 の式(① 四辺単純支持・④ 二辺単純支持の等分布荷重、σ = βqa²/t²、δ = αqa⁴/(Et³))で見ます。4 辺は面中央を面内、2 辺はフリー辺の中央をエッジの許容応力と比べます。'}
            合わせガラスは等価な単板の厚さ te = 0.866T − 0.268 で応力・たわみを出し、許容応力は「合計板厚と同じ厚さのフロートの値」と「各板の値」の低い方(強化・倍強度だけなら各板の低い方)。人が押す荷重・風圧は短期の許容応力で比べます。
          </p>
          <p>
            <b>出典</b> 日本板硝子「ガラス建材総合カタログ 技術資料編」5-3 板ガラスの強度と強度設計(表 3 各種板ガラスの短期・長期許容応力、6 合わせガラス、ヤング率 7.16×10⁴ N/mm²)。荷重は優良住宅部品認定基準「墜落防止手すり」BLS SR:2026 表−6・表−7 と日本アルミ手摺工業会のガイドライン。表の許容応力はメーカーが慣用している値で、保証値ではありません。
          </p>
          <p>
            <b>見ていないもの</b> 固定部の枠・金物・アンカーの耐力(メーカーの許容荷重表で確認)、穴あけボルト止めの孔のまわりの応力(枠を使わない一辺支持は FEM などで確かめるよう AGC が求めています)、人がぶつかる衝撃、熱割れ、強化ガラスの自然破損(ヒートソーク処理)、1 枚が割れたあとの残りの耐力(笠木で隣のガラスに荷重を渡せるか)。この結果は検討の目安で、製品の性能を保証するものではありません。
          </p>
        </div>
      </div>
    </div>
  );
}
