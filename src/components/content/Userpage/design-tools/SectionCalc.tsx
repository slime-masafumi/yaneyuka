'use client';
/**
 * 構造設計 › 断面性能計算。2026-12-06
 *
 * 形を選んで寸法(または規格表のサイズ)を入れると、面積・図心・断面二次モーメント・主軸・
 * 縁ごとの断面係数・断面二次半径・塑性断面係数・ねじり定数を出し、断面を縮尺どおりに描く。
 * 鋼材は幅厚比の種別(FA〜FD)、必要な Z・I からの逆引き、最大 4 断面の比較もできる。
 *
 * 計算は src/lib/sectionGeom.ts(図形の式)、規格表は src/lib/steelShapes.ts・src/lib/hBeamCatalog.ts、
 * 幅厚比・回転・多角形の読み取り・逆引きは src/lib/sectionCheck.ts。
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ResultRow } from '@/components/ui/Sheet';
import DtResult from './DtResult';
import { computeSection, type Geometry, type Part, type Pt, type SectionProps } from '@/lib/sectionGeom';
import { DENSITIES, FAMILY_LABEL, STEEL_CATALOG, WOOD_DEPTHS, WOOD_WIDTHS, shapeGeom, shapeName, type CatalogFamily, type CatalogItem, type ShapeSpec } from '@/lib/steelShapes';
import { H_BEAM_CATALOG, H_SERIES_LABEL, hCallName, type HBeamCatalogEntry, type HSeries } from '@/lib/hBeamCatalog';
import {
  SEARCH_FAMILY_LABEL,
  STEEL_F,
  WOOD_RHO,
  WT_SOURCE,
  parsePolygonText,
  rotateGeom90,
  searchSections,
  widthThickness,
  type Rank,
  type SearchFamily,
  type SearchHit,
} from '@/lib/sectionCheck';

const field = 'w-full text-[12px] px-2 py-1.5';
const label = 'block text-[11px] font-bold text-gray-700 mb-1';
const box = 'bg-gray-50 p-3 border border-[#3b3b3b] space-y-2';
const ACCENT = '#2f6f5e';
const INK = '#3b3b3b';

const KEY_STATE = 'yy-section:state';
const KEY_CMP = 'yy-section:compare';

// ─────────────────────────────────────────────────────────────────────────────
// 入力の状態(文字のまま持つ。数字にするのは計算の直前)
// ─────────────────────────────────────────────────────────────────────────────

type Kind = 'h' | 'box' | 'pipe' | 'channel' | 'angle' | 'lip' | 'tee' | 'rect' | 'circle' | 'composite' | 'polygon';
type Src = 'cat' | 'dim';
type RectUse = 'wood' | 'rc' | 'flat' | 'other';
type CompRow = { op: '+' | '-'; type: 'rect' | 'circle'; x: string; y: string; w: string; h: string };
type Unit = 'mm' | 'cm';

type St = {
  kind: Kind;
  rot: boolean;
  rectUse: RectUse;
  rect: { b: string; h: string };
  flatSrc: Src;
  flatKey: string;
  circle: { d: string };
  pipeSrc: Src;
  pipeKey: string;
  pipe: { D: string; t: string };
  boxSrc: Src;
  boxKey: string;
  box: { B: string; H: string; t: string; ro: string; ri: string };
  hSrc: Src;
  hSeries: HSeries;
  hCall: string;
  hLabel: string;
  hBuilt: boolean;
  h: { H: string; B: string; tw: string; tf: string; r: string };
  chSrc: Src;
  chKey: string;
  ch: { H: string; B: string; tw: string; tf: string; r: string };
  angSrc: Src;
  angKey: string;
  ang: { A: string; B: string; t: string; r1: string; r2: string };
  tee: { B: string; H: string; tw: string; tf: string; r: string };
  lipSrc: Src;
  lipKey: string;
  lip: { H: string; A: string; C: string; t: string };
  comp: CompRow[];
  poly: string;
  density: string;
  fId: string;
  fCustom: string;
  unit: Unit;
  rq: { Zx: string; Ix: string; Zy: string; Iy: string };
  fams: SearchFamily[];
};
type NestKey = 'rect' | 'circle' | 'pipe' | 'box' | 'h' | 'ch' | 'ang' | 'tee' | 'lip' | 'rq';

const KINDS: { id: Kind; label: string }[] = [
  { id: 'h', label: 'H 形鋼' },
  { id: 'box', label: '角形鋼管' },
  { id: 'pipe', label: '鋼管' },
  { id: 'channel', label: '溝形鋼' },
  { id: 'angle', label: '山形鋼' },
  { id: 'lip', label: 'リップ溝形鋼' },
  { id: 'tee', label: 'T 形' },
  { id: 'rect', label: '長方形' },
  { id: 'circle', label: '円(中実)' },
  { id: 'composite', label: '組み合わせ' },
  { id: 'polygon', label: '多角形' },
];
const STEEL_KINDS: Kind[] = ['h', 'box', 'pipe', 'channel', 'angle', 'lip', 'tee'];

const keyOf = (it: CatalogItem) => shapeName(it.spec);
const catOf = (fams: CatalogFamily[]) => STEEL_CATALOG.filter((i) => fams.includes(i.family));
const CAT_BOX = catOf(['stkr-sq', 'stkr-rect']);
const CAT_PIPE = catOf(['stk']);
const CAT_CH = catOf(['channel']);
const CAT_ANG = catOf(['angle']);
const CAT_LIP = catOf(['lip']);
const CAT_FLAT = catOf(['flat']);
const findCat = (list: CatalogItem[], key: string) => list.find((i) => keyOf(i) === key) ?? list[0];
const flatName = (spec: ShapeSpec) => (spec.kind === 'rect' ? `FB-${spec.b}×${spec.h}` : shapeName(spec));

const H_SERIES: HSeries[] = ['HN', 'HM', 'HW'];
const callsOf = (s: HSeries) => [...new Set(H_BEAM_CATALOG.filter((e) => e.series === s).map(hCallName))];
const sizesOf = (s: HSeries, c: string) => H_BEAM_CATALOG.filter((e) => e.series === s && hCallName(e) === c);
const H_DEFAULT = H_BEAM_CATALOG.find((e) => e.label === 'H-300×150×6.5×9') ?? H_BEAM_CATALOG[0];

const R = (op: '+' | '-', type: 'rect' | 'circle', x: number, y: number, w: number, h: number): CompRow => ({ op, type, x: String(x), y: String(y), w: String(w), h: type === 'circle' ? '' : String(h) });

const PRESETS: { id: string; label: string; rows: CompRow[] }[] = [
  {
    id: 'hcover',
    label: 'H 形鋼 + カバープレート(H-300×150×6.5×9 の上下に PL-12×150)',
    rows: [R('+', 'rect', -75, 141, 150, 9), R('+', 'rect', -75, -150, 150, 9), R('+', 'rect', -3.25, -141, 6.5, 282), R('+', 'rect', -75, 150, 150, 12), R('+', 'rect', -75, -162, 150, 12)],
  },
  { id: 'wood2', label: '木材の 2 枚合わせ(105×300 を 2 枚)', rows: [R('+', 'rect', -105, -150, 105, 300), R('+', 'rect', 0, -150, 105, 300)] },
  { id: 'hollow', label: '中空(外形 300×400 から 200×300 を引く)', rows: [R('+', 'rect', -150, -200, 300, 400), R('-', 'rect', -100, -150, 200, 300)] },
  { id: 'tbeam', label: 'T 形の RC 梁(スラブ 1000×150 + 梁幅 400、せい 600)', rows: [R('+', 'rect', -500, 450, 1000, 150), R('+', 'rect', -200, 0, 400, 450)] },
  { id: 'hole', label: '梁貫通孔(RC 300×600 の中央に φ150)', rows: [R('+', 'rect', -150, -300, 300, 600), R('-', 'circle', 0, 0, 150, 0)] },
];

const POLY_DEFAULT = ['外形', '0, 0', '300, 0', '250, 400', '50, 400', '', '穴', '100, 100', '200, 100', '200, 300', '100, 300'].join('\n');

const DEFAULT: St = {
  kind: 'h',
  rot: false,
  rectUse: 'wood',
  rect: { b: '105', h: '240' },
  flatSrc: 'cat',
  flatKey: '9×75',
  circle: { d: '100' },
  pipeSrc: 'cat',
  pipeKey: '○-165.2×4.5',
  pipe: { D: '165.2', t: '4.5' },
  boxSrc: 'cat',
  boxKey: '□-150×150×6',
  box: { B: '150', H: '150', t: '6', ro: '', ri: '' },
  hSrc: 'cat',
  hSeries: H_DEFAULT.series,
  hCall: hCallName(H_DEFAULT),
  hLabel: H_DEFAULT.label,
  hBuilt: false,
  h: { H: String(H_DEFAULT.H), B: String(H_DEFAULT.B), tw: String(H_DEFAULT.tw), tf: String(H_DEFAULT.tf), r: String(H_DEFAULT.r ?? 0) },
  chSrc: 'cat',
  chKey: '[-150×75×6.5×10',
  ch: { H: '150', B: '75', tw: '6.5', tf: '10', r: '10' },
  angSrc: 'cat',
  angKey: 'L-75×75×6',
  ang: { A: '100', B: '75', t: '7', r1: '10', r2: '5' },
  tee: { B: '150', H: '150', tw: '6.5', tf: '9', r: '13' },
  lipSrc: 'cat',
  lipKey: 'C-100×50×20×2.3',
  lip: { H: '100', A: '50', C: '20', t: '2.3' },
  comp: PRESETS[0].rows,
  poly: POLY_DEFAULT,
  density: 'steel',
  fId: '235',
  fCustom: '235',
  unit: 'cm',
  rq: { Zx: '', Ix: '', Zy: '', Iy: '' },
  fams: ['HW', 'HM', 'HN', 'box', 'stk'],
};

/** 保存してあった入力を読み戻す(壊れた値・古い形式は既定値で埋める) */
function restore(x: unknown): St {
  if (!x || typeof x !== 'object') return DEFAULT;
  const o = x as Partial<St>;
  const nest = <K extends NestKey>(k: K): St[K] => ({ ...DEFAULT[k], ...((o[k] as object) ?? {}) }) as St[K];
  return {
    ...DEFAULT,
    ...o,
    kind: KINDS.some((k) => k.id === o.kind) ? (o.kind as Kind) : DEFAULT.kind,
    rect: nest('rect'),
    circle: nest('circle'),
    pipe: nest('pipe'),
    box: nest('box'),
    h: nest('h'),
    ch: nest('ch'),
    ang: nest('ang'),
    tee: nest('tee'),
    lip: nest('lip'),
    rq: nest('rq'),
    comp: Array.isArray(o.comp) ? o.comp : DEFAULT.comp,
    fams: Array.isArray(o.fams) ? o.fams : DEFAULT.fams,
    hSeries: H_SERIES.includes(o.hSeries as HSeries) ? (o.hSeries as HSeries) : DEFAULT.hSeries,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 入力 → 形
// ─────────────────────────────────────────────────────────────────────────────

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

type Resolved = {
  spec: ShapeSpec | null;
  name: string;
  steel: boolean;
  hEntry: HBeamCatalogEntry | null;
  /** 寸法の出どころ(規格名) */
  basis: string;
  info?: string;
};

function resolve(st: St): Resolved {
  switch (st.kind) {
    case 'rect': {
      if (st.rectUse === 'flat' && st.flatSrc === 'cat') {
        const it = findCat(CAT_FLAT, st.flatKey);
        return { spec: it.spec, name: flatName(it.spec), steel: true, hEntry: null, basis: FAMILY_LABEL.flat };
      }
      const spec: ShapeSpec = { kind: 'rect', b: num(st.rect.b), h: num(st.rect.h) };
      const steel = st.rectUse === 'flat';
      return { spec, name: steel ? flatName(spec) : `${st.rect.b}×${st.rect.h}`, steel, hEntry: null, basis: st.rectUse === 'wood' ? '木材' : st.rectUse === 'rc' ? 'RC(コンクリートの全断面)' : steel ? '平鋼(寸法入力)' : '長方形' };
    }
    case 'circle':
      return { spec: { kind: 'circle', d: num(st.circle.d) }, name: `φ${st.circle.d}`, steel: false, hEntry: null, basis: '円(中実)' };
    case 'pipe': {
      const spec: ShapeSpec = st.pipeSrc === 'cat' ? findCat(CAT_PIPE, st.pipeKey).spec : { kind: 'pipe', D: num(st.pipe.D), t: num(st.pipe.t) };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: st.pipeSrc === 'cat' ? FAMILY_LABEL.stk : '鋼管(寸法入力)' };
    }
    case 'box': {
      const it = st.boxSrc === 'cat' ? findCat(CAT_BOX, st.boxKey) : null;
      const base = it ? it.spec : { kind: 'box' as const, B: num(st.box.B), H: num(st.box.H), t: num(st.box.t) };
      if (base.kind !== 'box') return { spec: null, name: '', steel: true, hEntry: null, basis: '' };
      const ro = num(st.box.ro);
      const ri = num(st.box.ri);
      const spec: ShapeSpec = { ...base, ro: Number.isFinite(ro) ? ro : undefined, ri: Number.isFinite(ri) ? ri : undefined };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: it ? FAMILY_LABEL[it.family] : '角形鋼管(寸法入力)', info: `角の丸み 外 ${fmtLen(spec.ro ?? 2 * base.t)}・内 ${fmtLen(spec.ri ?? base.t)} mm` };
    }
    case 'h': {
      if (st.hSrc === 'cat') {
        const e = H_BEAM_CATALOG.find((x) => x.label === st.hLabel && x.series === st.hSeries) ?? H_DEFAULT;
        return { spec: { kind: 'h', H: e.H, B: e.B, tw: e.tw, tf: e.tf, r: e.r ?? 0 }, name: e.label, steel: true, hEntry: e, basis: `H 形鋼 ${H_SERIES_LABEL[e.series]} JIS G 3192・メーカーのカタログの値` };
      }
      const r = st.hBuilt ? 0 : num(st.h.r);
      const spec: ShapeSpec = { kind: 'h', H: num(st.h.H), B: num(st.h.B), tw: num(st.h.tw), tf: num(st.h.tf), r: Number.isFinite(r) ? r : 0 };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: st.hBuilt ? '溶接組立 H(r = 0)' : 'H 形(寸法入力)' };
    }
    case 'channel': {
      const spec: ShapeSpec = st.chSrc === 'cat' ? findCat(CAT_CH, st.chKey).spec : { kind: 'channel', H: num(st.ch.H), B: num(st.ch.B), tw: num(st.ch.tw), tf: num(st.ch.tf), r: num(st.ch.r) || 0 };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: st.chSrc === 'cat' ? FAMILY_LABEL.channel : '溝形(寸法入力)' };
    }
    case 'angle': {
      const spec: ShapeSpec = st.angSrc === 'cat' ? findCat(CAT_ANG, st.angKey).spec : { kind: 'angle', A: num(st.ang.A), B: num(st.ang.B), t: num(st.ang.t), r1: num(st.ang.r1) || 0, r2: num(st.ang.r2) || 0 };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: st.angSrc === 'cat' ? FAMILY_LABEL.angle : '山形(寸法入力)' };
    }
    case 'tee': {
      const spec: ShapeSpec = { kind: 'tee', B: num(st.tee.B), H: num(st.tee.H), tw: num(st.tee.tw), tf: num(st.tee.tf), r: num(st.tee.r) || 0 };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: 'T 形(寸法入力)' };
    }
    case 'lip': {
      const spec: ShapeSpec = st.lipSrc === 'cat' ? findCat(CAT_LIP, st.lipKey).spec : { kind: 'lip', H: num(st.lip.H), A: num(st.lip.A), C: num(st.lip.C), t: num(st.lip.t) };
      return { spec, name: shapeName(spec), steel: true, hEntry: null, basis: st.lipSrc === 'cat' ? FAMILY_LABEL.lip : 'リップ溝形(寸法入力)' };
    }
    case 'composite': {
      const rows = st.comp.map((r) => ({ sign: (r.op === '+' ? 1 : -1) as 1 | -1, type: r.type, x: num(r.x), y: num(r.y), w: num(r.w), h: num(r.h) }));
      const ok = (v: number) => Number.isFinite(v);
      const spec: ShapeSpec = {
        kind: 'composite',
        rects: rows.filter((r) => r.type === 'rect' && ok(r.x) && ok(r.y) && r.w > 0 && r.h > 0).map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, sign: r.sign })),
        circles: rows.filter((r) => r.type === 'circle' && ok(r.x) && ok(r.y) && r.w > 0).map((r) => ({ x: r.x, y: r.y, d: r.w, sign: r.sign })),
      };
      return { spec, name: '組み合わせ断面', steel: false, hEntry: null, basis: '長方形・円の足し引き' };
    }
    case 'polygon': {
      const r = parsePolygonText(st.poly);
      return { spec: { kind: 'polygon', polys: r.polys }, name: '多角形断面', steel: false, hEntry: null, basis: '座標の貼り付け', info: `多角形 ${r.polys.filter((p) => p.sign > 0).length} 個・穴 ${r.polys.filter((p) => p.sign < 0).length} 個${r.skipped ? `(3 点未満で捨てたもの ${r.skipped} 個)` : ''}` };
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 数字の書き方
// ─────────────────────────────────────────────────────────────────────────────

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = (n: number) => (n < 0 ? '⁻' : '') + String(Math.abs(n)).split('').map((c) => SUP[Number(c)]).join('');

/** 有効数字 4 桁。1,000 以上は整数、1,000 万以上は ×10ⁿ */
function fmtSig(x: number | undefined, sig = 4): string {
  if (x === undefined || !Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e7) {
    let e = Math.floor(Math.log10(a));
    let m = x / 10 ** e;
    if (Math.abs(Number(m.toFixed(sig - 1))) >= 10) {
      e += 1;
      m = x / 10 ** e;
    }
    return `${m.toFixed(sig - 1)}×10${sup(e)}`;
  }
  if (a >= 10 ** (sig - 1)) return Math.round(x).toLocaleString('ja-JP');
  const d = Math.min(8, Math.max(0, sig - 1 - Math.floor(Math.log10(a))));
  return x.toLocaleString('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d });
}
const fmtLen = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(1))) : '—');

type Dim = 1 | 2 | 3 | 4 | 6 | 'kg' | 'deg' | 'ratio';
const SUPU: Record<number, string> = { 1: '', 2: '²', 3: '³', 4: '⁴', 6: '⁶' };
const unitStr = (d: Dim, u: Unit) => (typeof d === 'number' ? `${u}${SUPU[d]}` : d === 'kg' ? 'kg/m' : d === 'deg' ? '°' : '—');
const conv = (v: number, d: Dim, u: Unit) => (typeof d === 'number' && u === 'cm' ? v / 10 ** d : v);
const show = (v: number | undefined, d: Dim, u: Unit) => (v === undefined ? '—' : d === 'deg' ? v.toFixed(2) : d === 'ratio' ? v.toFixed(3) : d === 'kg' ? fmtSig(v, 4) : fmtSig(conv(v, d, u)));
/** 表計算に貼る数字(区切りの読点・×10ⁿ を使わない) */
const raw = (v: number | undefined, d: Dim, u: Unit) => (v === undefined || !Number.isFinite(v) ? '' : String(Number(conv(v, d, u).toPrecision(6))));

// ─────────────────────────────────────────────────────────────────────────────
// 使う値(カタログの H 形鋼はカタログの値)
// ─────────────────────────────────────────────────────────────────────────────

type Vals = { A: number; kgm: number; Ix: number; Iy: number; Zx: number; Zy: number; ZxTop: number; ZxBot: number; ZyLeft: number; ZyRight: number; ix: number; iy: number; iMin: number; Zpx: number; Zpy: number };
type CatVals = Partial<Record<'A' | 'kgm' | 'Ix' | 'Iy' | 'Zx' | 'Zy' | 'ix' | 'iy' | 'Zpx' | 'Zpy', number>>;

function catVals(e: HBeamCatalogEntry, rot: boolean): CatVals {
  const m = (v: number | undefined, f: number) => (typeof v === 'number' ? v * f : undefined);
  const c: CatVals = {
    A: m(e.A_cm2, 100),
    kgm: e.unitWeightKgPerM,
    Ix: m(e.Ix_cm4, 1e4),
    Iy: m(e.Iy_cm4, 1e4),
    Zx: m(e.Zx_cm3, 1e3),
    Zy: m(e.Zy_cm3, 1e3),
    ix: m(e.ix_cm, 10),
    iy: m(e.iy_cm, 10),
    Zpx: m(e.Zpx_cm3, 1e3),
    Zpy: m(e.Zpy_cm3, 1e3),
  };
  if (!rot) return c;
  return { A: c.A, kgm: c.kgm, Ix: c.Iy, Iy: c.Ix, Zx: c.Zy, Zy: c.Zx, ix: c.iy, iy: c.ix, Zpx: c.Zpy, Zpy: c.Zpx };
}

function usedVals(p: SectionProps, rho: number, cat: CatVals | null): Vals {
  const v: Vals = {
    A: p.A,
    kgm: (p.A * rho) / 1000,
    Ix: p.Ix,
    Iy: p.Iy,
    Zx: p.Zx,
    Zy: p.Zy,
    ZxTop: p.ZxTop,
    ZxBot: p.ZxBot,
    ZyLeft: p.ZyLeft,
    ZyRight: p.ZyRight,
    ix: p.ix,
    iy: p.iy,
    iMin: p.iMin,
    Zpx: p.Zpx,
    Zpy: p.Zpy,
  };
  if (!cat) return v;
  const o = (k: keyof CatVals) => cat[k];
  if (o('A') !== undefined) v.A = o('A')!;
  if (o('kgm') !== undefined) v.kgm = o('kgm')!;
  if (o('Ix') !== undefined) v.Ix = o('Ix')!;
  if (o('Iy') !== undefined) v.Iy = o('Iy')!;
  if (o('Zx') !== undefined) v.Zx = v.ZxTop = v.ZxBot = o('Zx')!;
  if (o('Zy') !== undefined) v.Zy = v.ZyLeft = v.ZyRight = o('Zy')!;
  if (o('ix') !== undefined) v.ix = o('ix')!;
  if (o('iy') !== undefined) v.iy = o('iy')!;
  if (o('Zpx') !== undefined) v.Zpx = o('Zpx')!;
  if (o('Zpy') !== undefined) v.Zpy = o('Zpy')!;
  v.iMin = Math.min(v.ix, v.iy);
  return v;
}

// ─────────────────────────────────────────────────────────────────────────────
// 部品
// ─────────────────────────────────────────────────────────────────────────────

function Num({ k, v, set, step = '0.1', disabled, placeholder }: { k: string; v: string; set: (s: string) => void; step?: string; disabled?: boolean; placeholder?: string }) {
  return (
    <label className="block">
      <span className="block text-[10px] text-gray-500 mb-1">{k}</span>
      <input type="number" step={step} value={v} placeholder={placeholder} disabled={disabled} onChange={(e) => set(e.target.value)} className={`${field} font-mono${disabled ? ' bg-gray-100 text-gray-400' : ''}`} />
    </label>
  );
}

function Toggle<T extends string>({ value, set, options }: { value: T; set: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="flex gap-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => set(o.id)}
          aria-pressed={value === o.id}
          className={`flex-1 text-[11px] px-2 py-1 border ${value === o.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function CatSelect({ list, value, set, nameOf = keyOf }: { list: CatalogItem[]; value: string; set: (k: string) => void; nameOf?: (it: CatalogItem) => string }) {
  const groups = [...new Set(list.map((i) => i.family))];
  return (
    <select value={keyOf(findCat(list, value))} onChange={(e) => set(e.target.value)} className={`${field} font-mono`}>
      {groups.map((g) => (
        <optgroup key={g} label={FAMILY_LABEL[g]}>
          {list
            .filter((i) => i.family === g)
            .map((i) => (
              <option key={keyOf(i)} value={keyOf(i)}>
                {nameOf(i)}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

const SRC_OPTS: { id: Src; label: string }[] = [
  { id: 'cat', label: '規格表から' },
  { id: 'dim', label: '寸法を入れる' },
];

// ─────────────────────────────────────────────────────────────────────────────
// 断面の図
// ─────────────────────────────────────────────────────────────────────────────

function SectionDrawing({ g, p, steel }: { g: Geometry; p: SectionProps; steel: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const W = 460;
  const H = 380;
  const ml = 58;
  const mr = 96;
  const mt = 46;
  const mb = 54;
  const w = p.xmax - p.xmin;
  const h = p.ymax - p.ymin;
  const s = Math.min((W - ml - mr) / w, (H - mt - mb) / h);
  const dw = w * s;
  const dh = h * s;
  const ox = ml + (W - ml - mr - dw) / 2;
  const oy = mt + (H - mt - mb - dh) / 2;
  const X = (x: number) => ox + (x - p.xmin) * s;
  const Y = (y: number) => oy + (p.ymax - y) * s;
  const d = (pts: Pt[]) => `M${pts.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join('L')}Z`;
  const el = (q: Part, i: number, props: React.SVGProps<SVGPathElement> & React.SVGProps<SVGCircleElement>) =>
    q.kind === 'circle' ? <circle key={i} cx={X(q.cx)} cy={Y(q.cy)} r={q.r * s} {...props} /> : <path key={i} d={d(q.pts)} {...props} />;
  const plus = g.parts.filter((q) => q.sign > 0);
  const minus = g.parts.filter((q) => q.sign < 0);
  const gx = X(p.cx);
  const gy = Y(p.cy);
  const fillColor = steel ? INK : '#ebe8e1';
  const showPrincipal = Math.abs(p.Ixy) > 1e-6 * Math.max(p.Ix, p.Iy) && Math.abs(p.thetaDeg % 90) > 0.05;
  const th = (p.thetaDeg * Math.PI) / 180;
  // 主軸の線は x・y 軸と同じ枠(外形 + 余白)の中で止める
  const bx0 = ox - 14;
  const bx1 = ox + dw + 14;
  const by0 = oy - 12;
  const by1 = oy + dh + 12;
  const rayEnd = (a: number): [number, number] => {
    const dx = Math.cos(a);
    const dy = -Math.sin(a);
    const tx = dx > 1e-9 ? (bx1 - gx) / dx : dx < -1e-9 ? (bx0 - gx) / dx : Infinity;
    const ty = dy > 1e-9 ? (by1 - gy) / dy : dy < -1e-9 ? (by0 - gy) / dy : Infinity;
    const t = Math.min(tx, ty);
    return [gx + t * dx, gy + t * dy];
  };
  const asymX = Math.abs(p.cx - (p.xmin + p.xmax) / 2) > 0.005 * w;
  const tick = (x: number, y: number) => <line x1={x - 3} y1={y + 3} x2={x + 3} y2={y - 3} stroke={INK} strokeWidth={1} />;
  const txt = { fontSize: 10, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fill: INK } as const;
  const rx = ox + dw + 22; // 右の寸法線
  const by = oy + dh + 22; // 下の寸法線
  const lx = ox - 22; // 左の寸法線
  const ty = oy - 20; // 上の寸法線
  const axis = { stroke: ACCENT, strokeWidth: 1, strokeDasharray: '8 3 1.5 3' };
  const halo = { stroke: '#fff', strokeWidth: 3, strokeOpacity: 0.85 };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[520px] bg-white border border-gray-200" role="img" aria-label="断面の図(縮尺どおり)">
      <defs>
        <mask id={`${uid}s`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          {plus.map((q, i) => el(q, i, { fill: '#fff' }))}
          {minus.map((q, i) => el(q, i, { fill: '#000' }))}
        </mask>
        <mask id={`${uid}p`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          {plus.map((q, i) => el(q, i, { fill: '#fff', stroke: '#fff', strokeWidth: 2 }))}
        </mask>
        <mask id={`${uid}n`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          <rect x={0} y={0} width={W} height={H} fill="#fff" />
          {minus.map((q, i) => el(q, i, { fill: '#000' }))}
        </mask>
      </defs>
      {/* 輪郭(線を先に描き、面で内側の半分と継ぎ目を隠す。鋼材は塗りつぶしだけ) */}
      {!steel && (
        <>
          <g mask={`url(#${uid}n)`}>{plus.map((q, i) => el(q, i, { fill: 'none', stroke: INK, strokeWidth: 2 }))}</g>
          <g mask={`url(#${uid}p)`}>{minus.map((q, i) => el(q, i, { fill: 'none', stroke: INK, strokeWidth: 2 }))}</g>
        </>
      )}
      <rect x={0} y={0} width={W} height={H} fill={fillColor} mask={`url(#${uid}s)`} />

      {/* 図心軸 x・y */}
      <line x1={ox - 14} y1={gy} x2={ox + dw + 14} y2={gy} {...halo} />
      <line x1={gx} y1={oy - 12} x2={gx} y2={oy + dh + 12} {...halo} />
      <line x1={ox - 14} y1={gy} x2={ox + dw + 14} y2={gy} {...axis} />
      <line x1={gx} y1={oy - 12} x2={gx} y2={oy + dh + 12} {...axis} />
      <text x={ox + dw + 8} y={gy - 4} {...txt} fill={ACCENT}>
        x
      </text>
      <text x={gx + 4} y={oy - 6} {...txt} fill={ACCENT}>
        y
      </text>

      {/* 主軸(相乗モーメントがあるときだけ) */}
      {showPrincipal && (
        <g>
          {[th, th + Math.PI / 2].map((a, i) => {
            const [x1, y1] = rayEnd(a + Math.PI);
            const [x2, y2] = rayEnd(a);
            return (
              <g key={i}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} {...halo} strokeWidth={2.5} />
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ACCENT} strokeWidth={1} strokeDasharray="2 2" />
                <text x={x2 + 7 * Math.cos(a) - 3} y={y2 - 7 * Math.sin(a) + 3} {...txt} fill={ACCENT}>
                  {i === 0 ? '1' : '2'}
                </text>
              </g>
            );
          })}
          <text x={8} y={H - 10} {...txt} fill={ACCENT}>
            主軸 θ = {p.thetaDeg.toFixed(1)}°
          </text>
        </g>
      )}

      {/* 図心 */}
      <circle cx={gx} cy={gy} r={4} fill="#fff" stroke={ACCENT} strokeWidth={1} />
      <circle cx={gx} cy={gy} r={1.2} fill={ACCENT} />
      <text x={gx + 6} y={gy + 12} {...txt} fill={ACCENT}>
        G
      </text>

      {/* 下: 全幅 */}
      <line x1={X(p.xmin)} y1={oy + dh + 4} x2={X(p.xmin)} y2={by + 4} stroke={INK} strokeWidth={0.6} />
      <line x1={X(p.xmax)} y1={oy + dh + 4} x2={X(p.xmax)} y2={by + 4} stroke={INK} strokeWidth={0.6} />
      <line x1={X(p.xmin) - 4} y1={by} x2={X(p.xmax) + 4} y2={by} stroke={INK} strokeWidth={0.8} />
      {tick(X(p.xmin), by)}
      {tick(X(p.xmax), by)}
      <text x={(X(p.xmin) + X(p.xmax)) / 2} y={by + 14} textAnchor="middle" {...txt}>
        {fmtLen(w)}
      </text>

      {/* 左: 全せい */}
      <line x1={ox - 4} y1={Y(p.ymax)} x2={lx - 4} y2={Y(p.ymax)} stroke={INK} strokeWidth={0.6} />
      <line x1={ox - 4} y1={Y(p.ymin)} x2={lx - 4} y2={Y(p.ymin)} stroke={INK} strokeWidth={0.6} />
      <line x1={lx} y1={Y(p.ymax) - 4} x2={lx} y2={Y(p.ymin) + 4} stroke={INK} strokeWidth={0.8} />
      {tick(lx, Y(p.ymax))}
      {tick(lx, Y(p.ymin))}
      <text x={lx - 6} y={(Y(p.ymax) + Y(p.ymin)) / 2} textAnchor="middle" {...txt} transform={`rotate(-90 ${lx - 6} ${(Y(p.ymax) + Y(p.ymin)) / 2})`}>
        {fmtLen(h)}
      </text>

      {/* 右: 図心から上縁・下縁 */}
      {[p.ymax, p.ymin].map((yy) => (
        <line key={yy} x1={ox + dw + 4} y1={Y(yy)} x2={rx + 4} y2={Y(yy)} stroke={INK} strokeWidth={0.6} />
      ))}
      <line x1={rx} y1={Y(p.ymax) - 4} x2={rx} y2={Y(p.ymin) + 4} stroke={INK} strokeWidth={0.8} />
      {tick(rx, Y(p.ymax))}
      {tick(rx, gy)}
      {tick(rx, Y(p.ymin))}
      <text x={rx + 6} y={(Y(p.ymax) + gy) / 2 + 3} {...txt}>
        上 {fmtLen(p.ymax - p.cy)}
      </text>
      <text x={rx + 6} y={(gy + Y(p.ymin)) / 2 + 3} {...txt}>
        下 {fmtLen(p.cy - p.ymin)}
      </text>

      {/* 上: 図心から左縁・右縁(左右で違うときだけ) */}
      {asymX && (
        <g>
          {[p.xmin, p.xmax].map((xx) => (
            <line key={xx} x1={X(xx)} y1={oy - 4} x2={X(xx)} y2={ty - 4} stroke={INK} strokeWidth={0.6} />
          ))}
          <line x1={X(p.xmin) - 4} y1={ty} x2={X(p.xmax) + 4} y2={ty} stroke={INK} strokeWidth={0.8} />
          {tick(X(p.xmin), ty)}
          {tick(gx, ty)}
          {tick(X(p.xmax), ty)}
          <text x={(X(p.xmin) + gx) / 2} y={ty - 6} textAnchor="middle" {...txt}>
            左 {fmtLen(p.cx - p.xmin)}
          </text>
          <text x={(gx + X(p.xmax)) / 2} y={ty - 6} textAnchor="middle" {...txt}>
            右 {fmtLen(p.xmax - p.cx)}
          </text>
        </g>
      )}
      <text x={W - 8} y={H - 10} textAnchor="end" {...txt} fill="#8a8a85">
        単位 mm · 縮尺どおり
      </text>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 本体
// ─────────────────────────────────────────────────────────────────────────────

type Slot = { id: string; name: string; basis: string; rot: boolean; v: Vals; st: St };

const CMP_ROWS: { k: keyof Vals; label: string; sym: string; dim: Dim }[] = [
  { k: 'A', label: '断面積', sym: 'A', dim: 2 },
  { k: 'kgm', label: '単位重量', sym: 'w', dim: 'kg' },
  { k: 'Ix', label: '断面二次モーメント', sym: 'Ix', dim: 4 },
  { k: 'Iy', label: '断面二次モーメント', sym: 'Iy', dim: 4 },
  { k: 'Zx', label: '断面係数(小さい方)', sym: 'Zx', dim: 3 },
  { k: 'Zy', label: '断面係数(小さい方)', sym: 'Zy', dim: 3 },
  { k: 'ix', label: '断面二次半径', sym: 'ix', dim: 1 },
  { k: 'iy', label: '断面二次半径', sym: 'iy', dim: 1 },
  { k: 'iMin', label: '最小の断面二次半径', sym: 'i_min', dim: 1 },
  { k: 'Zpx', label: '塑性断面係数', sym: 'Zpx', dim: 3 },
  { k: 'Zpy', label: '塑性断面係数', sym: 'Zpy', dim: 3 },
];

const SLOT_NAMES = ['A', 'B', 'C', 'D'];
const SEARCH_FAMS: SearchFamily[] = ['HW', 'HM', 'HN', 'box', 'stk', 'channel', 'angle', 'lip', 'flat', 'wood'];

type TRow = { group?: string; label: string; sym: string; dim: Dim; calc?: number; cat?: number; used?: 'calc' | 'cat' };

export default function SectionCalc() {
  const [st, setSt] = useState<St>(DEFAULT);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [msg, setMsg] = useState('');
  const topRef = useRef<HTMLDivElement>(null);

  // 保存してあった入力を読む(初回だけ)。読み込む前の既定値で上書きしないように loaded を見る
  const loaded = useRef(false);
  useEffect(() => {
    // 描画の後に読む(サーバーで描いた既定値の画面と食い違わないように)
    const id = window.setTimeout(() => {
      try {
        const a = localStorage.getItem(KEY_STATE);
        if (a) setSt(restore(JSON.parse(a)));
        const b = localStorage.getItem(KEY_CMP);
        if (b) {
          const arr = JSON.parse(b);
          if (Array.isArray(arr)) setSlots(arr.slice(0, 4).map((x: Slot) => ({ ...x, st: restore(x.st) })));
        }
      } catch {
        // 読めなければ既定値のまま
      }
      loaded.current = true;
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY_STATE, JSON.stringify(st));
    } catch {
      // 保存できなくても計算は続ける
    }
  }, [st]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY_CMP, JSON.stringify(slots));
    } catch {
      // 同上
    }
  }, [slots]);

  const up = (patch: Partial<St>) => setSt((s) => ({ ...s, ...patch }));
  const upIn = <K extends NestKey>(k: K, patch: Partial<St[K]>) => setSt((s) => ({ ...s, [k]: { ...s[k], ...patch } }));

  const setKind = (kind: Kind) =>
    setSt((s) => ({
      ...s,
      kind,
      density: STEEL_KINDS.includes(kind) ? 'steel' : kind === 'rect' ? (s.rectUse === 'wood' ? 'sugi' : s.rectUse === 'rc' ? 'rc' : 'steel') : s.density,
    }));
  const setRectUse = (rectUse: RectUse) => setSt((s) => ({ ...s, rectUse, density: rectUse === 'wood' ? 'sugi' : rectUse === 'rc' ? 'rc' : rectUse === 'flat' ? 'steel' : s.density }));

  // ── 計算
  const rv = useMemo(() => resolve(st), [st]);
  const geom = useMemo(() => {
    const g = rv.spec ? shapeGeom(rv.spec) : null;
    return g && st.rot ? rotateGeom90(g) : g;
  }, [rv, st.rot]);
  const p = useMemo(() => (geom ? computeSection(geom) : null), [geom]);
  const dens = DENSITIES.find((x) => x.id === st.density) ?? DENSITIES[0];
  const cat = useMemo(() => (rv.hEntry ? catVals(rv.hEntry, st.rot) : null), [rv.hEntry, st.rot]);
  const v = useMemo(() => (p ? usedVals(p, dens.rho, cat) : null), [p, dens.rho, cat]);
  const F = st.fId === 'custom' ? num(st.fCustom) : Number(st.fId);
  const wt = useMemo(() => (rv.steel && rv.spec ? widthThickness(rv.spec, F) : null), [rv, F]);
  const u = st.unit;

  // ── 表の行
  const rows: TRow[] = useMemo(() => {
    if (!p || !v) return [];
    const c = cat ?? {};
    const isCat = !!cat;
    const out: TRow[] = [
      { group: '面積・重さ・図心', label: '断面積', sym: 'A', dim: 2, calc: p.A, cat: c.A, used: isCat && c.A !== undefined ? 'cat' : 'calc' },
      { label: `単位重量(${isCat ? 'カタログ' : `${dens.label} ${dens.rho} t/m³`})`, sym: 'w', dim: 'kg', calc: (p.A * dens.rho) / 1000, cat: c.kgm, used: isCat && c.kgm !== undefined ? 'cat' : 'calc' },
      { label: '図心の位置(左の縁から)', sym: 'ex', dim: 1, calc: p.cx - p.xmin },
      { label: '図心の位置(下の縁から)', sym: 'ey', dim: 1, calc: p.cy - p.ymin },
      { label: '図心から上の縁 / 下の縁', sym: 'c上', dim: 1, calc: p.ymax - p.cy },
      { label: '', sym: 'c下', dim: 1, calc: p.cy - p.ymin },
      { label: '図心から左の縁 / 右の縁', sym: 'c左', dim: 1, calc: p.cx - p.xmin },
      { label: '', sym: 'c右', dim: 1, calc: p.xmax - p.cx },
      { group: '断面二次モーメント(図心を通る軸)', label: 'x 軸まわり(横の軸・せいの向きに曲げる)', sym: 'Ix', dim: 4, calc: p.Ix, cat: c.Ix, used: isCat ? 'cat' : 'calc' },
      { label: 'y 軸まわり(縦の軸)', sym: 'Iy', dim: 4, calc: p.Iy, cat: c.Iy, used: isCat ? 'cat' : 'calc' },
      { label: '断面相乗モーメント', sym: 'Ixy', dim: 4, calc: Math.abs(p.Ixy) < 1e-9 * Math.max(p.Ix, p.Iy) ? 0 : p.Ixy },
    ];
    const principal = Math.abs(p.Ixy) > 1e-6 * Math.max(p.Ix, p.Iy);
    if (principal) {
      out.push(
        { group: '主軸(Ixy ≠ 0 の形。山形鋼・Z 形など)', label: '主軸 1 まわり(最大)', sym: 'I1', dim: 4, calc: p.I1 },
        { label: '主軸 2 まわり(最小)', sym: 'I2', dim: 4, calc: p.I2 },
        { label: 'x 軸から主軸 1 までの角度(反時計回り)', sym: 'θ', dim: 'deg', calc: p.thetaDeg },
      );
    }
    out.push(
      { group: '断面係数(縁ごと。I ÷ 図心から縁までの距離)', label: 'x 軸まわり 上の縁', sym: 'Zx上', dim: 3, calc: p.ZxTop, cat: c.Zx, used: isCat ? 'cat' : 'calc' },
      { label: 'x 軸まわり 下の縁', sym: 'Zx下', dim: 3, calc: p.ZxBot, cat: c.Zx, used: isCat ? 'cat' : 'calc' },
      { label: 'y 軸まわり 左の縁', sym: 'Zy左', dim: 3, calc: p.ZyLeft, cat: c.Zy, used: isCat ? 'cat' : 'calc' },
      { label: 'y 軸まわり 右の縁', sym: 'Zy右', dim: 3, calc: p.ZyRight, cat: c.Zy, used: isCat ? 'cat' : 'calc' },
      { group: '断面二次半径 i = √(I/A)', label: 'x 軸まわり', sym: 'ix', dim: 1, calc: p.ix, cat: c.ix, used: isCat ? 'cat' : 'calc' },
      { label: 'y 軸まわり', sym: 'iy', dim: 1, calc: p.iy, cat: c.iy, used: isCat ? 'cat' : 'calc' },
      { label: '最小(主軸 2 まわり。座屈で効く)', sym: 'i_min', dim: 1, calc: p.iMin },
      { group: '塑性断面係数(面積を二等分する軸のまわり)', label: 'x 軸まわり', sym: 'Zpx', dim: 3, calc: p.Zpx, cat: c.Zpx, used: isCat ? 'cat' : 'calc' },
      { label: 'y 軸まわり', sym: 'Zpy', dim: 3, calc: p.Zpy, cat: c.Zpy, used: isCat ? 'cat' : 'calc' },
      { label: '形状係数 Zpx / Zx(小さい方)', sym: 'fx', dim: 'ratio', calc: p.Zpx / p.Zx },
      { label: '形状係数 Zpy / Zy(小さい方)', sym: 'fy', dim: 'ratio', calc: p.Zpy / p.Zy },
    );
    if (p.J !== undefined || p.Iw !== undefined) {
      out.push({ group: 'ねじり(薄肉断面の近似式)', label: 'サン・ブナンのねじり定数', sym: 'J', dim: 4, calc: p.J });
      if (p.Iw !== undefined) out.push({ label: '曲げねじり定数', sym: 'Iw', dim: 6, calc: p.Iw });
    }
    return out;
  }, [p, v, cat, dens]);

  // ── 逆引き
  const rqMm = {
    Zx: num(st.rq.Zx) > 0 ? num(st.rq.Zx) * 1e3 : undefined,
    Ix: num(st.rq.Ix) > 0 ? num(st.rq.Ix) * 1e4 : undefined,
    Zy: num(st.rq.Zy) > 0 ? num(st.rq.Zy) * 1e3 : undefined,
    Iy: num(st.rq.Iy) > 0 ? num(st.rq.Iy) * 1e4 : undefined,
  };
  const hasRq = Object.values(rqMm).some((x) => x !== undefined);
  const rqKey = JSON.stringify(rqMm);
  const famKey = st.fams.join(',');
  const search = useMemo(() => {
    if (!hasRq || !st.fams.length) return null;
    return searchSections(JSON.parse(rqKey), SEARCH_FAMS.filter((f) => famKey.split(',').includes(f)));
  }, [hasRq, rqKey, famKey, st.fams.length]);

  const loadHit = (hit: SearchHit) => {
    const ref = hit.ref;
    setSt((s) => {
      if (ref.type === 'h') {
        const e = H_BEAM_CATALOG.find((x) => x.label === ref.label);
        if (!e) return s;
        return { ...s, kind: 'h', hSrc: 'cat', hSeries: e.series, hCall: hCallName(e), hLabel: e.label, rot: false, density: 'steel' };
      }
      if (ref.type === 'wood') return { ...s, kind: 'rect', rectUse: 'wood', rect: { b: String(ref.b), h: String(ref.h) }, rot: false, density: 'sugi' };
      const key = shapeName(ref.spec);
      const base = { ...s, rot: false, density: 'steel' };
      switch (ref.family) {
        case 'stkr-sq':
        case 'stkr-rect':
          return { ...base, kind: 'box', boxSrc: 'cat', boxKey: key, box: { ...s.box, ro: '', ri: '' } };
        case 'stk':
          return { ...base, kind: 'pipe', pipeSrc: 'cat', pipeKey: key };
        case 'angle':
          return { ...base, kind: 'angle', angSrc: 'cat', angKey: key };
        case 'channel':
          return { ...base, kind: 'channel', chSrc: 'cat', chKey: key };
        case 'lip':
          return { ...base, kind: 'lip', lipSrc: 'cat', lipKey: key };
        case 'flat':
          return { ...base, kind: 'rect', rectUse: 'flat', flatSrc: 'cat', flatKey: key };
      }
    });
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ── 比較
  const addSlot = () => {
    if (!v || slots.length >= 4) return;
    setSlots((xs) => [...xs, { id: `${Date.now()}`, name: rv.name + (st.rot ? '(90° 回転)' : ''), basis: cat ? 'カタログの値' : '寸法から計算', rot: st.rot, v, st }]);
  };

  // ── コピー
  const flash = (t: string) => {
    setMsg(t);
    window.setTimeout(() => setMsg(''), 1800);
  };
  const copyText = (text: string) => {
    if (!navigator.clipboard) return flash('この環境ではコピーできません');
    navigator.clipboard.writeText(text).then(
      () => flash('コピーしました(表計算に貼り付けできます)'),
      () => flash('コピーできませんでした'),
    );
  };
  const copyResult = () => {
    const lines = [`断面\t${rv.name}${st.rot ? '(90° 回転)' : ''}`, `寸法の出どころ\t${rv.basis}`, ['項目', '記号', cat ? '計算値' : '値', '単位', ...(cat ? ['カタログ', '使う値'] : [])].join('\t')];
    let grp = '';
    for (const r of rows) {
      if (r.group) grp = r.group;
      lines.push([r.label || grp, r.sym, raw(r.calc, r.dim, u), unitStr(r.dim, u), ...(cat ? [raw(r.cat, r.dim, u), r.used === 'cat' ? 'カタログ' : '計算'] : [])].join('\t'));
    }
    if (wt) lines.push(`幅厚比の種別(F = ${F})\t柱 ${wt.column}\t梁 ${wt.beam ?? '表に無い'}`);
    copyText(lines.join('\n'));
  };
  const copyCompare = () => {
    const lines = [['項目', '記号', '単位', ...slots.map((s, i) => `${SLOT_NAMES[i]} ${s.name}`)].join('\t')];
    for (const r of CMP_ROWS) lines.push([r.label, r.sym, unitStr(r.dim, u), ...slots.map((s) => raw(s.v[r.k], r.dim, u))].join('\t'));
    copyText(lines.join('\n'));
  };

  // ── 答えの面
  const head = (() => {
    if (!p || !v) return { label: '寸法を確かめてください', value: '—', unit: '', sub: '厚さ × 2 が外形より小さいこと・引く図形が足す図形より小さいこと' };
    return {
      label: `断面係数 Zx(x 軸まわり・上下の縁の小さい方)${cat ? '・カタログの値' : ''}`,
      value: show(v.Zx, 3, u),
      unit: unitStr(3, u),
      sub: `${rv.name}${st.rot ? '(90° 回転)' : ''} · Ix ${show(v.Ix, 4, u)} ${unitStr(4, u)} · A ${show(v.A, 2, u)} ${unitStr(2, u)} · ${fmtSig(v.kgm)} kg/m`,
    };
  })();

  const hasRot = !['circle', 'pipe'].includes(st.kind);
  const ratioCls = (r: Rank | null) => (r === 'FD' ? 'text-[#b4402f] font-bold' : r === 'FA' ? 'text-[#2f6f5e] font-bold' : 'font-bold');

  // カタログの種別(括弧なし = SN400、括弧内 = SN490)
  const catRank = (s?: string) => {
    const m = s?.match(/^(F[A-D])(?:[（(](F[A-D])[）)])?/);
    return m ? { s400: m[1], s490: m[2] } : null;
  };

  return (
    <div className="p-4 text-[12px] text-gray-700" ref={topRef}>
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 print:block">
        {/* ───────────── 入力 ───────────── */}
        <div className="space-y-3 print:hidden">
          <div className={box}>
            <span className={label}>形</span>
            <div className="grid grid-cols-3 gap-1">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setKind(k.id)}
                  aria-pressed={st.kind === k.id}
                  className={`text-left text-[11px] px-2 py-1.5 border ${st.kind === k.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          <div className={box}>
            <span className={label}>寸法(mm)</span>

            {st.kind === 'h' && (
              <>
                <Toggle value={st.hSrc} set={(x) => {
                  if (x === 'dim' && rv.hEntry) {
                    const e = rv.hEntry;
                    up({ hSrc: x, h: { H: String(e.H), B: String(e.B), tw: String(e.tw), tf: String(e.tf), r: String(e.r ?? 0) } });
                  } else up({ hSrc: x });
                }} options={[{ id: 'cat', label: 'カタログから' }, { id: 'dim', label: '寸法・溶接組立' }]} />
                {st.hSrc === 'cat' ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="block text-[10px] text-gray-500 mb-1">シリーズ</span>
                        <select value={st.hSeries} onChange={(e) => {
                          const s = e.target.value as HSeries;
                          const c = callsOf(s)[0];
                          up({ hSeries: s, hCall: c, hLabel: sizesOf(s, c)[0]?.label ?? '' });
                        }} className={field}>
                          {H_SERIES.map((s) => (
                            <option key={s} value={s}>{H_SERIES_LABEL[s]}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-gray-500 mb-1">呼称</span>
                        <select value={st.hCall} onChange={(e) => up({ hCall: e.target.value, hLabel: sizesOf(st.hSeries, e.target.value)[0]?.label ?? '' })} className={`${field} font-mono`}>
                          {callsOf(st.hSeries).map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="block">
                      <span className="block text-[10px] text-gray-500 mb-1">サイズ(H×B×tw×tf、r)</span>
                      <select value={st.hLabel} onChange={(e) => up({ hLabel: e.target.value })} className={`${field} font-mono`}>
                        {sizesOf(st.hSeries, st.hCall).map((e) => (
                          <option key={e.label} value={e.label}>
                            {e.label}{e.r !== undefined ? ` r${e.r}` : ''}{e.unitWeightKgPerM ? ` ${e.unitWeightKgPerM} kg/m` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="text-[10px] text-gray-500">断面性能はメーカーのカタログの値を使う(計算値と並べて表に出す)。</p>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <Num k="せい H" v={st.h.H} set={(x) => upIn('h', { H: x })} step="1" />
                      <Num k="幅 B" v={st.h.B} set={(x) => upIn('h', { B: x })} step="1" />
                      <Num k="ウェブ厚 tw" v={st.h.tw} set={(x) => upIn('h', { tw: x })} />
                      <Num k="フランジ厚 tf" v={st.h.tf} set={(x) => upIn('h', { tf: x })} />
                      <Num k="フィレット r" v={st.hBuilt ? '0' : st.h.r} set={(x) => upIn('h', { r: x })} step="1" disabled={st.hBuilt} />
                    </div>
                    <label className="flex items-center gap-1 text-[11px]">
                      <input type="checkbox" checked={st.hBuilt} onChange={(e) => up({ hBuilt: e.target.checked })} /> 溶接組立 H(フィレットなし r = 0。すみ肉溶接の脚は見ない)
                    </label>
                  </>
                )}
              </>
            )}

            {st.kind === 'box' && (
              <>
                <Toggle value={st.boxSrc} set={(x) => {
                  if (x === 'dim' && rv.spec?.kind === 'box') up({ boxSrc: x, box: { ...st.box, B: String(rv.spec.B), H: String(rv.spec.H), t: String(rv.spec.t) } });
                  else up({ boxSrc: x });
                }} options={SRC_OPTS} />
                {st.boxSrc === 'cat' ? (
                  <CatSelect list={CAT_BOX} value={st.boxKey} set={(k) => up({ boxKey: k })} />
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <Num k="せい H" v={st.box.H} set={(x) => upIn('box', { H: x })} step="1" />
                    <Num k="幅 B" v={st.box.B} set={(x) => upIn('box', { B: x })} step="1" />
                    <Num k="厚さ t" v={st.box.t} set={(x) => upIn('box', { t: x })} />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Num k="角の外側の半径 ro" v={st.box.ro} set={(x) => upIn('box', { ro: x })} placeholder={rv.spec?.kind === 'box' ? `空欄 = 2t = ${fmtLen(2 * rv.spec.t)}` : ''} />
                  <Num k="角の内側の半径 ri" v={st.box.ri} set={(x) => upIn('box', { ri: x })} placeholder={rv.spec?.kind === 'box' ? `空欄 = t = ${fmtLen(rv.spec.t)}` : ''} />
                </div>
                <p className="text-[10px] text-gray-500">角の丸みは空欄なら外 2t・内 t とみなす。JIS G 3466 の表の値と □-50×2.3・□-100×3.2 で 0.5% 以内。厚い管は JIS の丸みが大きく 1〜3% 大きめに出る(メーカーの値があれば入れる)。</p>
              </>
            )}

            {st.kind === 'pipe' && (
              <>
                <Toggle value={st.pipeSrc} set={(x) => {
                  if (x === 'dim' && rv.spec?.kind === 'pipe') up({ pipeSrc: x, pipe: { D: String(rv.spec.D), t: String(rv.spec.t) } });
                  else up({ pipeSrc: x });
                }} options={SRC_OPTS} />
                {st.pipeSrc === 'cat' ? (
                  <CatSelect list={CAT_PIPE} value={st.pipeKey} set={(k) => up({ pipeKey: k })} />
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Num k="外径 D" v={st.pipe.D} set={(x) => upIn('pipe', { D: x })} />
                    <Num k="厚さ t" v={st.pipe.t} set={(x) => upIn('pipe', { t: x })} />
                  </div>
                )}
              </>
            )}

            {st.kind === 'channel' && (
              <>
                <Toggle value={st.chSrc} set={(x) => {
                  if (x === 'dim' && rv.spec?.kind === 'channel') up({ chSrc: x, ch: { H: String(rv.spec.H), B: String(rv.spec.B), tw: String(rv.spec.tw), tf: String(rv.spec.tf), r: String(rv.spec.r ?? 0) } });
                  else up({ chSrc: x });
                }} options={SRC_OPTS} />
                {st.chSrc === 'cat' ? (
                  <CatSelect list={CAT_CH} value={st.chKey} set={(k) => up({ chKey: k })} />
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <Num k="せい H" v={st.ch.H} set={(x) => upIn('ch', { H: x })} step="1" />
                    <Num k="幅 B" v={st.ch.B} set={(x) => upIn('ch', { B: x })} step="1" />
                    <Num k="ウェブ厚 tw" v={st.ch.tw} set={(x) => upIn('ch', { tw: x })} />
                    <Num k="フランジ厚 tf" v={st.ch.tf} set={(x) => upIn('ch', { tf: x })} />
                    <Num k="フィレット r1" v={st.ch.r} set={(x) => upIn('ch', { r: x })} step="1" />
                  </div>
                )}
                <p className="text-[10px] text-gray-500">フランジの内側のこう配と先端の丸み r2 は見ない(フランジを平行な板とみなす)。JIS の表の値と 2〜4% ずれる。</p>
              </>
            )}

            {st.kind === 'angle' && (
              <>
                <Toggle value={st.angSrc} set={(x) => {
                  if (x === 'dim' && rv.spec?.kind === 'angle') up({ angSrc: x, ang: { A: String(rv.spec.A), B: String(rv.spec.B), t: String(rv.spec.t), r1: String(rv.spec.r1 ?? 0), r2: String(rv.spec.r2 ?? 0) } });
                  else up({ angSrc: x });
                }} options={[{ id: 'cat', label: '等辺(規格表)' }, { id: 'dim', label: '寸法(不等辺も)' }]} />
                {st.angSrc === 'cat' ? (
                  <CatSelect list={CAT_ANG} value={st.angKey} set={(k) => up({ angKey: k })} />
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <Num k="縦の辺 A" v={st.ang.A} set={(x) => upIn('ang', { A: x })} step="1" />
                    <Num k="横の辺 B" v={st.ang.B} set={(x) => upIn('ang', { B: x })} step="1" />
                    <Num k="厚さ t" v={st.ang.t} set={(x) => upIn('ang', { t: x })} />
                    <Num k="入隅の丸み r1" v={st.ang.r1} set={(x) => upIn('ang', { r1: x })} />
                    <Num k="先端の丸み r2" v={st.ang.r2} set={(x) => upIn('ang', { r2: x })} />
                  </div>
                )}
                <p className="text-[10px] text-gray-500">山形鋼は x・y 軸が主軸でない。座屈は主軸 2 まわり(i_min)で効く。表の主軸の行と図の破線を見る。</p>
              </>
            )}

            {st.kind === 'lip' && (
              <>
                <Toggle value={st.lipSrc} set={(x) => {
                  if (x === 'dim' && rv.spec?.kind === 'lip') up({ lipSrc: x, lip: { H: String(rv.spec.H), A: String(rv.spec.A), C: String(rv.spec.C), t: String(rv.spec.t) } });
                  else up({ lipSrc: x });
                }} options={SRC_OPTS} />
                {st.lipSrc === 'cat' ? (
                  <CatSelect list={CAT_LIP} value={st.lipKey} set={(k) => up({ lipKey: k })} />
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    <Num k="せい H" v={st.lip.H} set={(x) => upIn('lip', { H: x })} step="1" />
                    <Num k="幅 A" v={st.lip.A} set={(x) => upIn('lip', { A: x })} step="1" />
                    <Num k="リップ C" v={st.lip.C} set={(x) => upIn('lip', { C: x })} step="1" />
                    <Num k="厚さ t" v={st.lip.t} set={(x) => upIn('lip', { t: x })} />
                  </div>
                )}
                <p className="text-[10px] text-gray-500">角は内側の半径 1.5t の丸みとして計算(JIS G 3350 の表の値と 2% 以内)。</p>
              </>
            )}

            {st.kind === 'tee' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Num k="フランジ幅 B" v={st.tee.B} set={(x) => upIn('tee', { B: x })} step="1" />
                  <Num k="全体のせい H" v={st.tee.H} set={(x) => upIn('tee', { H: x })} step="1" />
                  <Num k="ウェブ厚 tw" v={st.tee.tw} set={(x) => upIn('tee', { tw: x })} />
                  <Num k="フランジ厚 tf" v={st.tee.tf} set={(x) => upIn('tee', { tf: x })} />
                  <Num k="フィレット r" v={st.tee.r} set={(x) => upIn('tee', { r: x })} step="1" />
                </div>
                <label className="block">
                  <span className="block text-[10px] text-gray-500 mb-1">H 形鋼を半分に切った CT 形鋼の寸法を入れる</span>
                  <select value="" onChange={(e) => {
                    const h = H_BEAM_CATALOG.find((x) => x.label === e.target.value);
                    if (h) up({ tee: { B: String(h.B), H: String(h.H / 2), tw: String(h.tw), tf: String(h.tf), r: String(h.r ?? 0) } });
                  }} className={`${field} font-mono`}>
                    <option value="">H 形鋼を選ぶ…</option>
                    {H_SERIES.map((s) => (
                      <optgroup key={s} label={H_SERIES_LABEL[s]}>
                        {H_BEAM_CATALOG.filter((e) => e.series === s).map((e) => (
                          <option key={e.label} value={e.label}>{e.label}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </>
            )}

            {st.kind === 'rect' && (
              <>
                <Toggle value={st.rectUse} set={setRectUse} options={[{ id: 'wood', label: '木材' }, { id: 'rc', label: 'RC' }, { id: 'flat', label: '平鋼' }, { id: 'other', label: 'その他' }]} />
                {st.rectUse === 'flat' && <Toggle value={st.flatSrc} set={(x) => {
                  if (x === 'dim' && rv.spec?.kind === 'rect') up({ flatSrc: x, rect: { b: String(rv.spec.b), h: String(rv.spec.h) } });
                  else up({ flatSrc: x });
                }} options={SRC_OPTS} />}
                {st.rectUse === 'flat' && st.flatSrc === 'cat' ? (
                  <CatSelect list={CAT_FLAT} value={st.flatKey} set={(k) => up({ flatKey: k })} nameOf={(i) => flatName(i.spec)} />
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="block text-[10px] text-gray-500 mb-1">{st.rectUse === 'flat' ? '厚さ t(横)' : '幅 b(横)'}</span>
                      <input type="number" list={st.rectUse === 'wood' ? 'yy-sec-ww' : undefined} value={st.rect.b} onChange={(e) => upIn('rect', { b: e.target.value })} className={`${field} font-mono`} />
                    </label>
                    <label className="block">
                      <span className="block text-[10px] text-gray-500 mb-1">{st.rectUse === 'flat' ? '幅(縦・荷重の向き)' : 'せい h(縦・荷重の向き)'}</span>
                      <input type="number" list={st.rectUse === 'wood' ? 'yy-sec-wd' : undefined} value={st.rect.h} onChange={(e) => upIn('rect', { h: e.target.value })} className={`${field} font-mono`} />
                    </label>
                    <datalist id="yy-sec-ww">{WOOD_WIDTHS.map((x) => <option key={x} value={x} />)}</datalist>
                    <datalist id="yy-sec-wd">{WOOD_DEPTHS.map((x) => <option key={x} value={x} />)}</datalist>
                  </div>
                )}
                {st.rectUse === 'wood' && <p className="text-[10px] text-gray-500">流通寸法の候補: 幅 {WOOD_WIDTHS.join('・')}、せい {WOOD_DEPTHS.join('・')}。欠き込み・ボルト孔は引いていない(引くなら「組み合わせ」で)。</p>}
                {st.rectUse === 'rc' && <p className="text-[10px] text-gray-500">コンクリートの全断面の値(鉄筋・ひび割れは見ない)。スラブ付きの T 形は「組み合わせ」の例から。</p>}
              </>
            )}

            {st.kind === 'circle' && <Num k="直径 d" v={st.circle.d} set={(x) => upIn('circle', { d: x })} step="1" />}

            {st.kind === 'composite' && (
              <>
                <select value="" onChange={(e) => {
                  const pr = PRESETS.find((x) => x.id === e.target.value);
                  if (pr) up({ comp: pr.rows });
                }} className={field}>
                  <option value="">例から始める…</option>
                  {PRESETS.map((pr) => (
                    <option key={pr.id} value={pr.id}>{pr.label}</option>
                  ))}
                </select>
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                      <th className="font-normal text-left py-1 w-[34px]">足引</th>
                      <th className="font-normal text-left py-1 w-[52px]">形</th>
                      <th className="font-normal text-left py-1">x</th>
                      <th className="font-normal text-left py-1">y</th>
                      <th className="font-normal text-left py-1">w / d</th>
                      <th className="font-normal text-left py-1">h</th>
                      <th className="w-[18px]" />
                    </tr>
                  </thead>
                  <tbody>
                    {st.comp.map((r, i) => {
                      const set = (patch: Partial<CompRow>) => up({ comp: st.comp.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                      const cell = 'w-full text-[11px] px-1 py-1 font-mono';
                      return (
                        <tr key={i} className="border-b border-gray-200">
                          <td className="py-0.5 pr-1">
                            <select value={r.op} onChange={(e) => set({ op: e.target.value as '+' | '-' })} className={`${cell} ${r.op === '-' ? 'text-[#b4402f]' : ''}`} aria-label="足す・引く">
                              <option value="+">+</option>
                              <option value="-">−</option>
                            </select>
                          </td>
                          <td className="py-0.5 pr-1">
                            <select value={r.type} onChange={(e) => set({ type: e.target.value as 'rect' | 'circle' })} className={cell} aria-label="形">
                              <option value="rect">長方形</option>
                              <option value="circle">円</option>
                            </select>
                          </td>
                          {(['x', 'y', 'w', 'h'] as const).map((k) => (
                            <td key={k} className="py-0.5 pr-1">
                              <input type="number" value={k === 'h' && r.type === 'circle' ? '' : r[k]} disabled={k === 'h' && r.type === 'circle'} onChange={(e) => set({ [k]: e.target.value })} className={`${cell}${k === 'h' && r.type === 'circle' ? ' bg-gray-100' : ''}`} aria-label={k} />
                            </td>
                          ))}
                          <td className="py-0.5 text-right">
                            <button type="button" onClick={() => up({ comp: st.comp.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-[#b4402f] px-1" aria-label="この行を消す">
                              ×
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="flex gap-3 text-[11px]">
                  <button type="button" className="underline text-[#2f6f5e]" onClick={() => up({ comp: [...st.comp, R('+', 'rect', 0, 0, 100, 100)] })}>長方形を足す</button>
                  <button type="button" className="underline text-[#2f6f5e]" onClick={() => up({ comp: [...st.comp, R('-', 'circle', 0, 0, 50, 0)] })}>円の穴を足す</button>
                </div>
                <p className="text-[10px] text-gray-500">長方形は左下の角の座標 (x, y) と幅 w・高さ h。円は中心の座標 (x, y) と直径 d(w の欄)。原点はどこでもよい(図心は計算で出る)。足す図形どうしは重ねない(重なった所は 2 回数える)。全体が一体に働く前提(合わせ梁・カバープレートは接合で一体にする)。</p>
              </>
            )}

            {st.kind === 'polygon' && (
              <>
                <textarea value={st.poly} onChange={(e) => up({ poly: e.target.value })} rows={11} className="w-full text-[11px] px-2 py-1.5 font-mono" spellCheck={false} aria-label="多角形の座標" />
                <p className="text-[10px] text-gray-500">1 行に 1 点「x, y」(mm。表計算からタブ区切りで貼ってもよい)。頂点は外周の順(右回り・左回りどちらでも)。空行で次の多角形。最初の行に「穴」と書いた多角形は引く。{rv.info}</p>
              </>
            )}

            {hasRot && (
              <label className="flex items-center gap-1 text-[11px] pt-1 border-t border-gray-200">
                <input type="checkbox" checked={st.rot} onChange={(e) => up({ rot: e.target.checked })} /> 90° 回す(強軸と弱軸を入れ替える。横使い・寝かせ使い)
              </label>
            )}
            {rv.info && st.kind !== 'polygon' && <p className="text-[10px] text-gray-500 font-mono">{rv.info}</p>}
          </div>

          <div className={box}>
            <span className={label}>材料</span>
            <label className="block">
              <span className="block text-[10px] text-gray-500 mb-1">密度(単位重量に使う)</span>
              <select value={st.density} onChange={(e) => up({ density: e.target.value })} className={field} disabled={!!cat}>
                {DENSITIES.map((d) => (
                  <option key={d.id} value={d.id}>{d.label} {d.rho} t/m³</option>
                ))}
              </select>
            </label>
            {cat && <p className="text-[10px] text-gray-500">カタログの H 形鋼はカタログの単位質量を使う。</p>}
            {!cat && <p className="text-[10px] text-gray-400">単位重量 = A × 密度。木材の密度は含水率・樹種で変わる(要確認)。</p>}
            {rv.steel && (
              <>
                <label className="block">
                  <span className="block text-[10px] text-gray-500 mb-1">鋼材の基準強度 F(幅厚比に使う)</span>
                  <select value={st.fId} onChange={(e) => up({ fId: e.target.value })} className={field}>
                    {STEEL_F.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                    <option value="custom">直接入れる</option>
                  </select>
                </label>
                {st.fId === 'custom' && <Num k="F(N/mm²)" v={st.fCustom} set={(x) => up({ fCustom: x })} step="5" />}
                <p className="text-[10px] text-gray-400">F は平成12年建設省告示第2464号。板厚 40mm を超えると F が下がる鋼種がある(告示の表で確かめて「直接入れる」)。</p>
              </>
            )}
          </div>
        </div>

        {/* ───────────── 結果 ───────────── */}
        <div className="space-y-4 min-w-0">
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-3 items-start">
            {geom && p ? <SectionDrawing g={geom} p={p} steel={rv.steel} /> : <div className="h-[200px] border border-gray-200 bg-white flex items-center justify-center text-[11px] text-gray-400">寸法を入れると断面を描きます</div>}
            <div className="space-y-2">
              <DtResult label={head.label} value={head.value} unit={head.unit} sub={head.sub} ng={!p}>
                {v && (
                  <>
                    <ResultRow k="使っている値" v={cat ? 'カタログの値(計算値は表で並べて確認)' : '寸法から計算'} />
                    <ResultRow k="Zy(y 軸まわり・小さい方)" v={`${show(v.Zy, 3, u)} ${unitStr(3, u)}`} />
                    <ResultRow k="Iy" v={`${show(v.Iy, 4, u)} ${unitStr(4, u)}`} />
                    <ResultRow k="最小の断面二次半径 i_min" v={`${show(v.iMin, 1, u)} ${unitStr(1, u)}`} />
                    <ResultRow k="塑性断面係数 Zpx" v={`${show(v.Zpx, 3, u)} ${unitStr(3, u)}`} />
                    {wt && <ResultRow k={`幅厚比の種別(F = ${F})`} v={`柱 ${wt.column}${wt.beam ? ` / 梁 ${wt.beam}` : ''}`} />}
                  </>
                )}
              </DtResult>
              <p className="text-[10px] text-gray-500">{rv.basis}</p>
              <div className="flex flex-wrap gap-2 print:hidden">
                <Toggle value={u} set={(x) => up({ unit: x })} options={[{ id: 'cm', label: 'cm 単位' }, { id: 'mm', label: 'mm 単位' }]} />
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] print:hidden">
                <button type="button" className="underline text-[#2f6f5e] disabled:text-gray-400" onClick={copyResult} disabled={!p}>結果をコピー</button>
                <button type="button" className="underline text-[#2f6f5e] disabled:text-gray-400" onClick={addSlot} disabled={!v || slots.length >= 4}>比較に加える({slots.length}/4)</button>
                <button type="button" className="underline text-[#2f6f5e]" onClick={() => window.print()}>印刷</button>
              </div>
              {msg && <p className="text-[10px] text-[#2f6f5e]" role="status">{msg}</p>}
            </div>
          </div>

          {p && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">—</span>
                <span className="yy-sec__title">断面性能</span>
                <span className="yy-sec__right">{cat ? '太字 = 使う値(カタログ)' : `${u === 'cm' ? 'cm' : 'mm'} 単位`}</span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                      <th className="text-left py-1 font-normal">項目</th>
                      <th className="text-left py-1 font-normal w-[56px]">記号</th>
                      <th className="text-right py-1 font-normal">{cat ? '寸法から計算' : '値'}</th>
                      {cat && <th className="text-right py-1 font-normal">カタログ</th>}
                      {cat && <th className="text-right py-1 font-normal w-[56px]">差</th>}
                      <th className="text-left py-1 pl-2 font-normal w-[52px]">単位</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <React.Fragment key={i}>
                        {r.group && (
                          <tr>
                            <td colSpan={cat ? 6 : 4} className="pt-2 pb-0.5 text-[10px] font-bold text-gray-600 border-b border-gray-300">{r.group}</td>
                          </tr>
                        )}
                        <tr className="border-b border-gray-200">
                          <td className="py-1 pr-2">{r.label}</td>
                          <td className="py-1 font-mono text-gray-500">{r.sym}</td>
                          <td className={`py-1 text-right font-mono whitespace-nowrap ${cat && r.used === 'calc' ? 'font-bold' : ''} ${cat && r.used === 'cat' ? 'text-gray-500' : ''}`}>{show(r.calc, r.dim, u)}</td>
                          {cat && <td className={`py-1 text-right font-mono whitespace-nowrap ${r.used === 'cat' ? 'font-bold text-[#2f6f5e]' : 'text-gray-300'}`}>{r.cat !== undefined ? show(r.cat, r.dim, u) : ''}</td>}
                          {cat && (
                            <td className="py-1 text-right font-mono text-gray-400 whitespace-nowrap">
                              {r.cat !== undefined && r.calc !== undefined && r.cat !== 0 ? `${((r.calc / r.cat - 1) * 100).toFixed(1)}%` : ''}
                            </td>
                          )}
                          <td className="py-1 pl-2 text-gray-500 font-mono">{unitStr(r.dim, u)}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-gray-400 mt-1">
                x 軸 = 図心を通る横の軸(せいの向きに曲げるときの軸)。Ixy = 0 の形は x・y 軸がそのまま主軸。{p.J !== undefined && geom?.note ? ` J・Iw の式: ${geom.note}。` : ''}
                {cat ? ' 差 = 計算 ÷ カタログ − 1。カタログの値はフィレットを含む実寸の値で、計算はフィレットを円弧の折れ線で近似したもの。' : ''}
              </p>
            </section>
          )}

          {rv.hEntry && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">—</span>
                <span className="yy-sec__title">カタログだけにある値</span>
                <span className="yy-sec__right">{rv.hEntry.label}{st.rot ? '(回す前の向き)' : ''}</span>
              </h3>
              {(() => {
                const e = rv.hEntry;
                const n = (t?: string, x?: number, y?: number) => t ?? (x !== undefined ? `${x}${y !== undefined && y !== x ? `(${y})` : ''}` : '—');
                const items: [string, string][] = [
                  ['寸法 H × B × tw × tf、r(mm)', `${e.H} × ${e.B} × ${e.tw} × ${e.tf}、r ${e.r ?? '—'}`],
                  ['単位質量(kg/m)', n(e.unitWeightKgPerM_text, e.unitWeightKgPerM)],
                  ['曲げ応力用の断面二次半径 ib(cm)', n(e.ib_text, e.ib_sn400, e.ib_sn490)],
                  ['曲げ応力用の係数 η', n(e.eta_text, e.eta_sn400, e.eta_sn490)],
                  ['横座屈を見なくてよい最大の補剛間隔 lb(m)', n(e.lb_m_text, e.lb_m_sn400, e.lb_m_sn490)],
                  ['幅厚比の種別 柱 / 梁', `${e.wtClassColumn ?? '—'} / ${e.wtClassBeam ?? '—'}`],
                  ['有効断面性能 Zxe(cm³)', n(e.Zxe_cm3_text, e.Zxe_cm3)],
                  ['有効断面性能 Zye(cm³)', n(e.Zye_cm3_text, e.Zye_cm3)],
                  ['有効断面積 Ae(cm²)', n(e.Ae_cm2_text, e.Ae_cm2)],
                ];
                return (
                  <table className="w-full text-[11px] border-collapse">
                    <tbody>
                      {items.map(([k, val]) => (
                        <tr key={k} className="border-b border-gray-200">
                          <td className="py-1 pr-2">{k}</td>
                          <td className="py-1 text-right font-mono">{val}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
              <p className="text-[10px] text-gray-400 mt-1">括弧の値は SN490 のとき(括弧が無いものは SN400 の値)。メーカーのカタログの写しで、寸法から計算し直していない。</p>
            </section>
          )}

          {rv.steel && p && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">—</span>
                <span className="yy-sec__title">幅厚比と部材種別</span>
                <span className="yy-sec__right">F = {Number.isFinite(F) ? F : '—'} N/mm²{wt ? ` · 上限 × ${wt.factorText}` : ''}</span>
              </h3>
              {wt ? (
                <>
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                        <th className="text-left py-1 font-normal">部位</th>
                        <th className="text-right py-1 font-normal">幅厚比</th>
                        <th className="text-right py-1 font-normal">柱 FA / FB / FC</th>
                        <th className="text-right py-1 font-normal w-[40px]">柱</th>
                        <th className="text-right py-1 font-normal">梁 FA / FB / FC</th>
                        <th className="text-right py-1 font-normal w-[40px]">梁</th>
                      </tr>
                    </thead>
                    <tbody>
                      {wt.elements.map((e) => (
                        <tr key={e.part} className="border-b border-gray-200 align-top">
                          <td className="py-1 pr-2">
                            {e.part}
                            <span className="block text-[10px] text-gray-400 font-mono">{e.formula}</span>
                          </td>
                          <td className="py-1 text-right font-mono">{e.ratio.toFixed(2)}</td>
                          <td className="py-1 text-right font-mono text-gray-500">{e.colLimits.map((x) => x.toFixed(1)).join(' / ')}</td>
                          <td className={`py-1 text-right font-mono ${ratioCls(e.colRank)}`}>{e.colRank}</td>
                          <td className="py-1 text-right font-mono text-gray-500">{e.beamLimits ? e.beamLimits.map((x) => x.toFixed(1)).join(' / ') : '表に無い'}</td>
                          <td className={`py-1 text-right font-mono ${ratioCls(e.beamRank)}`}>{e.beamRank ?? '—'}</td>
                        </tr>
                      ))}
                      <tr className="border-b border-[#3b3b3b]">
                        <td className="py-1 font-bold" colSpan={3}>部材の種別(部位のうち低い方)</td>
                        <td className={`py-1 text-right font-mono ${ratioCls(wt.column)}`}>{wt.column}</td>
                        <td />
                        <td className={`py-1 text-right font-mono ${ratioCls(wt.beam)}`}>{wt.beam ?? '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                  {rv.hEntry && (() => {
                    const cc = catRank(rv.hEntry.wtClassColumn);
                    const cb = catRank(rv.hEntry.wtClassBeam);
                    const pick = (x: { s400: string; s490?: string } | null) => (x ? (F === 235 ? x.s400 : F === 325 ? x.s490 : undefined) : undefined);
                    const kc = pick(cc);
                    const kb = pick(cb);
                    if (!kc && !kb) return <p className="text-[10px] text-gray-400 mt-1">カタログの種別は SN400(F = 235)と SN490(F = 325)の値だけなので、この F では比べない。</p>;
                    const diff = (kc && kc !== wt.column) || (kb && kb !== wt.beam);
                    return (
                      <p className={`text-[10px] mt-1 ${diff ? 'text-[#b4402f]' : 'text-gray-500'}`}>
                        カタログの種別: 柱 {kc ?? '—'} / 梁 {kb ?? '—'}。{diff ? '計算と違う。カタログの写しの誤りの可能性がある(H-175×175・H-200×200・H-200×204 の梁は、括弧なしの欄に F = 325 の値が入っているとみられる)。ここでは寸法からの計算値を出している。' : '計算と一致。'}
                      </p>
                    );
                  })()}
                  <p className="text-[10px] text-gray-400 mt-1">
                    出典: {WT_SOURCE}。H 形はフランジ b/tf(b = B/2)、ウェブ d/tw(d = H − 2tf)。角形鋼管 B/t・円形鋼管 D/t は柱の欄だけ(梁の欄は H 形鋼だけ)。上限は表の値に H 形・角形は √(235/F)、円形は 235/F を掛けたもの。
                    <span className="text-[#b4402f]"> 要確認: 表の数値は当サイトで告示の原文と照合しきれていない。構造設計者が原文で確かめること。</span>
                  </p>
                </>
              ) : !(F > 0) ? (
                <p className="text-[11px] text-[#b4402f]">基準強度 F を入れてください(左の「材料」)。</p>
              ) : (
                <p className="text-[11px] text-gray-500">告示の表(H 形鋼・角形鋼管・円形鋼管)に無い形なので出さない。溝形鋼・山形鋼・T 形・軽量形鋼・平鋼の局部座屈は、それぞれの規準(鋼構造許容応力度設計規準・軽量形鋼の規準)の幅厚比で確かめる。</p>
              )}
            </section>
          )}

          {slots.length > 0 && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">—</span>
                <span className="yy-sec__title">比較</span>
                <span className="yy-sec__right print:hidden">
                  <button type="button" className="underline" onClick={copyCompare}>比較表をコピー</button>
                  <button type="button" className="underline ml-3" onClick={() => setSlots([])}>全部外す</button>
                </span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#3b3b3b] align-bottom">
                      <th className="text-left py-1 font-normal text-[10px] text-gray-500">項目</th>
                      {slots.map((s, i) => (
                        <th key={s.id} className="text-right py-1 font-normal pl-2">
                          <span className="block text-[10px] text-gray-500">{SLOT_NAMES[i]}{i > 0 ? '(A との比)' : '(基準)'}</span>
                          <span className="block font-mono font-bold text-gray-700">{s.name}</span>
                          <span className="block text-[10px] text-gray-400">{s.basis}</span>
                          <span className="block text-[10px] print:hidden">
                            <button type="button" className="underline text-[#2f6f5e]" onClick={() => { setSt(s.st); topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>読み込む</button>
                            <button type="button" className="underline text-gray-500 ml-2" onClick={() => setSlots((xs) => xs.filter((x) => x.id !== s.id))}>外す</button>
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {CMP_ROWS.map((r) => {
                      const base = slots[0].v[r.k];
                      return (
                        <tr key={r.k} className="border-b border-gray-200">
                          <td className="py-1 pr-2">
                            {r.label} <span className="font-mono text-gray-500">{r.sym}</span> <span className="text-[10px] text-gray-400">{unitStr(r.dim, u)}</span>
                          </td>
                          {slots.map((s, i) => {
                            const x = s.v[r.k];
                            const ratio = base ? x / base : NaN;
                            return (
                              <td key={s.id} className="py-1 text-right font-mono whitespace-nowrap pl-2">
                                {show(x, r.dim, u)}
                                {i > 0 && Number.isFinite(ratio) && <span className={`ml-1 text-[10px] ${ratio >= 1 ? 'text-[#2f6f5e]' : 'text-[#b4402f]'}`}>×{ratio.toFixed(2)}</span>}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                    <tr className="border-b border-gray-200">
                      <td className="py-1 pr-2">重さあたりの Zx <span className="font-mono text-gray-500">Zx / w</span></td>
                      {slots.map((s, i) => {
                        const e = s.v.Zx / s.v.kgm;
                        const e0 = slots[0].v.Zx / slots[0].v.kgm;
                        return (
                          <td key={s.id} className="py-1 text-right font-mono whitespace-nowrap pl-2">
                            {fmtSig(conv(e, 3, u))}
                            {i > 0 && <span className={`ml-1 text-[10px] ${e >= e0 ? 'text-[#2f6f5e]' : 'text-[#b4402f]'}`}>×{(e / e0).toFixed(2)}</span>}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-gray-400 mt-1">比 = その断面 ÷ A。最大 4 つ。入力ごと保存しているので「読み込む」で元の入力に戻せる。</p>
            </section>
          )}

          <section className="print:hidden">
            <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
              <span className="yy-sec__no">—</span>
              <span className="yy-sec__title">必要な断面から探す</span>
              <span className="yy-sec__right">規格品を軽い順に</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-[560px]">
              <Num k="必要な Zx(cm³)" v={st.rq.Zx} set={(x) => upIn('rq', { Zx: x })} step="1" />
              <Num k="必要な Ix(cm⁴)" v={st.rq.Ix} set={(x) => upIn('rq', { Ix: x })} step="10" />
              <Num k="必要な Zy(cm³)" v={st.rq.Zy} set={(x) => upIn('rq', { Zy: x })} step="1" />
              <Num k="必要な Iy(cm⁴)" v={st.rq.Iy} set={(x) => upIn('rq', { Iy: x })} step="10" />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
              {SEARCH_FAMS.map((f) => (
                <label key={f} className="flex items-center gap-1 text-[11px]">
                  <input type="checkbox" checked={st.fams.includes(f)} onChange={(e) => up({ fams: e.target.checked ? [...st.fams, f] : st.fams.filter((x) => x !== f) })} />
                  {SEARCH_FAMILY_LABEL[f]}
                </label>
              ))}
            </div>
            {!hasRq ? (
              <p className="text-[10px] text-gray-500 mt-2">必要な値を 1 つ以上入れると、選んだ形の中から足りるものを軽い順に出します。行を押すと上の計算に読み込みます。</p>
            ) : search && (
              <div className="mt-2 space-y-3">
                <SearchTable title="全体(選んだ形の中で軽い順)" hits={search.overall} u={u} onPick={loadHit} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
                  {search.perFamily.map((g) => (
                    <SearchTable key={g.family} title={SEARCH_FAMILY_LABEL[g.family]} hits={g.hits} u={u} onPick={loadHit} />
                  ))}
                </div>
                <p className="text-[10px] text-gray-400">
                  比 = 必要な値 ÷ その断面の値 の最大(1 以下で足りる)。H 形鋼はカタログの値、ほかは寸法から計算した値。重さは鋼材 7.85 t/m³、木材 {WOOD_RHO} t/m³(すぎ)。
                  向きは規格表の向き(角形鋼管の長方形はせい &gt; 幅、平鋼は幅を縦)。必要な Z・I は材料の許容応力度・ヤング係数で変わるので、木材と鋼材を同じ必要値で比べない。山形鋼は x・y 軸の値(主軸ではない)。
                </p>
              </div>
            )}
          </section>

          <div className="text-[10px] text-gray-500 space-y-1 border-t border-[#3b3b3b] pt-2">
            <p>
              <b>考え方</b> どの形も「足す図形」と「引く図形」(多角形・円)の組み合わせとして持ち、頂点の座標から面積・図心・断面二次モーメント・相乗モーメントを式で出す(多角形はグリーンの定理、円は閉じた式。数表は引かない)。H 形鋼のフィレット・角形鋼管の角の丸みは 1/4 円を 24 分割した折れ線で近似する(誤差 0.01% 程度)。断面係数は図心から上下・左右の縁までの距離で割るので、上下で形が違う断面は縁ごとに値が違い、小さい方が効く。主軸は tan 2θ = −2Ixy / (Ix − Iy)。塑性断面係数は面積を二等分する軸を二分法で求め、両側の 1 次モーメントを足す。カタログの H 形鋼は計算値とカタログの値を並べ、使うのはカタログの値。
            </p>
            <p>
              <b>出典</b> H 形鋼: 寸法 JIS G 3192、断面性能・ib・η・lb・幅厚比の種別・有効断面性能はメーカーのカタログの値。角形鋼管 JIS G 3466、鋼管 JIS G 3444、山形鋼・溝形鋼 JIS G 3192、リップ溝形鋼 JIS G 3350、平鋼 JIS G 3194(いずれも寸法だけを使い、性能は計算)。幅厚比: {WT_SOURCE}。基準強度 F: 平成12年建設省告示第2464号。密度は一般的な値(要確認)。
            </p>
            <p>
              <b>見ていないもの・誤差</b> 角形鋼管は角の丸みを外 2t・内 t とみなす(厚い管は 1〜3% 大きめ)。溝形鋼はフランジのこう配と先端の丸み r2 を見ないので 2〜4% ずれる。山形鋼は r1・r2 を含めて 1.5% 以内、リップ溝形鋼は内側の半径 1.5t を含めて 2% 以内。J・Iw は薄肉断面の近似式(組み合わせ・多角形では出さない)。局部座屈はここでは幅厚比の区分だけ(有効幅・軽量形鋼の局部座屈は見ない)。横座屈・座屈長さ・ボルト孔などの欠損・木材の欠き込み・RC の鉄筋とひび割れは見ない。組み合わせ断面は全体が一体に働く前提。この結果は検討の目安で、設計図書の数値の確認は設計者が行うこと。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SearchTable({ title, hits, u, onPick }: { title: string; hits: SearchHit[]; u: Unit; onPick: (h: SearchHit) => void }) {
  return (
    <div>
      <div className="text-[11px] font-bold text-gray-700 border-b border-[#3b3b3b] pb-0.5">{title}</div>
      {hits.length === 0 ? (
        <p className="text-[10px] text-gray-400 py-1">足りるものが無い</p>
      ) : (
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="text-[10px] text-gray-500 border-b border-gray-300">
              <th className="text-left py-0.5 font-normal">断面</th>
              <th className="text-right py-0.5 font-normal">kg/m</th>
              <th className="text-right py-0.5 font-normal">Zx {unitStr(3, u)}</th>
              <th className="text-right py-0.5 font-normal">Ix {unitStr(4, u)}</th>
              <th className="text-right py-0.5 font-normal">比</th>
            </tr>
          </thead>
          <tbody>
            {hits.map((h) => (
              <tr key={h.family + h.name} className="border-b border-gray-200 hover:bg-white cursor-pointer" onClick={() => onPick(h)} title="押すと上の計算に読み込む">
                <td className="py-1 font-mono">
                  <button type="button" className="text-left underline decoration-gray-300 hover:text-[#2f6f5e]" onClick={(e) => { e.stopPropagation(); onPick(h); }}>{h.name}</button>
                </td>
                <td className="py-1 text-right font-mono">{h.kgm.toFixed(1)}</td>
                <td className="py-1 text-right font-mono">{fmtSig(conv(h.Zx, 3, u))}</td>
                <td className="py-1 text-right font-mono">{fmtSig(conv(h.Ix, 4, u))}</td>
                <td className="py-1 text-right font-mono text-gray-500">{h.ratio.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
