'use client';
/**
 * 構造設計 › 梁の検討(木造・鉄骨造)。2026-12-06
 * 連続梁・跳ね出し・中間ヒンジまで、支点と荷重を自由に置いて剛性マトリクス法で解き(src/lib/beamSolver.ts)、
 * 令82条の荷重の組み合わせで曲げ・せん断・たわみ・横座屈・めり込みを検定する(src/lib/beamDesign.ts)。
 * 「判定」のほか、必要な断面・最大スパン・耐えられる荷重を逆から求める。入力は localStorage(yy-beam:)に残す。
 */
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ResultRow } from '@/components/ui/Sheet';
import DtResult from './DtResult';
import {
  CASE_LABEL,
  GLULAM_GRADES,
  GLULAM_FS,
  LIVE_LOADS,
  LOAD_TARGET_LABEL,
  PRESETS,
  STEEL_E,
  STEEL_FAMILY_LABEL,
  STEEL_G,
  STEEL_GRADES,
  WOOD_SPECIES,
  checkBeam,
  directSection,
  evaluate,
  hSection,
  layout,
  maxLoadFactor,
  maxSpanFactor,
  prepare,
  scaleGeometry,
  scaleLoads,
  searchSteel,
  searchWood,
  snowLoad,
  specSection,
  woodSection,
  type BeamCheck,
  type BeamGeometry,
  type CaseLoad,
  type Candidate,
  type ComboId,
  type DesignOptions,
  type Layout,
  type LoadCase,
  type LoadTarget,
  type Material,
  type PresetId,
  type Section,
  type SteelFamily,
} from '@/lib/beamDesign';
import { SUPPORT_LABEL, extremesIn, sampleBeam, valueAt, type Solution, type SupportKind } from '@/lib/beamSolver';
import { H_BEAM_CATALOG, H_SERIES_LABEL, hCallName, type HSeries } from '@/lib/hBeamCatalog';
import { FAMILY_LABEL, STEEL_CATALOG, WOOD_DEPTHS, WOOD_WIDTHS, shapeName, type CatalogFamily, type ShapeSpec } from '@/lib/steelShapes';

const field = 'w-full text-[12px] px-2 py-1.5';
const label = 'block text-[11px] font-bold text-gray-700 mb-1';
const box = 'bg-gray-50 p-3 border border-[#3b3b3b] space-y-2';
const note = 'text-[10px] text-gray-400';
const warn = 'text-[#b4402f]';
const ACC = '#2f6f5e';
const NG = '#b4402f';

type Mode = 'check' | 'section' | 'span' | 'load';
const MODES: { id: Mode; label: string; desc: string }[] = [
  { id: 'check', label: '判定する', desc: '形・荷重・断面をすべて入れて、曲げ・せん断・たわみ・横座屈・めり込みを見る' },
  { id: 'section', label: '必要な断面', desc: '形と荷重から、足りる断面を軽い順に出す(木材は流通寸法、鋼材は選んだ系列)' },
  { id: 'span', label: '最大スパン', desc: '断面と荷重から、形をそのままの比率で伸ばして、どこまで飛ばせるか' },
  { id: 'load', label: '耐えられる荷重', desc: '形と断面から、積載荷重(などの選んだ荷重)を何倍まで載せられるか' },
];

type LoadType = 'udl' | 'trap' | 'point' | 'moment';
const LOAD_TYPE_LABEL: Record<LoadType, string> = { udl: '等分布', trap: '台形・三角', point: '集中荷重', moment: '集中モーメント' };
type LoadRow = {
  id: number;
  case: LoadCase;
  type: LoadType;
  /** 線荷重(kN/m)で入れるか、面荷重(kN/m²)× 負担幅(m)で入れるか */
  input: 'line' | 'area';
  w1: string;
  w2: string;
  width: string;
  full: boolean;
  a: string;
  b: string;
  P: string;
  M: string;
  x: string;
};

type MatKind = 'wood' | 'glulam' | 'steel';
type SecSrc = 'h' | 'catalog' | 'dims' | 'direct';
type DimKind = 'h' | 'channel' | 'box' | 'pipe' | 'rect';

type St = {
  v: 1;
  mode: Mode;
  preset: PresetId | 'custom';
  spans: string[];
  supports: SupportKind[];
  ovL: string;
  ovR: string;
  hinges: string;
  bearing: string[];
  loads: LoadRow[];
  heavySnow: boolean;
  snowAdj: boolean;
  selfWeight: boolean;
  mat: MatKind;
  species: string;
  woodE: string;
  woodFcv: string;
  woodRho: string;
  glGrade: string;
  glFs: string;
  glFcv: string;
  b: string;
  h: string;
  steelGrade: string;
  secSrc: SecSrc;
  hSeries: HSeries;
  hLabel: string;
  family: CatalogFamily;
  catName: string;
  dimKind: DimKind;
  dH: string;
  dB: string;
  dtw: string;
  dtf: string;
  dt: string;
  dA: string;
  dIx: string;
  dZx: string;
  dAw: string;
  dIy: string;
  dJ: string;
  dIw: string;
  dKgm: string;
  dDepth: string;
  creep: string;
  cantFactor: string;
  t300: boolean;
  tCreep: boolean;
  cap: string;
  lb: string;
  slab: boolean;
  families: SteelFamily[];
  loadTarget: LoadTarget;
  diag: ComboId;
};

const DEFAULT: St = {
  v: 1,
  mode: 'check',
  preset: 'simple',
  spans: ['3640'],
  supports: ['pin', 'roller'],
  ovL: '0',
  ovR: '0',
  hinges: '',
  bearing: ['105', '105'],
  loads: [
    { id: 1, case: 'G', type: 'udl', input: 'area', w1: '1.0', w2: '1.0', width: '1.82', full: true, a: '0', b: '3640', P: '', M: '', x: '' },
    { id: 2, case: 'P', type: 'udl', input: 'area', w1: '1.8', w2: '1.8', width: '1.82', full: true, a: '0', b: '3640', P: '', M: '', x: '' },
  ],
  heavySnow: false,
  snowAdj: true,
  selfWeight: true,
  mat: 'wood',
  species: 'beimatsu',
  woodE: '10000',
  woodFcv: '9.0',
  woodRho: '0.53',
  glGrade: 'E105-F300',
  glFs: '3.0',
  glFcv: '6.0',
  b: '105',
  h: '270', // 105×240 では 3,640 の床梁でたわみが超える(検定比 1.36)。最初の画面は通る断面にする
  steelGrade: 'SN400',
  secSrc: 'h',
  hSeries: 'HN',
  hLabel: 'H-300×150×6.5×9',
  family: 'stkr-rect',
  catName: '',
  dimKind: 'h',
  dH: '300',
  dB: '150',
  dtw: '6',
  dtf: '9',
  dt: '6',
  dA: '',
  dIx: '',
  dZx: '',
  dAw: '',
  dIy: '',
  dJ: '',
  dIw: '',
  dKgm: '',
  dDepth: '',
  creep: '2',
  cantFactor: '2',
  t300: false,
  tCreep: true,
  cap: '',
  lb: '',
  slab: false,
  families: ['HN', 'HM', 'HW', 'stkr-sq', 'stkr-rect', 'channel'],
  loadTarget: 'P',
  diag: 'long',
};

const KEY = 'yy-beam:v1';
function loadState(): St {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const p = JSON.parse(raw) as Partial<St>;
    if (p.v !== 1) return DEFAULT;
    const s = { ...DEFAULT, ...p };
    if (!Array.isArray(s.spans) || !Array.isArray(s.supports) || s.supports.length !== s.spans.length + 1 || !Array.isArray(s.loads) || !Array.isArray(s.bearing)) return DEFAULT;
    return s;
  } catch {
    return DEFAULT;
  }
}

const num = (s: string | undefined) => (s === undefined || s.trim() === '' ? NaN : Number(s));
const fmt = (x: number, d = 0) => (Number.isFinite(x) ? x.toLocaleString('ja-JP', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');
const kN = (n: number, d = 2) => fmt(n / 1000, d);
const kNm = (n: number, d = 2) => fmt(n / 1e6, d);

function Num({ k, v, set, step = '1', disabled, w }: { k: React.ReactNode; v: string; set: (s: string) => void; step?: string; disabled?: boolean; w?: string }) {
  return (
    <label className={`block ${w ?? ''}`}>
      <span className="block text-[10px] text-gray-500 mb-1">{k}</span>
      <input type="number" step={step} value={disabled ? '' : v} placeholder={disabled ? '求める' : undefined} disabled={disabled} onChange={(e) => set(e.target.value)} className={`${field}${disabled ? ' bg-gray-100 text-gray-400' : ''}`} />
    </label>
  );
}

function Sel<T extends string>({ k, v, set, opts }: { k: React.ReactNode; v: T; set: (v: T) => void; opts: { v: T; l: string }[] }) {
  return (
    <label className="block">
      <span className="block text-[10px] text-gray-500 mb-1">{k}</span>
      <select value={v} onChange={(e) => set(e.target.value as T)} className={field}>
        {opts.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );
}

const Tag = ({ children }: { children: React.ReactNode }) => <span className="ml-1 text-[9px] px-1 border border-[#b4402f] text-[#b4402f] align-middle">{children}</span>;

// ─────────────────────────────────────────────────────────────────────────────
// 入力 → 計算の材料
// ─────────────────────────────────────────────────────────────────────────────

function toGeometry(st: St): BeamGeometry {
  return {
    spans: st.spans.map(num),
    supports: st.supports,
    overhangL: num(st.ovL) || 0,
    overhangR: num(st.ovR) || 0,
    hinges: st.hinges
      .split(/[,、\s]+/)
      .map(num)
      .filter((x) => Number.isFinite(x)),
  };
}

/** 荷重の行 → N・mm の荷重。線荷重 w(kN/m)= N/mm。面荷重は kN/m² × 負担幅 m = kN/m */
function rowW(r: LoadRow, which: 1 | 2): number {
  const v = num(which === 1 || r.type === 'udl' ? r.w1 : r.w2);
  return r.input === 'area' ? v * num(r.width) : v;
}
function toLoads(st: St, L: number): { loads: CaseLoad[]; errors: string[] } {
  const loads: CaseLoad[] = [];
  const errors: string[] = [];
  st.loads.forEach((r, i) => {
    const n = `荷重 ${i + 1}`;
    if (r.type === 'udl' || r.type === 'trap') {
      const w1 = rowW(r, 1);
      const w2 = rowW(r, 2);
      const a = r.full ? 0 : num(r.a);
      const b = r.full ? L : num(r.b);
      if (![w1, w2, a, b].every(Number.isFinite)) return errors.push(`${n}: 値を確かめてください`);
      if (!(b > a)) return errors.push(`${n}: 終点 b は始点 a より右にしてください`);
      loads.push({ case: r.case, load: { kind: 'dist', a, b, w1, w2 } });
    } else if (r.type === 'point') {
      const P = num(r.P) * 1000;
      const x = num(r.x);
      if (![P, x].every(Number.isFinite)) return errors.push(`${n}: 値を確かめてください`);
      loads.push({ case: r.case, load: { kind: 'point', x, P } });
    } else {
      const M = num(r.M) * 1e6;
      const x = num(r.x);
      if (![M, x].every(Number.isFinite)) return errors.push(`${n}: 値を確かめてください`);
      loads.push({ case: r.case, load: { kind: 'moment', x, M } });
    }
  });
  return { loads, errors };
}

function toMaterial(st: St): Material | null {
  if (st.mat === 'wood') {
    const s = WOOD_SPECIES.find((x) => x.id === st.species) ?? WOOD_SPECIES[0];
    const E = num(st.woodE);
    const Fcv = num(st.woodFcv);
    if (!(E > 0 && Fcv > 0)) return null;
    return { kind: 'wood', name: `${s.label}(製材 無等級材)`, Fb: s.Fb, Fs: s.Fs, Fcv, E, glulam: false };
  }
  if (st.mat === 'glulam') {
    const g = GLULAM_GRADES.find((x) => x.id === st.glGrade) ?? GLULAM_GRADES[0];
    const Fs = num(st.glFs);
    const Fcv = num(st.glFcv);
    if (!(Fs > 0 && Fcv > 0)) return null;
    return { kind: 'wood', name: `集成材 ${g.id}(対称異等級構成)`, Fb: g.Fb, Fs, Fcv, E: g.E, glulam: true };
  }
  const g = STEEL_GRADES.find((x) => x.id === st.steelGrade) ?? STEEL_GRADES[0];
  return { kind: 'steel', name: g.id, F: g.F, E: STEEL_E, G: STEEL_G };
}

function catalogItems(family: CatalogFamily) {
  return STEEL_CATALOG.filter((x) => x.family === family);
}

function toSection(st: St): Section | null {
  if (st.mat !== 'steel') {
    const b = num(st.b);
    const h = num(st.h);
    const rho = num(st.woodRho);
    if (!(b > 0 && h > 0 && rho >= 0)) return null;
    return woodSection(b, h, rho);
  }
  if (st.secSrc === 'h') {
    const e = H_BEAM_CATALOG.find((x) => x.label === st.hLabel);
    return e ? hSection(e) : null;
  }
  if (st.secSrc === 'catalog') {
    const items = catalogItems(st.family);
    const it = items.find((x) => shapeName(x.spec) === st.catName) ?? items[0];
    return it ? specSection(it.spec, it.family) : null;
  }
  if (st.secSrc === 'dims') {
    const H = num(st.dH);
    const B = num(st.dB);
    const tw = num(st.dtw);
    const tf = num(st.dtf);
    const t = num(st.dt);
    let spec: ShapeSpec | null = null;
    if (st.dimKind === 'h') spec = { kind: 'h', H, B, tw, tf };
    else if (st.dimKind === 'channel') spec = { kind: 'channel', H, B, tw, tf };
    else if (st.dimKind === 'box') spec = { kind: 'box', H, B, t };
    else if (st.dimKind === 'pipe') spec = { kind: 'pipe', D: H, t };
    else spec = { kind: 'rect', b: B, h: H };
    const vals = st.dimKind === 'h' || st.dimKind === 'channel' ? [H, B, tw, tf] : st.dimKind === 'rect' ? [H, B] : st.dimKind === 'pipe' ? [H, t] : [H, B, t];
    if (!vals.every((x) => x > 0)) return null;
    return specSection(spec, 'dims');
  }
  const opt = (s: string, k: number) => (Number.isFinite(num(s)) ? num(s) * k : undefined);
  return directSection({
    A: num(st.dA) * 100,
    Ix: num(st.dIx) * 1e4,
    Zx: num(st.dZx) * 1e3,
    Aw: num(st.dAw) * 100,
    Iy: opt(st.dIy, 1e4),
    J: opt(st.dJ, 1e4),
    Iw: opt(st.dIw, 1e6),
    kgm: num(st.dKgm) || 0,
    depth: opt(st.dDepth, 1),
  });
}

function toOptions(st: St, mat: Material | null): DesignOptions {
  const cap = num(st.cap);
  const lb = num(st.lb);
  return {
    heavySnow: st.heavySnow,
    snowAdj: st.snowAdj,
    selfWeight: st.selfWeight,
    creep: num(st.creep) > 0 ? num(st.creep) : mat?.kind === 'steel' ? 1 : 2,
    cantFactor: num(st.cantFactor) > 0 ? num(st.cantFactor) : 2,
    target300: st.t300,
    targetCreep: st.tCreep,
    capMm: cap > 0 ? cap : null,
    lb: lb > 0 ? lb : null,
    slab: st.slab,
    bearing: st.bearing.map((s) => (num(s) > 0 ? num(s) : null)),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 図
// ─────────────────────────────────────────────────────────────────────────────

const W = 720;
const PADL = 46;
const PADR = 104;

function BeamFigure({ lay, loads }: { lay: Layout; loads: CaseLoad[] }) {
  const L = lay.L;
  const X = (x: number) => PADL + (x / L) * (W - PADL - PADR);
  const yb = 112;
  const dists = loads.filter((c) => c.load.kind === 'dist');
  const maxW = Math.max(1e-9, ...dists.map((c) => (c.load.kind === 'dist' ? Math.max(Math.abs(c.load.w1), Math.abs(c.load.w2)) : 0)));
  const band = Math.min(20, 66 / Math.max(1, dists.length));
  const pts = [...new Set([0, ...lay.supports.map((s) => s.x), L].map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const hatch = (x: number, y: number, n: number, dx: number, dy: number) =>
    Array.from({ length: n }, (_, i) => <line key={i} x1={x + i * dx} y1={y + i * dy} x2={x + i * dx - 5} y2={y + i * dy + 5} stroke="#8a8a85" strokeWidth={0.6} />);
  return (
    <svg viewBox={`0 0 ${W} 178`} className="w-full" role="img" aria-label="梁と支点と荷重の図(縮尺どおり)">
      {/* 分布荷重(行ごとに帯を分けて描く。高さは強さに比例) */}
      {dists.map((c, i) => {
        if (c.load.kind !== 'dist') return null;
        const base = yb - 6 - i * band;
        const h = band - 5;
        const y1 = base - (Math.abs(c.load.w1) / maxW) * h;
        const y2 = base - (Math.abs(c.load.w2) / maxW) * h;
        const xa = X(c.load.a);
        const xb2 = X(c.load.b);
        const dash = c.case === 'S' ? '3 2' : undefined;
        const col = c.case === 'P' ? ACC : c.case === 'S' ? '#3b3b3b' : '#6b6b66';
        const n = Math.max(2, Math.round((xb2 - xa) / 24));
        return (
          <g key={`d${i}`}>
            <polygon points={`${xa},${base} ${xa},${y1} ${xb2},${y2} ${xb2},${base}`} fill={col} fillOpacity={0.06} stroke={col} strokeWidth={0.8} strokeDasharray={dash} />
            {Array.from({ length: n + 1 }, (_, k) => {
              const xx = xa + ((xb2 - xa) * k) / n;
              return <line key={k} x1={xx} y1={y1 + ((y2 - y1) * k) / n} x2={xx} y2={base} stroke={col} strokeWidth={0.5} />;
            })}
            <text x={xb2 + 3} y={Math.min(y1, y2) + 7} fontSize={9} fill={col} fontFamily="monospace">
              {c.case} {fmt(c.load.w1, 2)}
              {c.load.w2 !== c.load.w1 ? `→${fmt(c.load.w2, 2)}` : ''} kN/m
            </text>
          </g>
        );
      })}
      {/* 集中荷重・モーメント */}
      {loads.map((c, i) => {
        if (c.load.kind === 'point') {
          const x = X(c.load.x);
          const up = c.load.P < 0;
          return (
            <g key={`p${i}`}>
              <line x1={x} y1={up ? yb + 4 : 18} x2={x} y2={up ? yb + 34 : yb - 3} stroke={ACC} strokeWidth={1.2} />
              {up ? <polygon points={`${x},${yb + 3} ${x - 3},${yb + 10} ${x + 3},${yb + 10}`} fill={ACC} /> : <polygon points={`${x},${yb - 2} ${x - 3},${yb - 9} ${x + 3},${yb - 9}`} fill={ACC} />}
              <text x={x + 4} y={up ? yb + 34 : 22} fontSize={9} fill={ACC} fontFamily="monospace">
                {c.case} {fmt(c.load.P / 1000, 2)} kN
              </text>
            </g>
          );
        }
        if (c.load.kind === 'moment') {
          const x = X(c.load.x);
          const cw = c.load.M >= 0;
          return (
            <g key={`m${i}`}>
              <path d={`M ${x - 10} ${yb - 4} A 11 11 0 1 1 ${x + 10} ${yb - 4}`} fill="none" stroke={ACC} strokeWidth={1} />
              {cw ? <polygon points={`${x + 10},${yb - 4} ${x + 6},${yb - 11} ${x + 13},${yb - 10}`} fill={ACC} /> : <polygon points={`${x - 10},${yb - 4} ${x - 6},${yb - 11} ${x - 13},${yb - 10}`} fill={ACC} />}
              <text x={x + 12} y={yb - 18} fontSize={9} fill={ACC} fontFamily="monospace">
                {c.case} {fmt(c.load.M / 1e6, 2)} kN·m
              </text>
            </g>
          );
        }
        return null;
      })}
      {/* 梁 */}
      <line x1={X(0)} y1={yb} x2={X(L)} y2={yb} stroke="#2b2b2b" strokeWidth={2.5} />
      {lay.hinges.map((h, i) => (
        <circle key={`h${i}`} cx={X(h)} cy={yb} r={3.2} fill="#fff" stroke="#2b2b2b" strokeWidth={1} />
      ))}
      {/* 支点 */}
      {lay.supports.map((s, i) => {
        const x = X(s.x);
        if (s.kind === 'free') return <line key={i} x1={x} y1={yb - 4} x2={x} y2={yb + 4} stroke="#8a8a85" strokeWidth={0.8} />;
        if (s.kind === 'fixed') {
          const left = s.x < 1e-6;
          const right = s.x > L - 1e-6;
          if (left || right) {
            const dx = left ? -1 : 1;
            return (
              <g key={i}>
                <line x1={x} y1={yb - 14} x2={x} y2={yb + 14} stroke="#2b2b2b" strokeWidth={1.4} />
                {Array.from({ length: 6 }, (_, k) => (
                  <line key={k} x1={x} y1={yb - 12 + k * 5} x2={x + dx * 6} y2={yb - 7 + k * 5} stroke="#8a8a85" strokeWidth={0.6} />
                ))}
              </g>
            );
          }
          return <rect key={i} x={x - 5} y={yb - 9} width={10} height={18} fill="#2b2b2b" fillOpacity={0.15} stroke="#2b2b2b" strokeWidth={1} />;
        }
        return (
          <g key={i}>
            <polygon points={`${x},${yb + 2} ${x - 7},${yb + 14} ${x + 7},${yb + 14}`} fill="#fff" stroke="#2b2b2b" strokeWidth={1} />
            {s.kind === 'roller' ? (
              <>
                <circle cx={x - 4} cy={yb + 17} r={2.2} fill="#fff" stroke="#2b2b2b" strokeWidth={0.8} />
                <circle cx={x + 4} cy={yb + 17} r={2.2} fill="#fff" stroke="#2b2b2b" strokeWidth={0.8} />
                <line x1={x - 10} y1={yb + 20} x2={x + 10} y2={yb + 20} stroke="#2b2b2b" strokeWidth={0.8} />
              </>
            ) : (
              <>
                <line x1={x - 10} y1={yb + 14} x2={x + 10} y2={yb + 14} stroke="#2b2b2b" strokeWidth={0.8} />
                {hatch(x - 6, yb + 14, 4, 4, 0)}
              </>
            )}
          </g>
        );
      })}
      {/* 寸法 */}
      {pts.slice(1).map((x, i) => {
        const x0 = pts[i];
        const y = 160;
        return (
          <g key={`dim${i}`}>
            <line x1={X(x0)} y1={y} x2={X(x)} y2={y} stroke="#3b3b3b" strokeWidth={0.6} />
            <line x1={X(x0)} y1={y - 4} x2={X(x0)} y2={y + 4} stroke="#3b3b3b" strokeWidth={0.6} />
            <line x1={X(x)} y1={y - 4} x2={X(x)} y2={y + 4} stroke="#3b3b3b" strokeWidth={0.6} />
            <text x={(X(x0) + X(x)) / 2} y={y - 4} fontSize={10} textAnchor="middle" fill="#3b3b3b" fontFamily="monospace">
              {fmt(x - x0)}
            </text>
          </g>
        );
      })}
      <text x={X(L)} y={175} fontSize={9} textAnchor="end" fill="#8a8a85" fontFamily="monospace">
        全長 {fmt(L)} mm
      </text>
    </svg>
  );
}

type DiagKind = 'Q' | 'M' | 'v';
function Diagram({ sol, lay, kind }: { sol: Solution; lay: Layout; kind: DiagKind }) {
  const L = lay.L;
  const X = (x: number) => PADL + (x / L) * (W - PADL - PADR);
  const H = 140;
  const y0 = 74;
  const s = useMemo(() => sampleBeam(sol, 480), [sol]);
  const val = (p: { Q: number; M: number; v: number }) => (kind === 'Q' ? p.Q / 1000 : kind === 'M' ? p.M / 1e6 : p.v);
  const maxAbs = Math.max(1e-12, ...s.map((p) => Math.abs(val(p))));
  // Q は正を上、M は下端引張(正)を下(引張側に描く)、たわみは下向き(正)を下
  const sign = kind === 'Q' ? -1 : 1;
  const sc = 44 / maxAbs;
  const Y = (v: number) => y0 + sign * v * sc;
  const d = s.map((p, i) => `${i ? 'L' : 'M'} ${X(p.x).toFixed(1)} ${Y(val(p)).toFixed(1)}`).join(' ');
  const area = `${d} L ${X(L)} ${y0} L ${X(0)} ${y0} Z`;
  const unit = kind === 'Q' ? 'kN' : kind === 'M' ? 'kN·m' : 'mm';
  // ラベル: 区間(スパン・跳ね出し)ごとの最大・最小と、支点の値
  const labels: { x: number; v: number }[] = [];
  for (const sg of lay.segments) {
    const ex = extremesIn(sol, sg.xa, sg.xb);
    if (kind === 'M') {
      if (ex.Mpos.value > maxAbs * 1e6 * 0.02) labels.push({ x: ex.Mpos.x, v: ex.Mpos.value / 1e6 });
      if (-ex.Mneg.value > maxAbs * 1e6 * 0.02) labels.push({ x: ex.Mneg.x, v: ex.Mneg.value / 1e6 });
    } else if (kind === 'v') {
      if (Math.abs(ex.vAbs.value) > maxAbs * 0.02) labels.push({ x: ex.vAbs.x, v: ex.vAbs.value });
    }
  }
  if (kind === 'Q') {
    for (const sp of lay.supports) {
      if (sp.kind === 'free') continue;
      for (const side of ['L', 'R'] as const) {
        if ((side === 'L' && sp.x < 1e-6) || (side === 'R' && sp.x > L - 1e-6)) continue;
        const q = valueAt(sol, sp.x, side).Q / 1000;
        if (Math.abs(q) > maxAbs * 0.02) labels.push({ x: sp.x + (side === 'L' ? -1e-6 : 1e-6), v: q });
      }
    }
  }
  const seen: { x: number; v: number }[] = [];
  const uniq = labels.filter((l) => {
    if (seen.some((o) => Math.abs(X(o.x) - X(l.x)) < 18 && Math.abs(o.v - l.v) < maxAbs * 0.05)) return false;
    seen.push(l);
    return true;
  });
  const title = kind === 'Q' ? 'せん断力図 Q(上が正)' : kind === 'M' ? '曲げモーメント図 M(引張側に描く: 下が下端引張 = 正)' : 'たわみ図 δ(下向きが正)';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title}>
      <text x={4} y={11} fontSize={10} fill="#3b3b3b">
        {title}
      </text>
      <path d={area} fill={ACC} fillOpacity={0.07} stroke="none" />
      <line x1={X(0)} y1={y0} x2={X(L)} y2={y0} stroke="#3b3b3b" strokeWidth={0.8} />
      {lay.supports
        .filter((sp) => sp.kind !== 'free')
        .map((sp, i) => (
          <line key={i} x1={X(sp.x)} y1={y0 - 52} x2={X(sp.x)} y2={y0 + 52} stroke="#d0d0cc" strokeWidth={0.5} strokeDasharray="2 2" />
        ))}
      <path d={d} fill="none" stroke={ACC} strokeWidth={1.1} />
      {uniq.map((l, i) => {
        const x = X(l.x);
        const y = Y(l.v);
        const below = y >= y0;
        const anchor = x < PADL + 30 ? 'start' : x > W - PADR - 30 ? 'end' : 'middle';
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={1.8} fill={ACC} />
            <text x={x} y={below ? y + 11 : y - 4} fontSize={9.5} textAnchor={anchor} fill="#2b2b2b" fontFamily="monospace">
              {fmt(l.v, 2)}
            </text>
          </g>
        );
      })}
      <text x={W - 4} y={11} fontSize={9} textAnchor="end" fill="#8a8a85" fontFamily="monospace">
        {unit}
      </text>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 本体
// ─────────────────────────────────────────────────────────────────────────────

const subscribe = () => () => {};

export default function BeamCalc() {
  // localStorage を初回の描画で読むので、サーバーの描画と食い違わないよう、クライアントだけで描く
  const client = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!client) return <div className="p-4 text-[12px] text-gray-500">読み込み中…</div>;
  return <BeamCalcBody />;
}

type Out =
  | { kind: 'error'; reason: string }
  | { kind: 'check'; lay: Layout; loads: CaseLoad[]; r: BeamCheck; sec: Section }
  | { kind: 'section'; lay: Layout; loads: CaseLoad[]; r: BeamCheck | null; sec: Section | null; cands: Candidate[] }
  | { kind: 'span'; lay: Layout; loads: CaseLoad[]; r: BeamCheck | null; sec: Section; factor: number | null; by: string; reason?: string }
  | { kind: 'load'; lay: Layout; loads: CaseLoad[]; r: BeamCheck | null; sec: Section; factor: number | null; by: string; reason?: string };

function BeamCalcBody() {
  const [st, setSt] = useState<St>(loadState);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {
      // 保存できない環境(プライベートブラウズ等)では何もしない
    }
  }, [st]);
  const up = (p: Partial<St>) => setSt((s) => ({ ...s, ...p }));
  const upLoad = (id: number, p: Partial<LoadRow>) => setSt((s) => ({ ...s, loads: s.loads.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

  const geo = useMemo(() => toGeometry(st), [st]);
  const mat = useMemo(() => toMaterial(st), [st]);
  const sec = useMemo(() => toSection(st), [st]);
  const opt = useMemo(() => toOptions(st, mat), [st, mat]);
  const species = WOOD_SPECIES.find((x) => x.id === st.species) ?? WOOD_SPECIES[0];

  const out: Out = useMemo(() => {
    const lay = layout(geo);
    if ('error' in lay) return { kind: 'error', reason: lay.error };
    const { loads, errors } = toLoads(st, lay.L);
    if (errors.length) return { kind: 'error', reason: errors.join(' / ') };
    if (!mat) return { kind: 'error', reason: '材料の値(E・Fs・Fcv)を確かめてください' };
    if (st.mode === 'section') {
      const p = prepare(geo, loads);
      if (!p.ok) return { kind: 'error', reason: p.reason };
      const cands = mat.kind === 'wood' ? searchWood(p.pre, mat, opt, num(st.woodRho) || 0) : searchSteel(p.pre, mat, opt, st.families);
      const first = cands.find((c) => c.ratio <= 1) ?? null;
      return { kind: 'section', lay, loads, cands, sec: first?.sec ?? null, r: first ? evaluate(p.pre, mat, first.sec, opt) : null };
    }
    if (!sec) return { kind: 'error', reason: '断面の寸法・性能を確かめてください' };
    if (st.mode === 'span') {
      const m = maxSpanFactor(geo, loads, mat, sec, opt);
      if (!m.ok) {
        const c = checkBeam(geo, loads, mat, sec, opt);
        return { kind: 'span', lay, loads, sec, r: c.ok ? c.r : null, factor: null, by: '', reason: m.reason };
      }
      const g2 = scaleGeometry(geo, m.value);
      const l2 = scaleLoads(loads, m.value);
      const c = checkBeam(g2, l2, mat, sec, opt);
      const lay2 = layout(g2);
      return { kind: 'span', lay: 'error' in lay2 ? lay : lay2, loads: l2, sec, r: c.ok ? c.r : null, factor: m.value, by: m.by };
    }
    const p = prepare(geo, loads);
    if (!p.ok) return { kind: 'error', reason: p.reason };
    if (st.mode === 'load') {
      const m = maxLoadFactor(p.pre, mat, sec, opt, st.loadTarget);
      if (!m.ok) return { kind: 'load', lay, loads, sec, r: evaluate(p.pre, mat, sec, opt), factor: null, by: '', reason: m.reason };
      const t = st.loadTarget;
      const factors = { G: t === 'all' ? m.value : 1, P: m.value, S: t === 'P' ? 1 : m.value };
      return { kind: 'load', lay, loads, sec, r: evaluate(p.pre, mat, sec, { ...opt, factors }), factor: m.value, by: m.by };
    }
    return { kind: 'check', lay, loads, r: evaluate(p.pre, mat, sec, opt), sec };
  }, [geo, st, mat, sec, opt]);

  const r = out.kind === 'error' ? null : out.r;
  const shownSec = out.kind === 'error' ? null : out.sec;
  const diagCombo = r ? (r.combos.find((c) => c.combo.id === st.diag) ?? r.combos[0]) : null;
  const ng = out.kind === 'check' && !!r?.worst && r.worst.ratio > 1;

  const head: { label: string; value: string; unit: string; sub: string; text?: boolean } = (() => {
    if (out.kind === 'error') return { label: '計算できません', value: '—', unit: '', sub: out.reason };
    if (out.kind === 'check') {
      const w = out.r.worst;
      if (!w) return { label: '荷重がありません', value: '—', unit: '', sub: '' };
      return { label: `いちばん厳しい検討: ${w.label}(${w.combo})`, value: w.ratio > 1 ? '超える' : '収まる', unit: '', sub: `検定比 ${w.ratio.toFixed(2)}(${fmt(w.value, 2)} / ${fmt(w.limit, 2)} ${w.unit})`, text: true };
    }
    if (out.kind === 'section') {
      if (!out.sec || !out.r) return { label: '必要な断面', value: '候補なし', unit: '', sub: '候補の中に足りる断面がありません。スパンを短くする・支点を足す・材料を上げてください', text: true };
      return { label: `いちばん軽い断面(${mat?.kind === 'steel' ? '鋼材' : '木材'})`, value: out.sec.name, unit: '', sub: `検定比 ${out.r.worst?.ratio.toFixed(2) ?? '—'}・${fmt(out.sec.kgm, 1)} kg/m。決めているのは ${out.r.worst?.label ?? ''}(${out.r.worst?.combo ?? ''})`, text: true };
    }
    if (out.kind === 'span') {
      if (out.factor === null) return { label: '最大スパン', value: '—', unit: '', sub: out.reason ?? '' };
      const sp = geo.spans.length ? geo.spans : [geo.overhangR || geo.overhangL];
      const main = Math.max(...sp) * out.factor;
      return { label: geo.spans.length > 1 ? '最大スパン(いちばん長いスパン)' : geo.spans.length ? '最大スパン' : '最大の跳ね出し', value: fmt(Math.floor(main)), unit: 'mm まで', sub: `形の比率はそのまま(倍率 ${out.factor.toFixed(3)})。決めているのは ${out.by}` };
    }
    if (out.factor === null) return { label: '耐えられる荷重', value: '—', unit: '', sub: out.reason ?? '' };
    return { label: `耐えられる荷重の倍率(${LOAD_TARGET_LABEL[st.loadTarget]})`, value: `× ${out.factor.toFixed(2)}`, unit: '', sub: `入力した値の ${out.factor.toFixed(2)} 倍まで。決めているのは ${out.by}`, text: true };
  })();

  // 結果をコピー(タブ区切り)
  const copy = async () => {
    if (!r) return;
    const lines: string[] = [];
    lines.push(['梁の検討', head.label, head.value, head.sub].join('\t'));
    if (mat) lines.push(['材料', mat.name].join('\t'));
    if (shownSec) lines.push(['断面', shownSec.name, `A ${fmt(shownSec.A, 0)} mm²`, `I ${fmt(shownSec.Ix / 1e4, 1)} cm⁴`, `Z ${fmt(shownSec.Zx / 1e3, 1)} cm³`, `${fmt(shownSec.kgm, 2)} kg/m`].join('\t'));
    lines.push('');
    lines.push(['項目', '組み合わせ', '値', '許容', '単位', '検定比', '式', '許容の式', '位置'].join('\t'));
    for (const c of r.rows) lines.push([c.label, c.combo, c.value.toFixed(3), c.limit.toFixed(3), c.unit, c.ratio.toFixed(3), c.formula, c.limitText, c.where].join('\t'));
    lines.push('');
    lines.push(['支点', '位置 mm', '種類', 'G kN', 'P kN', 'S kN', ...r.combos.map((c) => `${c.combo.label} kN`), ...r.combos.map((c) => `${c.combo.label} M kN·m`)].join('\t'));
    r.reactions.forEach((x, i) =>
      lines.push([`${i + 1}`, x.x.toFixed(0), SUPPORT_LABEL[x.kind], kN(x.byCase.G.R), kN(x.byCase.P.R), kN(x.byCase.S.R), ...x.byCombo.map((c) => kN(c.R)), ...x.byCombo.map((c) => kNm(c.M))].join('\t')),
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const setPreset = (id: PresetId) => {
    const p = PRESETS.find((x) => x.id === id)!;
    const base = num(st.spans[0]) > 0 ? num(st.spans[0]) : num(st.ovR) > 0 ? num(st.ovR) : 3640;
    const g = p.make(base);
    up({
      preset: id,
      spans: g.spans.map((x) => String(Math.round(x))),
      supports: g.supports,
      ovL: String(g.overhangL),
      ovR: String(g.overhangR),
      hinges: '',
      bearing: g.supports.map((_, i) => st.bearing[i] ?? '105'),
    });
  };
  const addSpan = () => {
    if (st.spans.length >= 5) return;
    up({ preset: 'custom', spans: [...st.spans, st.spans[st.spans.length - 1] ?? '3640'], supports: [...st.supports, 'roller'], bearing: [...st.bearing, '105'] });
  };
  const removeSpan = (i: number) => {
    if (st.spans.length === 0) return;
    up({ preset: 'custom', spans: st.spans.filter((_, k) => k !== i), supports: st.supports.filter((_, k) => k !== i + 1), bearing: st.bearing.filter((_, k) => k !== i + 1) });
  };
  const addLoad = (p: Partial<LoadRow> = {}) => {
    const id = Math.max(0, ...st.loads.map((r) => r.id)) + 1;
    const L = 'error' in layout(geo) ? 3640 : (layout(geo) as Layout).L;
    up({ loads: [...st.loads, { id, case: 'G', type: 'udl', input: 'line', w1: '1.0', w2: '1.0', width: '1.82', full: true, a: '0', b: String(Math.round(L)), P: '10', M: '5', x: String(Math.round(L / 2)), ...p }] });
  };
  const putArea = (c: LoadCase, kNm2: number) => {
    const row = st.loads.find((r) => r.case === c && (r.type === 'udl' || r.type === 'trap') && r.input === 'area');
    if (row) upLoad(row.id, { w1: String(kNm2), w2: String(kNm2) });
    else addLoad({ case: c, input: 'area', w1: String(kNm2), w2: String(kNm2) });
  };
  const [snow, setSnow] = useState({ d: '30', u: '20', deg: '0' });
  const sLoad = snowLoad(num(snow.d), num(snow.u), num(snow.deg));

  const hCalls = [...new Set(H_BEAM_CATALOG.filter((e) => e.series === st.hSeries).map(hCallName))];
  const curH = H_BEAM_CATALOG.find((e) => e.label === st.hLabel);
  const curCall = curH && curH.series === st.hSeries ? hCallName(curH) : hCalls[0];
  const hSizes = H_BEAM_CATALOG.filter((e) => e.series === st.hSeries && hCallName(e) === curCall);
  const catItems = catalogItems(st.family);
  const isWood = st.mat !== 'steel';
  const layOk = !('error' in layout(geo));
  const curLay = layOk ? (layout(geo) as Layout) : null;

  return (
    <div className="p-4 text-[12px] text-gray-700">
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 print:block">
        <div className="space-y-3">
          <div className={`${box} print:hidden`}>
            <span className={label}>求めるもの</span>
            <div className="grid grid-cols-2 gap-1">
              {MODES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => up({ mode: x.id })}
                  className={`text-left text-[11px] px-2 py-1.5 border ${st.mode === x.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
                  aria-pressed={st.mode === x.id}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-gray-500">{MODES.find((x) => x.id === st.mode)?.desc}</p>
          </div>

          {/* 形 */}
          <div className={box}>
            <span className={label}>形(支点とスパン)</span>
            <div className="grid grid-cols-2 gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreset(p.id)}
                  className={`text-left text-[11px] px-2 py-1 border ${st.preset === p.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="space-y-1 pt-1">
              {st.supports.map((k, i) => (
                <React.Fragment key={i}>
                  <div className={`grid ${isWood ? 'grid-cols-[1fr_1fr]' : 'grid-cols-1'} gap-2 items-end`}>
                    <Sel<SupportKind>
                      k={`支点 ${i + 1}`}
                      v={k}
                      set={(v) => up({ preset: 'custom', supports: st.supports.map((x, j) => (j === i ? v : x)) })}
                      opts={(['fixed', 'pin', 'roller', 'free'] as SupportKind[]).map((v) => ({ v, l: SUPPORT_LABEL[v] }))}
                    />
                    {isWood && <Num k="支持長さ(めり込み)mm" v={st.bearing[i] ?? ''} set={(v) => up({ bearing: st.supports.map((_, j) => (j === i ? v : (st.bearing[j] ?? ''))) })} />}
                  </div>
                  {i < st.spans.length && (
                    <div className="grid grid-cols-[1fr_auto] gap-2 items-end pl-3 border-l border-gray-300">
                      <Num k={`第 ${i + 1} スパン(mm)`} v={st.spans[i]} set={(v) => up({ preset: 'custom', spans: st.spans.map((x, j) => (j === i ? v : x)) })} step="10" disabled={st.mode === 'span'} />
                      <button type="button" onClick={() => removeSpan(i)} className="text-[10px] px-2 py-1.5 border border-gray-300 bg-white text-gray-500" title="このスパンを消す">
                        消す
                      </button>
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Num k="左の跳ね出し(mm)" v={st.ovL} set={(v) => up({ preset: 'custom', ovL: v })} step="10" disabled={st.mode === 'span'} />
              <Num k="右の跳ね出し(mm)" v={st.ovR} set={(v) => up({ preset: 'custom', ovR: v })} step="10" disabled={st.mode === 'span'} />
            </div>
            <label className="block">
              <span className="block text-[10px] text-gray-500 mb-1">中間ヒンジの位置(左端から mm、カンマ区切り。無ければ空)</span>
              <input type="text" value={st.hinges} onChange={(e) => up({ preset: 'custom', hinges: e.target.value })} className={field} placeholder="例 4500" />
            </label>
            <div className="flex items-center gap-2">
              <button type="button" onClick={addSpan} disabled={st.spans.length >= 5} className="text-[11px] px-2 py-1 border border-gray-300 bg-white text-gray-600 disabled:text-gray-300">
                ＋ スパンを足す(5 まで)
              </button>
              {curLay && <span className="text-[10px] text-gray-500 font-mono">全長 {fmt(curLay.L)} mm</span>}
            </div>
            <p className={note}>ピン・ローラーは鉛直だけ止める(この梁は軸力を見ないので同じ扱い)。固定は回転も止める。自由は支点なし。片持ちのたわみは L = {st.cantFactor || 2} × 跳ね出しの長さで比べます(下の「たわみ」で変えられる)。</p>
          </div>

          {/* 荷重 */}
          <div className={box}>
            <span className={label}>荷重</span>
            {st.loads.map((rw, i) => (
              <div key={rw.id} className="border-t border-gray-300 pt-2 space-y-1.5">
                <div className="grid grid-cols-[auto_1fr_1fr_auto] gap-1.5 items-end">
                  <span className="text-[10px] text-gray-500 font-mono pb-2">{String(i + 1).padStart(2, '0')}</span>
                  <Sel<LoadCase> k="種類" v={rw.case} set={(v) => upLoad(rw.id, { case: v })} opts={(['G', 'P', 'S'] as LoadCase[]).map((v) => ({ v, l: CASE_LABEL[v] }))} />
                  <Sel<LoadType> k="形" v={rw.type} set={(v) => upLoad(rw.id, { type: v })} opts={(Object.keys(LOAD_TYPE_LABEL) as LoadType[]).map((v) => ({ v, l: LOAD_TYPE_LABEL[v] }))} />
                  <button type="button" onClick={() => up({ loads: st.loads.filter((x) => x.id !== rw.id) })} className="text-[10px] px-2 py-1.5 border border-gray-300 bg-white text-gray-500" aria-label={`荷重 ${i + 1} を消す`}>
                    消す
                  </button>
                </div>
                {(rw.type === 'udl' || rw.type === 'trap') && (
                  <>
                    <div className="flex gap-3 text-[11px]">
                      <label className="flex items-center gap-1">
                        <input type="radio" checked={rw.input === 'area'} onChange={() => upLoad(rw.id, { input: 'area' })} /> 面荷重 × 負担幅
                      </label>
                      <label className="flex items-center gap-1">
                        <input type="radio" checked={rw.input === 'line'} onChange={() => upLoad(rw.id, { input: 'line' })} /> 線荷重
                      </label>
                    </div>
                    <div className={`grid ${rw.type === 'trap' ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                      <Num k={rw.type === 'trap' ? `始点 w1(${rw.input === 'area' ? 'kN/m²' : 'kN/m'})` : rw.input === 'area' ? 'kN/m²' : 'kN/m'} v={rw.w1} set={(v) => upLoad(rw.id, { w1: v })} step="0.1" />
                      {rw.type === 'trap' && <Num k={`終点 w2(${rw.input === 'area' ? 'kN/m²' : 'kN/m'})`} v={rw.w2} set={(v) => upLoad(rw.id, { w2: v })} step="0.1" />}
                      {rw.input === 'area' && <Num k="負担幅(m)" v={rw.width} set={(v) => upLoad(rw.id, { width: v })} step="0.01" />}
                    </div>
                    <label className="flex items-center gap-1 text-[11px]">
                      <input type="checkbox" checked={rw.full} onChange={(e) => upLoad(rw.id, { full: e.target.checked })} /> 全長にかける
                    </label>
                    {!rw.full && (
                      <div className="grid grid-cols-2 gap-2">
                        <Num k="始点 a(左端から mm)" v={rw.a} set={(v) => upLoad(rw.id, { a: v })} step="10" />
                        <Num k="終点 b(mm)" v={rw.b} set={(v) => upLoad(rw.id, { b: v })} step="10" />
                      </div>
                    )}
                    {rw.input === 'area' && Number.isFinite(rowW(rw, 1)) && (
                      <p className="text-[10px] text-gray-500 font-mono">
                        → 線荷重 {fmt(rowW(rw, 1), 3)}
                        {rw.type === 'trap' ? ` → ${fmt(rowW(rw, 2), 3)}` : ''} kN/m
                      </p>
                    )}
                  </>
                )}
                {rw.type === 'point' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Num k="P(kN、下向き正)" v={rw.P} set={(v) => upLoad(rw.id, { P: v })} step="0.1" />
                    <Num k="位置 x(左端から mm)" v={rw.x} set={(v) => upLoad(rw.id, { x: v })} step="10" />
                  </div>
                )}
                {rw.type === 'moment' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Num k="M(kN·m、時計回り正)" v={rw.M} set={(v) => upLoad(rw.id, { M: v })} step="0.1" />
                    <Num k="位置 x(左端から mm)" v={rw.x} set={(v) => upLoad(rw.id, { x: v })} step="10" />
                  </div>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-1 pt-1">
              <button type="button" onClick={() => addLoad()} className="text-[11px] px-2 py-1 border border-gray-300 bg-white text-gray-600">
                ＋ 荷重を足す
              </button>
            </div>
            <label className="flex items-center gap-1 text-[11px]">
              <input type="checkbox" checked={st.selfWeight} onChange={(e) => up({ selfWeight: e.target.checked })} /> 自重を固定荷重に足す
              {shownSec && st.selfWeight && <span className="text-[10px] text-gray-500 font-mono">({fmt((shownSec.kgm * 9.80665) / 1000, 3)} kN/m)</span>}
            </label>
            <label className="flex items-center gap-1 text-[11px]">
              <input type="checkbox" checked={st.heavySnow} onChange={(e) => up({ heavySnow: e.target.checked })} /> 多雪区域(長期に 0.7S を加える)
            </label>
            <p className={note}>
              組み合わせ(令82条): 長期 G + P{st.heavySnow ? '、長期(積雪時)G + P + 0.7S' : ''}、積雪があれば短期 G + P + S。地震・風の短期はこの梁では見ない(鉛直荷重だけ)。
            </p>
            <details>
              <summary className="text-[11px] text-gray-600 cursor-pointer">令85条の積載荷重を入れる</summary>
              <table className="w-full text-[10px] mt-1 border-collapse">
                <thead>
                  <tr className="text-gray-500 border-b border-gray-300">
                    <th className="text-left font-normal py-0.5">室</th>
                    <th className="text-right font-normal">床用</th>
                    <th className="text-right font-normal">大梁用</th>
                  </tr>
                </thead>
                <tbody>
                  {LIVE_LOADS.map((l) => (
                    <tr key={l.id} className="border-b border-gray-200">
                      <td className="py-0.5 pr-1">{l.label}</td>
                      <td className="text-right">
                        <button type="button" className="font-mono underline text-[#2f6f5e]" onClick={() => putArea('P', l.floor / 1000)}>
                          {fmt(l.floor)}
                        </button>
                      </td>
                      <td className="text-right">
                        <button type="button" className="font-mono underline text-[#2f6f5e]" onClick={() => putArea('P', l.beam / 1000)}>
                          {fmt(l.beam)}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={note}>N/m²。押すと積載荷重(面荷重)の行に kN/m² で入る。床を直接受ける梁(小梁・根太)は床用、大梁・柱へ伝える梁は大梁用(令85条第1項の表)。</p>
            </details>
            <details>
              <summary className="text-[11px] text-gray-600 cursor-pointer">積雪荷重を計算して入れる(令86条)</summary>
              <div className="grid grid-cols-3 gap-2 mt-1">
                <Num k="垂直積雪量(cm)" v={snow.d} set={(v) => setSnow({ ...snow, d: v })} />
                <Num k="単位荷重(N/m²/cm)" v={snow.u} set={(v) => setSnow({ ...snow, u: v })} />
                <Num k="屋根勾配(度)" v={snow.deg} set={(v) => setSnow({ ...snow, deg: v })} />
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] font-mono">S = {fmt(sLoad, 3)} kN/m²</span>
                <button type="button" disabled={!Number.isFinite(sLoad)} onClick={() => putArea('S', Math.round(sLoad * 1000) / 1000)} className="text-[11px] px-2 py-0.5 border border-gray-300 bg-white text-gray-600">
                  積雪の行に入れる
                </button>
              </div>
              <p className={note}>単位荷重: 一般の区域 20 N/m²/cm 以上、多雪区域は特定行政庁の規則の値。屋根形状係数 √cos(1.5β)(60° を超えると 0)。垂直積雪量は特定行政庁の規則で確かめてください。</p>
            </details>
          </div>

          {/* 材料と断面 */}
          <div className={box}>
            <span className={label}>材料と断面</span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['wood', '製材'],
                  ['glulam', '集成材'],
                  ['steel', '鋼材'],
                ] as [MatKind, string][]
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => up({ mat: k, creep: k === 'steel' ? '1' : '2', ...(k === 'glulam' ? { woodRho: '0.5' } : k === 'wood' ? { woodRho: String(species.rho) } : {}) })}
                  className={`text-[11px] px-2 py-1 border ${st.mat === k ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {st.mat === 'wood' && (
              <>
                <Sel<string>
                  k="樹種(無等級材)"
                  v={st.species}
                  set={(v) => {
                    const s = WOOD_SPECIES.find((x) => x.id === v)!;
                    up({ species: v, woodE: String(s.E), woodFcv: String(s.Fcv), woodRho: String(s.rho) });
                  }}
                  opts={WOOD_SPECIES.map((s) => ({ v: s.id, l: `${s.label}(Fb ${s.Fb}・Fs ${s.Fs})` }))}
                />
                <div className="grid grid-cols-3 gap-2">
                  <Num k={<>E(N/mm²){!species.eConfirmed && <Tag>要確認</Tag>}</>} v={st.woodE} set={(v) => up({ woodE: v })} step="100" />
                  <Num k={<>Fcv(N/mm²){!species.fcvConfirmed && <Tag>要確認</Tag>}</>} v={st.woodFcv} set={(v) => up({ woodFcv: v })} step="0.1" />
                  <Num k="密度(t/m³・目安)" v={st.woodRho} set={(v) => up({ woodRho: v })} step="0.01" />
                </div>
                <p className={note}>
                  Fb・Fs: 平成12年建設省告示第1452号 第五号({species.group} の欄。告示の原文と照合済み)。E: {species.eConfirmed ? '日本建築学会「木質構造設計規準・同解説」(2006)の普通構造材の基準弾性係数(照合済み)' : `この樹種は規準の表に無いので、同じ欄の樹種の値を仮に入れてあります`}。Fcv: 平成13年国土交通省告示第1024号 第三 第一号 めり込み{species.fcvConfirmed ? '(針葉樹の値は同告示の枠組壁工法用製材の表と一致。製材の表の原文は未照合)' : '(広葉樹の値は告示の原文と照合できていないので要確認)'}。
                </p>
              </>
            )}
            {st.mat === 'glulam' && (
              <>
                <Sel<string> k="強度等級(対称異等級構成)" v={st.glGrade} set={(v) => up({ glGrade: v })} opts={GLULAM_GRADES.map((g) => ({ v: g.id, l: `${g.id}(Fb ${g.Fb}・E ${g.E / 1000} kN/mm²)` }))} />
                <div className="grid grid-cols-3 gap-2">
                  <Num k="Fs(N/mm²)" v={st.glFs} set={(v) => up({ glFs: v })} step="0.1" />
                  <Num k={<>Fcv(N/mm²)<Tag>要確認</Tag></>} v={st.glFcv} set={(v) => up({ glFcv: v })} step="0.1" />
                  <Num k="密度(t/m³・目安)" v={st.woodRho} set={(v) => up({ woodRho: v })} step="0.01" />
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-gray-500">
                  Fs の樹種:
                  {GLULAM_FS.map((g) => (
                    <button key={g.id} type="button" onClick={() => up({ glFs: String(g.Fs) })} className={`px-1.5 py-0.5 border ${num(st.glFs) === g.Fs ? 'border-[#2f6f5e] text-[#2f6f5e]' : 'border-gray-300'}`}>
                      {g.label} {g.Fs}
                    </button>
                  ))}
                </div>
                <p className={note}>Fb = F の数字 / 10、E = E の数字 / 10 kN/mm²(積層方向の曲げ)。Fb には梁せいに応じた係数を掛けます(30cm 以下 1.00 〜 1.13、30cm 超 0.96 など。告示1024号 第三 第二号の表一の注)。Fs は樹種で変わります(べいまつ・からまつ 3.6、えぞまつ・とどまつ・すぎ 3.0)。Fcv は外層のラミナの樹種で変わるので、使う集成材の値(告示1024号・メーカーの資料)を入れてください(要確認)。</p>
              </>
            )}
            {isWood && st.mode !== 'section' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[10px] text-gray-500 mb-1">幅 b(mm)</span>
                  <input type="number" list="yy-beam-w" value={st.b} onChange={(e) => up({ b: e.target.value })} className={field} />
                </label>
                <label className="block">
                  <span className="block text-[10px] text-gray-500 mb-1">せい h(mm)</span>
                  <input type="number" list="yy-beam-h" value={st.h} onChange={(e) => up({ h: e.target.value })} className={field} />
                </label>
                <datalist id="yy-beam-w">
                  {WOOD_WIDTHS.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
                <datalist id="yy-beam-h">
                  {WOOD_DEPTHS.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              </div>
            )}
            {isWood && (
              <label className="flex items-center gap-1 text-[11px]">
                <input type="checkbox" checked={st.snowAdj} onChange={(e) => up({ snowAdj: e.target.checked })} /> 積雪時の許容応力度(長期 ×1.3・短期 ×0.8。令89条第1項ただし書)
              </label>
            )}
            {st.mat === 'steel' && (
              <>
                <Sel<string> k="鋼種" v={st.steelGrade} set={(v) => up({ steelGrade: v })} opts={STEEL_GRADES.map((g) => ({ v: g.id, l: `${g.id}(F = ${g.F})` }))} />
                {st.mode !== 'section' && (
                  <>
                    <Sel<SecSrc>
                      k="断面の選び方"
                      v={st.secSrc}
                      set={(v) => up({ secSrc: v })}
                      opts={[
                        { v: 'h', l: 'H 形鋼(カタログ)' },
                        { v: 'catalog', l: '角形鋼管・鋼管・溝形鋼など(JIS の寸法)' },
                        { v: 'dims', l: '寸法を入れる' },
                        { v: 'direct', l: '断面性能を直接入れる' },
                      ]}
                    />
                    {st.secSrc === 'h' && (
                      <div className="grid grid-cols-3 gap-2">
                        <Sel<HSeries>
                          k="系列"
                          v={st.hSeries}
                          set={(v) => up({ hSeries: v, hLabel: H_BEAM_CATALOG.find((e) => e.series === v)?.label ?? '' })}
                          opts={(['HN', 'HM', 'HW'] as HSeries[]).map((v) => ({ v, l: H_SERIES_LABEL[v] }))}
                        />
                        <Sel<string> k="呼称" v={curCall ?? ''} set={(v) => up({ hLabel: H_BEAM_CATALOG.find((e) => e.series === st.hSeries && hCallName(e) === v)?.label ?? '' })} opts={hCalls.map((v) => ({ v, l: v }))} />
                        <Sel<string> k="寸法" v={st.hLabel} set={(v) => up({ hLabel: v })} opts={hSizes.map((e) => ({ v: e.label, l: e.label.replace(/^H-/, '') }))} />
                      </div>
                    )}
                    {st.secSrc === 'catalog' && (
                      <div className="grid grid-cols-2 gap-2">
                        <Sel<CatalogFamily> k="種類" v={st.family} set={(v) => up({ family: v, catName: '' })} opts={(Object.keys(FAMILY_LABEL) as CatalogFamily[]).map((v) => ({ v, l: FAMILY_LABEL[v] }))} />
                        <Sel<string> k="寸法" v={st.catName || (catItems[0] ? shapeName(catItems[0].spec) : '')} set={(v) => up({ catName: v })} opts={catItems.map((x) => ({ v: shapeName(x.spec), l: shapeName(x.spec) }))} />
                      </div>
                    )}
                    {st.secSrc === 'dims' && (
                      <>
                        <Sel<DimKind>
                          k="形"
                          v={st.dimKind}
                          set={(v) => up({ dimKind: v })}
                          opts={[
                            { v: 'h', l: 'H 形(溶接組立・フィレットなし)' },
                            { v: 'channel', l: '溝形' },
                            { v: 'box', l: '角形鋼管' },
                            { v: 'pipe', l: '円形鋼管' },
                            { v: 'rect', l: '平鋼・長方形' },
                          ]}
                        />
                        <div className="grid grid-cols-4 gap-2">
                          <Num k={st.dimKind === 'pipe' ? '外径 D' : 'せい H'} v={st.dH} set={(v) => up({ dH: v })} step="0.1" />
                          {st.dimKind !== 'pipe' && <Num k="幅 B" v={st.dB} set={(v) => up({ dB: v })} step="0.1" />}
                          {(st.dimKind === 'h' || st.dimKind === 'channel') && <Num k="tw" v={st.dtw} set={(v) => up({ dtw: v })} step="0.1" />}
                          {(st.dimKind === 'h' || st.dimKind === 'channel') && <Num k="tf" v={st.dtf} set={(v) => up({ dtf: v })} step="0.1" />}
                          {(st.dimKind === 'box' || st.dimKind === 'pipe') && <Num k="t" v={st.dt} set={(v) => up({ dt: v })} step="0.1" />}
                        </div>
                      </>
                    )}
                    {st.secSrc === 'direct' && (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          <Num k="A(cm²)" v={st.dA} set={(v) => up({ dA: v })} step="0.01" />
                          <Num k="Ix(cm⁴)" v={st.dIx} set={(v) => up({ dIx: v })} />
                          <Num k="Zx(cm³)" v={st.dZx} set={(v) => up({ dZx: v })} />
                          <Num k="Aw(cm²)" v={st.dAw} set={(v) => up({ dAw: v })} step="0.01" />
                          <Num k="単位重量(kg/m)" v={st.dKgm} set={(v) => up({ dKgm: v })} step="0.1" />
                          <Num k="せい(mm)" v={st.dDepth} set={(v) => up({ dDepth: v })} />
                          <Num k="Iy(cm⁴)" v={st.dIy} set={(v) => up({ dIy: v })} />
                          <Num k="J(cm⁴)" v={st.dJ} set={(v) => up({ dJ: v })} step="0.01" />
                          <Num k="Iw(cm⁶)" v={st.dIw} set={(v) => up({ dIw: v })} />
                        </div>
                        <p className={note}>Aw はせん断を受ける面積(H 形なら (H − 2tf)·tw)。Iy・J・Iw を全部入れると開断面として横座屈を見ます。閉断面(角形鋼管など)は空のまま。</p>
                      </>
                    )}
                  </>
                )}
                <p className={note}>F: 平成12年建設省告示第2464号(板厚 40mm 以下。超えると下がる)。E = 205,000・G = 79,000 N/mm²。長期 ft = F/1.5、fs = F/(1.5√3)、短期は 1.5 倍。</p>
              </>
            )}
            {st.mode === 'section' && st.mat === 'steel' && (
              <div className="space-y-1">
                <span className="block text-[10px] text-gray-500">候補にする系列</span>
                {(Object.keys(STEEL_FAMILY_LABEL) as SteelFamily[]).map((f) => (
                  <label key={f} className="flex items-center gap-1 text-[11px]">
                    <input type="checkbox" checked={st.families.includes(f)} onChange={(e) => up({ families: e.target.checked ? [...st.families, f] : st.families.filter((x) => x !== f) })} /> {STEEL_FAMILY_LABEL[f]}
                  </label>
                ))}
              </div>
            )}
            {st.mode === 'section' && isWood && <p className={note}>幅 {WOOD_WIDTHS.join('・')} × せい {WOOD_DEPTHS[0]}〜{WOOD_DEPTHS[WOOD_DEPTHS.length - 1]} mm(せい ≧ 幅)の流通寸法から選びます。</p>}
            {shownSec && st.mode !== 'section' && (
              <p className="text-[10px] text-gray-500 font-mono">
                A {fmt(shownSec.A / 100, 2)} cm² · Ix {fmt(shownSec.Ix / 1e4, 0)} cm⁴ · Zx {fmt(shownSec.Zx / 1e3, 1)} cm³ · Aw {fmt(shownSec.Aw / 100, 2)} cm² · {fmt(shownSec.kgm, 2)} kg/m
                {shownSec.Iy ? ` · Iy ${fmt(shownSec.Iy / 1e4, 0)} cm⁴` : ''}
                {shownSec.J && st.mat === 'steel' ? ` · J ${fmt(shownSec.J / 1e4, 2)} cm⁴` : ''}
                {shownSec.Iw && st.mat === 'steel' ? ` · Iw ${fmt(shownSec.Iw / 1e6, 0)} cm⁶` : ''}
              </p>
            )}
            {!shownSec && st.mode !== 'section' && <p className={`text-[10px] ${warn}`}>断面の寸法・性能を確かめてください</p>}
          </div>

          {/* たわみ・横座屈 */}
          <div className={box}>
            <span className={label}>たわみ{st.mat === 'steel' ? '・横座屈' : ''}</span>
            <div className="grid grid-cols-2 gap-2">
              <Num k="変形増大係数(木造 2・鉄骨造 1)" v={st.creep} set={(v) => up({ creep: v })} step="0.1" />
              <Num k="片持ちの L の倍率" v={st.cantFactor} set={(v) => up({ cantFactor: v })} step="0.5" />
            </div>
            <label className="flex items-center gap-1 text-[11px]">
              <input type="checkbox" checked={st.t300} onChange={(e) => up({ t300: e.target.checked })} /> 使用上の目安 L/300 も見る
            </label>
            <div className="grid grid-cols-2 gap-2 items-end">
              <Num k="たわみの上限(mm、空欄で見ない)" v={st.cap} set={(v) => up({ cap: v })} />
              <label className="flex items-center gap-1 text-[11px] pb-2">
                <input type="checkbox" checked={st.tCreep} onChange={(e) => up({ tCreep: e.target.checked })} /> 目安にも係数を掛ける
              </label>
            </div>
            <p className={note}>告示1459号: 長期の荷重のたわみ × 変形増大係数 ≦ L/250。片持ちは慣用で L = 2 × 跳ね出しの長さ(告示の文言ではないので設計者の判断で変える)。L/300・上限 mm は法令の基準ではなく使い勝手の目安です。</p>
            {st.mat === 'steel' && (
              <>
                <label className="flex items-center gap-1 text-[11px]">
                  <input type="checkbox" checked={st.slab} onChange={(e) => up({ slab: e.target.checked })} /> 床スラブで上フランジを拘束(横座屈を見ない)
                </label>
                {!st.slab && <Num k="横補剛の間隔 lb(mm、空欄 = 支点の間)" v={st.lb} set={(v) => up({ lb: v })} step="100" />}
                <p className={note}>
                  横座屈は H 形・溝形(開断面)だけ。角形鋼管・鋼管は見ない。スラブで止めても、連続梁・片持ちの支点まわり(下フランジが圧縮)は止まっていないので、そこは補剛の位置で見てください。式: 日本建築学会「鋼構造許容応力度設計規準」(2019)・「鋼構造設計規準」(2005)<Tag>要確認</Tag> 告示・設計者の採用規準で確認すること。
                </p>
              </>
            )}
          </div>

          {st.mode === 'load' && (
            <div className={box}>
              <span className={label}>倍率を掛ける荷重</span>
              <Sel<LoadTarget> k="" v={st.loadTarget} set={(v) => up({ loadTarget: v })} opts={(Object.keys(LOAD_TARGET_LABEL) as LoadTarget[]).map((v) => ({ v, l: LOAD_TARGET_LABEL[v] }))} />
            </div>
          )}
        </div>

        {/* ── 右: 結果 ── */}
        <div className="space-y-3 min-w-0">
          {out.kind !== 'error' && <BeamFigure lay={out.lay} loads={out.loads} />}
          <div className="max-w-[520px]">
            <DtResult label={head.label} value={head.value} unit={head.unit} sub={head.sub} ng={ng} text={head.text}>
              {r && diagCombo && (
                <>
                  {mat && <ResultRow k="材料" v={mat.name} />}
                  {shownSec && <ResultRow k="断面" v={`${shownSec.name}(${fmt(shownSec.kgm, 1)} kg/m)`} />}
                  {r.combos.map((c) => (
                    <ResultRow key={c.combo.id} k={`${c.combo.label} ${c.combo.formula}`} v={`M ${kNm(Math.abs(c.ex.Mabs.value))} kN·m · Q ${kN(Math.abs(c.ex.Qabs.value))} kN · δ ${fmt(Math.abs(c.ex.vAbs.value), 2)} mm`} />
                  ))}
                  {out.kind === 'span' && out.factor !== null && <ResultRow k="スパン" v={`${geo.spans.map((s) => fmt(Math.floor(s * out.factor!))).join(' + ') || '—'}${geo.overhangL || geo.overhangR ? ` · 跳ね出し ${fmt(Math.floor(geo.overhangL * out.factor))} / ${fmt(Math.floor(geo.overhangR * out.factor))}` : ''} mm`} />}
                  {out.kind === 'load' && out.factor !== null && (
                    <ResultRow
                      k="載せられる荷重"
                      v={st.loads
                        .filter((l) => st.loadTarget === 'all' || l.case === 'P' || (st.loadTarget === 'PS' && l.case === 'S'))
                        .map((l) => (l.type === 'point' ? `${l.case} ${fmt(num(l.P) * out.factor!, 2)} kN` : l.type === 'moment' ? `${l.case} ${fmt(num(l.M) * out.factor!, 2)} kN·m` : `${l.case} ${fmt(num(l.w1) * out.factor!, 2)} ${l.input === 'area' ? 'kN/m²' : 'kN/m'}`))
                        .join(' · ')}
                    />
                  )}
                  <ResultRow k="構造" v={`${r.reactions.length} 支点・${out.kind !== 'error' && out.lay.hinges.length ? `ヒンジ ${out.lay.hinges.length}・` : ''}不静定次数 ${Math.max(0, r.reactions.reduce((s, x) => s + (x.kind === 'fixed' ? 2 : x.kind === 'free' ? 0 : 1), 0) - 2 - (out.kind !== 'error' ? out.lay.hinges.length : 0))}`} />
                </>
              )}
            </DtResult>
          </div>

          {r && r.warnings.length > 0 && (
            <ul className="text-[11px] text-[#b4402f] space-y-0.5">
              {r.warnings.map((w) => (
                <li key={w}>・{w}</li>
              ))}
            </ul>
          )}

          {r && (
            <div className="flex gap-2 print:hidden">
              <button type="button" onClick={copy} className="text-[11px] px-2 py-1 border border-[#3b3b3b] bg-white text-gray-700">
                {copied ? 'コピーしました' : '結果をコピー(タブ区切り)'}
              </button>
              <button type="button" onClick={() => window.print()} className="text-[11px] px-2 py-1 border border-gray-300 bg-white text-gray-600">
                印刷
              </button>
            </div>
          )}

          {r && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">01</span>
                <span className="yy-sec__title">検討の内訳{out.kind === 'span' || out.kind === 'load' ? '(求めた値で計算し直したもの)' : out.kind === 'section' ? '(いちばん軽い断面)' : ''}</span>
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
                  {r.rows.map((c) => (
                    <tr key={c.key} className="border-b border-gray-200 align-top">
                      <td className="py-1.5 pr-2">
                        {c.label}
                        <span className="text-[10px] text-gray-500"> · {c.combo}</span>
                        <span className="block text-[10px] text-gray-400 font-mono">{c.formula}</span>
                        <span className="block text-[10px] text-gray-400 font-mono">
                          {c.limitText} · {c.where}
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-mono whitespace-nowrap">
                        {fmt(c.value, 2)} {c.unit}
                      </td>
                      <td className="py-1.5 text-right font-mono whitespace-nowrap">{fmt(c.limit, 2)}</td>
                      <td className="py-1.5 text-right">
                        <span className={`font-mono ${c.ratio > 1 ? 'text-[#b4402f] font-bold' : ''}`}>{c.ratio.toFixed(2)}</span>
                        <span className="block h-px mt-1 bg-gray-200 relative">
                          <span className="absolute left-0 top-0 h-px" style={{ width: `${Math.min(c.ratio, 1) * 100}%`, background: c.ratio > 1 ? NG : ACC }} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {mat?.kind === 'steel' && st.slab && <p className={note}>床スラブで上フランジを拘束しているとして、横座屈は見ていません(圧縮側も ft で比べています)。</p>}
              {r.dl && (
                <p className="text-[10px] text-gray-500 mt-1">
                  告示1459号 第一: 梁せい / 有効長さ = {fmt(r.dl.D)} / {fmt(r.dl.L)} = <span className="font-mono">1/{fmt(r.dl.L / r.dl.D, 1)}</span>。{r.dl.limitText} 以下のとき、たわみの確認が要る(この表では D/L によらず確認しています){r.dl.ratio <= r.dl.limit ? ' → 確認が要る梁' : ' → 確認を省ける側(それでも上の値は参考になる)'}。
                </p>
              )}
              {r.ltb.length > 0 && (
                <details className="mt-1">
                  <summary className="text-[11px] text-gray-600 cursor-pointer">横座屈の計算(いちばん厳しい補剛区間)</summary>
                  <table className="w-full text-[10px] border-collapse mt-1 font-mono">
                    <tbody>
                      {r.ltb.map((d) => (
                        <tr key={d.combo} className="border-b border-gray-200 align-top">
                          <td className="py-1 pr-2 font-sans">{d.combo}</td>
                          <td className="py-1">
                            区間 {fmt(d.xa)}〜{fmt(d.xb)} mm(lb {fmt(d.lb)})· 端の M {kNm(d.Ma)} / {kNm(d.Mb)} kN·m · 区間最大 {kNm(d.Mmax)} kN·m · {d.note} · C = {d.C.toFixed(3)}
                            <br />
                            Me = C√(π⁴EIy·EIw/lb⁴ + π²EIy·GJ/lb²) = {kNm(d.res.Me, 1)} kN·m · My = F·Zx = {kNm(d.res.My, 1)} kN·m · λb = {d.res.lambdaB.toFixed(3)} · ν = 3/2 + (2/3)(λb/eλb)² = {d.res.nu.toFixed(3)}
                            <br />
                            fb = {fmt(d.fb, 1)} N/mm²(λb {d.res.lambdaB <= d.res.pLb ? '≦ pλb' : d.res.lambdaB <= d.res.eLb ? 'が pλb と eλb の間' : '> eλb'})· σb = {fmt(d.sigma, 1)} N/mm²
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </section>
          )}

          {out.kind === 'section' && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">—</span>
                <span className="yy-sec__title">足りる断面</span>
                <span className="yy-sec__right">{mat?.kind === 'steel' ? '系列ごとに軽いもの' : '断面積の小さい順'}</span>
              </h3>
              <CandidateTable cands={out.cands} steel={mat?.kind === 'steel'} />
            </section>
          )}

          {r && diagCombo && out.kind !== 'error' && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">02</span>
                <span className="yy-sec__title">応力図・たわみ図</span>
                <span className="yy-sec__right print:hidden">
                  {r.combos.map((c) => (
                    <button key={c.combo.id} type="button" onClick={() => up({ diag: c.combo.id })} className={`ml-2 text-[11px] ${diagCombo.combo.id === c.combo.id ? 'text-[#2f6f5e] font-bold underline' : 'text-gray-500'}`}>
                      {c.combo.label}
                    </button>
                  ))}
                </span>
              </h3>
              <p className="text-[10px] text-gray-500 mb-1">
                {diagCombo.combo.label}({diagCombo.combo.formula}{st.selfWeight ? '、G は自重を含む' : ''})。値は区間ごとの最大・最小と支点の値。
              </p>
              <Diagram sol={diagCombo.sol} lay={out.lay} kind="Q" />
              <Diagram sol={diagCombo.sol} lay={out.lay} kind="M" />
              <Diagram sol={diagCombo.sol} lay={out.lay} kind="v" />
            </section>
          )}

          {r && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">03</span>
                <span className="yy-sec__title">反力</span>
                <span className="yy-sec__right">上向き正(kN)· 固定端のモーメントは時計回り正(kN·m)</span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                      <th className="text-left py-1 font-normal">支点</th>
                      <th className="text-right py-1 font-normal">位置 mm</th>
                      <th className="text-right py-1 font-normal">G{st.selfWeight ? '(自重込み)' : ''}</th>
                      <th className="text-right py-1 font-normal">P</th>
                      <th className="text-right py-1 font-normal">S</th>
                      {r.combos.map((c) => (
                        <th key={c.combo.id} className="text-right py-1 font-normal">
                          {c.combo.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.reactions.map((x, i) =>
                      x.kind === 'free' ? null : (
                        <React.Fragment key={i}>
                          <tr className="border-b border-gray-200">
                            <td className="py-1">
                              {i + 1} {SUPPORT_LABEL[x.kind]}
                            </td>
                            <td className="py-1 text-right font-mono">{fmt(x.x)}</td>
                            <td className="py-1 text-right font-mono">{kN(x.byCase.G.R)}</td>
                            <td className="py-1 text-right font-mono">{kN(x.byCase.P.R)}</td>
                            <td className="py-1 text-right font-mono">{kN(x.byCase.S.R)}</td>
                            {x.byCombo.map((c) => (
                              <td key={c.id} className={`py-1 text-right font-mono ${c.R < 0 ? warn : ''}`}>
                                {kN(c.R)}
                              </td>
                            ))}
                          </tr>
                          {x.kind === 'fixed' && (
                            <tr className="border-b border-gray-200 text-gray-500">
                              <td className="py-1 pl-3 text-[10px]">モーメント</td>
                              <td />
                              <td className="py-1 text-right font-mono">{kNm(x.byCase.G.M)}</td>
                              <td className="py-1 text-right font-mono">{kNm(x.byCase.P.M)}</td>
                              <td className="py-1 text-right font-mono">{kNm(x.byCase.S.M)}</td>
                              {x.byCombo.map((c) => (
                                <td key={c.id} className="py-1 text-right font-mono">
                                  {kNm(c.M)}
                                </td>
                              ))}
                            </tr>
                          )}
                        </React.Fragment>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className="text-[10px] text-gray-500 space-y-1 border-t border-[#3b3b3b] pt-2">
            <p>
              <b>考え方</b> 梁を 1 本の線(オイラー・ベルヌーイ梁、せん断変形なし)として剛性マトリクス法で解きます。節点は支点・ヒンジ・荷重の端と位置に置き、分布荷重は形状関数で積分した等価節点荷重に置き換えるので、節点の値は厳密解と一致します。Q・M は反力と荷重からつり合いで、たわみは M/EI を要素の中で 2 回積分して出すので、図の途中の値も厳密です(最大値と位置は根を解いて出す)。断面は全長で一様。符号: 荷重は下向き正、M は下端引張が正(図は引張側に描く)、たわみは下向き正。長期・短期の値は荷重ケース(G・P・S)ごとに解いて重ね合わせています。
            </p>
            <p>
              <b>検定</b> 曲げ σb = M/Z ≦ fb、せん断 τ ≦ fs(木材 τ = 1.5Q/(b·h)、H 形 τ = Q/((H − 2tf)tw)、角形鋼管 τ = Q/(2(H − 2t)t)、鋼管 τ = 2Q/A)、たわみは長期の組み合わせで、スパンごと(跳ね出しは倍率 × 長さ)に δmax × 変形増大係数 ≦ L/250。めり込みは支点の反力 / (梁幅 × 支持長さ) ≦ fcv(長期 1.5Fcv/3・短期 2Fcv/3。積雪時の割増しはしない、短期の積雪時は 0.8 を掛ける: どちらも安全側)。鋼材の曲げは引張側を ft = F/1.5、圧縮側を横座屈の fb で見ます(区間は支点と補剛の点で区切り、区間ごとの C・M2/M1 を出す)。
            </p>
            <p>
              <b>出典</b> 建築基準法施行令 第82条(荷重の組み合わせ)・第85条(積載荷重)・第86条(積雪荷重)・第89条(木材の許容応力度。積雪時 長期 ×1.3・短期 ×0.8)・第90条。平成12年建設省告示第1452号 第五号(無等級材の Fb・Fs)、平成12年建設省告示第1459号(たわみ: 変形増大係数 木造 2・鉄骨造 1、L/250)、平成12年建設省告示第2464号(鋼材の F)、平成13年国土交通省告示第1024号(めり込み・集成材。製材のめり込みの表と集成材の Fcv は原文と照合できていない)。日本建築学会「木質構造設計規準・同解説」2006 p.339 普通構造材の基準弾性係数(林野庁「森林土木木製構造物設計等指針」表-4 で照合)、北海道立林産試験場「木造建築のためのスパン表」(集成材の Fs と梁せいの係数)、「鋼構造許容応力度設計規準」2019・「鋼構造設計規準」2005(横座屈の fb)。H 形鋼の断面性能はメーカーのカタログ、角形鋼管などは JIS の寸法から計算(src/lib/steelShapes.ts)。
            </p>
            <p>
              <b>見ていないもの</b> 木材: 欠き込み・ボルト孔による断面欠損、寸法効果(せいが大きい材の Fb の低減)、含水率、横座屈(せいの高い細い梁)、クリープ(変形増大係数)以外の長期の性状、接合部(仕口・金物)。鋼材: 局部座屈(幅厚比は別に確かめる。H 形鋼のカタログの幅厚比種別を参照)、ウェブの局部圧縮(クリップリング)・スチフナ、板厚 40mm を超える材の F の低減、溶接・ボルト孔、溝形・山形のねじれ(荷重がせん断中心を通らない)。共通: 地震・風の短期荷重、軸力、振動(歩行の揺れ)、ポンディング(屋根の水たまり)、施工時の荷重、断面が途中で変わる梁。この結果は検討の目安で、構造計算書の代わりにはなりません。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CandidateTable({ cands, steel }: { cands: Candidate[]; steel: boolean }) {
  const pass = cands.filter((c) => c.ratio <= 1);
  if (!pass.length) return <p className="text-[11px] text-gray-500">候補の中に足りる断面がありません。スパンを短くする・支点を足す・材料を上げてください。</p>;
  let rows: Candidate[];
  if (steel) {
    const byFam = new Map<string, Candidate[]>();
    for (const c of pass) byFam.set(c.sec.family, [...(byFam.get(c.sec.family) ?? []), c]);
    rows = [...byFam.values()].flatMap((l) => l.slice(0, 3)).sort((a, b) => a.sec.kgm - b.sec.kgm);
  } else rows = pass.slice(0, 14);
  return (
    <>
      <table className="w-full text-[11px] border-collapse">
        <thead>
          <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
            <th className="text-left py-1 font-normal">断面</th>
            {steel && <th className="text-left py-1 font-normal">系列</th>}
            <th className="text-right py-1 font-normal">kg/m</th>
            <th className="text-right py-1 font-normal">検定比</th>
            <th className="text-left py-1 pl-2 font-normal">決めている検討</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => (
            <tr key={`${c.sec.family}-${c.sec.name}`} className={`border-b border-gray-200 ${i === 0 ? 'text-[#2f6f5e] font-bold' : ''}`}>
              <td className="py-1 font-mono">{c.sec.name}</td>
              {steel && <td className="py-1 text-[10px]">{STEEL_FAMILY_LABEL[c.sec.family as SteelFamily] ?? c.sec.family}</td>}
              <td className="py-1 text-right font-mono">{fmt(c.sec.kgm, 1)}</td>
              <td className="py-1 text-right font-mono">{c.ratio.toFixed(2)}</td>
              <td className="py-1 pl-2 text-[10px] text-gray-500 font-normal">{c.by}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-gray-400 mt-1">
        {steel ? '系列ごとに軽いもの 3 つずつ、単位重量の軽い順。溝形・山形はねじれを見ていません。' : `足りる ${pass.length} 寸法のうち断面積の小さい順(同じ面積ならせいの大きい方)。`}自重は断面ごとに計算し直しています。
      </p>
    </>
  );
}
