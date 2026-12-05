/**
 * 梁の検討の「材料・許容応力度・検定・逆算」(設計ツール › 構造設計 › 梁の検討)。2026-12-06
 * 解析は src/lib/beamSolver.ts(剛性マトリクス法)。ここは荷重の組み合わせと、木材・集成材・鋼材の検定。
 *
 * 出典(画面の「出典」にも同じものを出す):
 *   荷重の組み合わせ   建築基準法施行令 第82条 第二号の表(一般: 長期 G+P / 短期(積雪時) G+P+S、
 *                       多雪区域: 長期(積雪時) G+P+0.7S を加える)
 *   木材の許容応力度   令89条 第1項: 長期 1.1F/3、短期 2F/3。積雪時の構造計算では 長期 ×1.3、短期 ×0.8(同項ただし書。
 *                       木造の設計で「中長期 1.43F/3・中短期 1.6F/3」と呼ぶもの)
 *   製材 無等級材の F  平成12年建設省告示第1452号 第五号(Fb・Fs)
 *   木材の E           日本建築学会「木質構造設計規準・同解説」(2006)p.339 普通構造材の基準弾性係数
 *                       (林野庁「森林土木木製構造物設計等指針」表-4 に再掲。2026-12-06 照合):
 *                       ひのき・ひば 9.0 / からまつ・くろまつ・あかまつ・つが 8.0 / すぎ・もみ・えぞまつ・とどまつ 7.0 /
 *                       かし 10.0 / くり・ぶな・けやき・なら 8.0 kN/mm²。べいまつ 10.0 は以前に確認済み。
 *                       べいひ・べいつが・べにまつ・べいすぎ・スプルースは表に無く、同じ欄の値を仮に入れてあり「要確認」
 *   製材の Fb・Fs       告示1452号 第五号の表の原文(国土交通省 告示データ 00006531.pdf)と照合済み
 *   めり込み Fcv        平成13年国土交通省告示第1024号 第三 第一号。長期 1.5Fcv/3、短期 2Fcv/3。
 *                       針葉樹の 9.0・6.0 は令和8年国住指第4367号に載る同告示の枠組壁工法用製材の表(D Fir-L 9.0・S-P-F 6.0)と一致。
 *                       製材の表の原文は国土交通省のサイトで見つからず照合できていない(要確認)
 *   集成材             対称異等級構成 E○-F○: Fb = F/10 N/mm²(積層方向)、E = ○/10 kN/mm²。
 *                       Fb には積層方向の辺長(梁せい)に応じた係数を掛ける(告示1024号 第三 第二号 表一の Fb 欄の注。
 *                       2018 年の新旧対照表で確認)。係数は 北海道立林産試験場「木造建築のためのスパン表」表8 の値。
 *                       Fs は樹種で変わる: べいまつ・からまつ 3.6、えぞまつ・とどまつ・すぎ 3.0(同 表9「告示1024号より抜粋」)
 *   鋼材               令90条・平成12年建設省告示第2464号: F(SS400 等 235、SN490 等 325、BCR295 295。板厚 40mm 以下)
 *                       長期 ft = F/1.5、fs = F/(1.5√3)、短期はその 1.5 倍
 *   鋼材の横座屈       日本建築学会「鋼構造許容応力度設計規準」(2019)・「鋼構造設計規準」(2005)の fb の式
 *   たわみ             平成12年建設省告示第1459号: 長期のたわみ × 変形増大係数(木造 2・鉄骨造 1)≦ L/250
 */
import {
  collectNodes,
  combine,
  extremesIn,
  solveBeam,
  valueAt,
  type BeamLoad,
  type Extremes,
  type Solution,
  type Support,
  type SupportKind,
} from './beamSolver.ts';
import { computeSection, hGeom } from './sectionGeom.ts';
import { FAMILY_LABEL, STEEL_CATALOG, WOOD_DEPTHS, WOOD_WIDTHS, shapeGeom, shapeName, type CatalogFamily, type ShapeSpec } from './steelShapes.ts';
import { H_BEAM_CATALOG, type HBeamCatalogEntry, type HSeries } from './hBeamCatalog.ts';

export const G_ACC = 9.80665;

// ─────────────────────────────────────────────────────────────────────────────
// 形(スパン・支点)
// ─────────────────────────────────────────────────────────────────────────────

export type BeamGeometry = {
  /** 支点と支点の間の長さ(mm)。支点の数 = spans.length + 1 */
  spans: number[];
  supports: SupportKind[];
  /** 左・右の跳ね出し(支点の外の自由端までの長さ、mm) */
  overhangL: number;
  overhangR: number;
  /** 中間ヒンジ(左端からの位置 mm) */
  hinges: number[];
};

export type PresetId = 'simple' | 'cantilever' | 'fixedFixed' | 'propped' | 'cont2' | 'cont3' | 'overhang';
export const PRESETS: { id: PresetId; label: string; make: (L: number) => BeamGeometry }[] = [
  { id: 'simple', label: '単純梁', make: (L) => ({ spans: [L], supports: ['pin', 'roller'], overhangL: 0, overhangR: 0, hinges: [] }) },
  { id: 'cantilever', label: '片持ち梁', make: (L) => ({ spans: [], supports: ['fixed'], overhangL: 0, overhangR: L, hinges: [] }) },
  { id: 'fixedFixed', label: '両端固定', make: (L) => ({ spans: [L], supports: ['fixed', 'fixed'], overhangL: 0, overhangR: 0, hinges: [] }) },
  { id: 'propped', label: '一端固定・他端ピン', make: (L) => ({ spans: [L], supports: ['fixed', 'roller'], overhangL: 0, overhangR: 0, hinges: [] }) },
  { id: 'cont2', label: '2 スパン連続', make: (L) => ({ spans: [L, L], supports: ['pin', 'roller', 'roller'], overhangL: 0, overhangR: 0, hinges: [] }) },
  { id: 'cont3', label: '3 スパン連続', make: (L) => ({ spans: [L, L, L], supports: ['pin', 'roller', 'roller', 'roller'], overhangL: 0, overhangR: 0, hinges: [] }) },
  {
    id: 'overhang',
    label: '跳ね出し付き単純梁',
    make: (L) => ({ spans: [L], supports: ['pin', 'roller'], overhangL: 0, overhangR: Math.round(L / 4), hinges: [] }),
  },
];

/** たわみ・横補剛を見る区間。支点(自由を除く)の間 = スパン、端から最初の支点まで = 跳ね出し */
export type Segment = { xa: number; xb: number; len: number; kind: 'span' | 'overhang'; label: string };

export type Layout = { L: number; supports: Support[]; segments: Segment[]; hinges: number[] };

export function layout(geo: BeamGeometry): Layout | { error: string } {
  if (geo.supports.length !== geo.spans.length + 1) return { error: '支点の数はスパンの数 + 1 にしてください' };
  if (geo.spans.some((s) => !(s > 0))) return { error: 'スパンの長さは正の値にしてください' };
  if (!(geo.overhangL >= 0 && geo.overhangR >= 0)) return { error: '跳ね出しの長さは 0 以上にしてください' };
  const supports: Support[] = [];
  let x = geo.overhangL;
  geo.supports.forEach((kind, i) => {
    supports.push({ x, kind });
    if (i < geo.spans.length) x += geo.spans[i];
  });
  const L = x + geo.overhangR;
  if (!(L > 0)) return { error: '梁の長さが 0 です' };
  const pts = supports.filter((s) => s.kind !== 'free').map((s) => s.x);
  const segments: Segment[] = [];
  if (pts.length) {
    if (pts[0] > 1e-6) segments.push({ xa: 0, xb: pts[0], len: pts[0], kind: 'overhang', label: '左の跳ね出し' });
    for (let i = 0; i + 1 < pts.length; i++) segments.push({ xa: pts[i], xb: pts[i + 1], len: pts[i + 1] - pts[i], kind: 'span', label: `第 ${i + 1} スパン` });
    if (L - pts[pts.length - 1] > 1e-6) segments.push({ xa: pts[pts.length - 1], xb: L, len: L - pts[pts.length - 1], kind: 'overhang', label: '右の跳ね出し' });
  }
  return { L, supports, segments, hinges: geo.hinges.filter((h) => h > 0 && h < L) };
}

export function scaleGeometry(geo: BeamGeometry, s: number): BeamGeometry {
  return { spans: geo.spans.map((x) => x * s), supports: [...geo.supports], overhangL: geo.overhangL * s, overhangR: geo.overhangR * s, hinges: geo.hinges.map((x) => x * s) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 荷重
// ─────────────────────────────────────────────────────────────────────────────

/** G 固定荷重 / P 積載荷重 / S 積雪荷重 */
export type LoadCase = 'G' | 'P' | 'S';
export const CASE_LABEL: Record<LoadCase, string> = { G: '固定荷重 G', P: '積載荷重 P', S: '積雪荷重 S' };
export type CaseLoad = { case: LoadCase; load: BeamLoad };

export function scaleLoads(loads: CaseLoad[], s: number): CaseLoad[] {
  return loads.map((c) => {
    const l = c.load;
    if (l.kind === 'dist') return { case: c.case, load: { ...l, a: l.a * s, b: l.b * s } };
    return { case: c.case, load: { ...l, x: l.x * s } };
  });
}

/**
 * 令85条 積載荷重(N/m²)。床の構造計算用 / 大ばり・柱・基礎の構造計算用 / 地震力用。
 * 廊下・玄関・階段は (3)〜(5) の室に連絡するものは (5) の「その他」の値。屋上広場・バルコニーは (1) の値(学校・百貨店は (4))
 */
export const LIVE_LOADS: { id: string; label: string; floor: number; beam: number; seismic: number }[] = [
  { id: 'house', label: '(1) 住宅の居室・住宅以外の寝室・病室', floor: 1800, beam: 1300, seismic: 600 },
  { id: 'office', label: '(2) 事務室', floor: 2900, beam: 1800, seismic: 800 },
  { id: 'school', label: '(3) 教室', floor: 2300, beam: 2100, seismic: 1100 },
  { id: 'shop', label: '(4) 百貨店・店舗の売場', floor: 2900, beam: 2400, seismic: 1300 },
  { id: 'theaterFixed', label: '(5) 劇場・集会場等の客席(固定席)', floor: 2900, beam: 2600, seismic: 1600 },
  { id: 'theaterOther', label: '(5) 劇場・集会場等の客席(その他)', floor: 3500, beam: 3200, seismic: 2100 },
  { id: 'garage', label: '(6) 自動車車庫・自動車通路', floor: 5400, beam: 3900, seismic: 2000 },
];

/** 令86条: 積雪荷重 = 単位荷重(一般 20 N/m²/cm 以上、多雪区域は特定行政庁の規則)× 垂直積雪量 × 屋根形状係数 √cos(1.5β) */
export function snowLoad(depthCm: number, unit: number, roofDeg: number): number {
  const b = Math.min(Math.max(roofDeg, 0), 60);
  const mu = b >= 60 ? 0 : Math.sqrt(Math.cos((1.5 * b * Math.PI) / 180));
  return (depthCm * unit * mu) / 1000; // kN/m²
}

/** 荷重の組み合わせ(令82条) */
export type ComboId = 'long' | 'longSnow' | 'short';
export type Combo = { id: ComboId; label: string; term: 'long' | 'short'; snow: boolean; f: Record<LoadCase, number>; formula: string };

export function makeCombos(heavySnow: boolean, hasSnow: boolean): Combo[] {
  const out: Combo[] = [{ id: 'long', label: heavySnow && hasSnow ? '長期(常時)' : '長期', term: 'long', snow: false, f: { G: 1, P: 1, S: 0 }, formula: 'G + P' }];
  if (heavySnow && hasSnow) out.push({ id: 'longSnow', label: '長期(積雪時)', term: 'long', snow: true, f: { G: 1, P: 1, S: 0.7 }, formula: 'G + P + 0.7S' });
  if (hasSnow) out.push({ id: 'short', label: '短期(積雪時)', term: 'short', snow: true, f: { G: 1, P: 1, S: 1 }, formula: 'G + P + S' });
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// 材料
// ─────────────────────────────────────────────────────────────────────────────

/** 製材 無等級材(告示1452号 第五号の欄)。E は木質構造設計規準の欄の値で、eConfirmed = false は要確認 */
export type WoodSpecies = { id: string; label: string; group: string; Fb: number; Fs: number; Fcv: number; fcvConfirmed: boolean; E: number; eConfirmed: boolean; rho: number };

const G1 = 'あかまつ・くろまつ・べいまつ';
const G2 = 'からまつ・ひば・ひのき・べいひ・べいひば';
const G3 = 'つが・べいつが';
const G4 = 'もみ・えぞまつ・とどまつ・べにまつ・すぎ・べいすぎ・スプルース';
const G5 = 'かし';
const G6 = 'くり・なら・ぶな・けやき';
const sp = (id: string, label: string, group: string, Fb: number, Fs: number, Fcv: number, fcvC: boolean, E: number, eC: boolean, rho: number): WoodSpecies => ({
  id, label, group, Fb, Fs, Fcv, fcvConfirmed: fcvC, E, eConfirmed: eC, rho,
});
// 密度(気乾、t/m³)は自重のための目安。すぎ 0.38・ひのき 0.44・べいまつ 0.53 は steelShapes の DENSITIES、ほかは同じ欄の値を仮に使う
export const WOOD_SPECIES: WoodSpecies[] = [
  sp('beimatsu', 'べいまつ', G1, 28.2, 2.4, 9.0, true, 10000, true, 0.53),
  sp('akamatsu', 'あかまつ', G1, 28.2, 2.4, 9.0, true, 8000, true, 0.53),
  sp('kuromatsu', 'くろまつ', G1, 28.2, 2.4, 9.0, true, 8000, true, 0.53),
  sp('hinoki', 'ひのき', G2, 26.7, 2.1, 7.8, true, 9000, true, 0.44),
  sp('karamatsu', 'からまつ', G2, 26.7, 2.1, 7.8, true, 8000, true, 0.5),
  sp('hiba', 'ひば', G2, 26.7, 2.1, 7.8, true, 9000, true, 0.44),
  sp('beihi', 'べいひ', G2, 26.7, 2.1, 7.8, true, 9000, false, 0.44),
  sp('beihiba', 'べいひば', G2, 26.7, 2.1, 7.8, true, 9000, false, 0.44),
  sp('tsuga', 'つが', G3, 25.2, 2.1, 6.0, true, 8000, true, 0.5),
  sp('beitsuga', 'べいつが', G3, 25.2, 2.1, 6.0, true, 8000, false, 0.47),
  sp('sugi', 'すぎ', G4, 22.2, 1.8, 6.0, true, 7000, true, 0.38),
  sp('momi', 'もみ', G4, 22.2, 1.8, 6.0, true, 7000, true, 0.42),
  sp('ezomatsu', 'えぞまつ', G4, 22.2, 1.8, 6.0, true, 7000, true, 0.42),
  sp('todomatsu', 'とどまつ', G4, 22.2, 1.8, 6.0, true, 7000, true, 0.42),
  sp('benimatsu', 'べにまつ', G4, 22.2, 1.8, 6.0, true, 7000, false, 0.42),
  sp('beisugi', 'べいすぎ', G4, 22.2, 1.8, 6.0, true, 7000, false, 0.38),
  sp('spruce', 'スプルース', G4, 22.2, 1.8, 6.0, true, 7000, false, 0.42),
  sp('kashi', 'かし', G5, 38.4, 4.2, 12.0, false, 10000, true, 0.9),
  sp('kuri', 'くり', G6, 29.4, 3.0, 10.8, false, 8000, true, 0.6),
  sp('nara', 'なら', G6, 29.4, 3.0, 10.8, false, 8000, true, 0.68),
  sp('buna', 'ぶな', G6, 29.4, 3.0, 10.8, false, 8000, true, 0.65),
  sp('keyaki', 'けやき', G6, 29.4, 3.0, 10.8, false, 8000, true, 0.69),
];

/** 集成材 対称異等級構成。Fb = F/10、E = 等級の数字/10 kN/mm² */
export const GLULAM_GRADES: { id: string; E: number; Fb: number }[] = [
  { id: 'E65-F225', E: 6500, Fb: 22.5 },
  { id: 'E75-F240', E: 7500, Fb: 24.0 },
  { id: 'E85-F255', E: 8500, Fb: 25.5 },
  { id: 'E95-F270', E: 9500, Fb: 27.0 },
  { id: 'E105-F300', E: 10500, Fb: 30.0 },
  { id: 'E120-F330', E: 12000, Fb: 33.0 },
];

/** 集成材のせん断の基準強度 Fs(北海道立林産試験場「木造建築のためのスパン表」表9「告示1024号より抜粋」) */
export const GLULAM_FS: { id: string; label: string; Fs: number }[] = [
  { id: 'beimatsu', label: 'べいまつ・からまつ', Fs: 3.6 },
  { id: 'sugi', label: 'えぞまつ・とどまつ・すぎ', Fs: 3.0 },
];

/** 集成材の積層方向の辺長(cm)に応じた Fb の係数。上限の辺長と係数 */
const GLULAM_DEPTH_FACTOR: [number, number][] = [
  [10, 1.13], [15, 1.08], [20, 1.05], [25, 1.02], [30, 1.0], [45, 0.96], [60, 0.93], [75, 0.91],
  [90, 0.89], [105, 0.87], [120, 0.86], [135, 0.85], [150, 0.84], [165, 0.83], [180, 0.82],
];
/** 集成材の Fb に掛ける係数(h = 梁せい mm)。180cm を超えると 0.80 */
export function glulamDepthFactor(h: number): number {
  const cm = h / 10;
  for (const [lim, k] of GLULAM_DEPTH_FACTOR) if (cm <= lim + 1e-9) return k;
  return 0.8;
}

/** 鋼材の F(板厚 40mm 以下)。平成12年建設省告示第2464号 */
export const STEEL_GRADES: { id: string; F: number }[] = [
  { id: 'SS400', F: 235 },
  { id: 'SN400', F: 235 },
  { id: 'STKR400', F: 235 },
  { id: 'STK400', F: 235 },
  { id: 'SSC400', F: 235 },
  { id: 'SN490', F: 325 },
  { id: 'STKR490', F: 325 },
  { id: 'BCR295', F: 295 },
];
export const STEEL_E = 205000;
export const STEEL_G = 79000;

export type Material =
  | { kind: 'wood'; name: string; Fb: number; Fs: number; Fcv: number; E: number; glulam: boolean }
  | { kind: 'steel'; name: string; F: number; E: number; G: number };

// ─────────────────────────────────────────────────────────────────────────────
// 断面
// ─────────────────────────────────────────────────────────────────────────────

export type LtbKind = 'open' | 'closed' | 'unchecked' | 'wood';
export type Section = {
  name: string;
  family: string;
  /** mm²・mm⁴・mm³ */
  A: number;
  Ix: number;
  Zx: number;
  /** せん断の有効断面積: τ = Q / Aw */
  Aw: number;
  awNote: string;
  Iy?: number;
  J?: number;
  Iw?: number;
  depth?: number;
  width?: number;
  kgm: number;
  ltb: LtbKind;
};

export function woodSection(b: number, h: number, rho: number): Section {
  const A = b * h;
  return { name: `${b}×${h}`, family: 'wood', A, Ix: (b * h ** 3) / 12, Zx: (b * h * h) / 6, Aw: A / 1.5, awNote: 'τ = 1.5Q / (b·h)', depth: h, width: b, kgm: (A * rho) / 1000, ltb: 'wood' };
}

/** 溝形の曲げねじり定数(薄肉断面の式): Iw = tf b³ h² / 12 × (3b tf + 2h tw) / (6b tf + h tw)、b = B − tw/2、h = H − tf */
export function channelIw(H: number, B: number, tw: number, tf: number): number {
  const b = B - tw / 2;
  const h = H - tf;
  return ((tf * b ** 3 * h * h) / 12) * ((3 * b * tf + 2 * h * tw) / (6 * b * tf + h * tw));
}

export function hSection(e: HBeamCatalogEntry): Section | null {
  if (!e.A_cm2 || !e.Ix_cm4 || !e.Zx_cm3 || !e.Iy_cm4) return null;
  const g = hGeom(e.H, e.B, e.tw, e.tf, e.r ?? 0);
  return {
    name: e.label,
    family: e.series,
    A: e.A_cm2 * 100,
    Ix: e.Ix_cm4 * 1e4,
    Zx: e.Zx_cm3 * 1e3,
    Iy: e.Iy_cm4 * 1e4,
    J: g?.J,
    Iw: g?.Iw,
    Aw: (e.H - 2 * e.tf) * e.tw,
    awNote: 'Aw = (H − 2tf)·tw',
    depth: e.H,
    width: e.B,
    kgm: e.unitWeightKgPerM ?? (e.A_cm2 * 100 * 7.85) / 1000,
    ltb: 'open',
  };
}

export function specSection(spec: ShapeSpec, family: string, rho = 7.85): Section | null {
  const g = shapeGeom(spec);
  if (!g) return null;
  const p = computeSection(g);
  if (!p) return null;
  let Aw = p.A / 1.5;
  let awNote = 'τ = 1.5Q / A';
  let ltb: LtbKind = 'unchecked';
  let Iw = p.Iw;
  let width: number | undefined;
  switch (spec.kind) {
    case 'h':
      Aw = (spec.H - 2 * spec.tf) * spec.tw;
      awNote = 'Aw = (H − 2tf)·tw';
      ltb = 'open';
      width = spec.B;
      break;
    case 'channel':
      Aw = (spec.H - 2 * spec.tf) * spec.tw;
      awNote = 'Aw = (H − 2tf)·tw';
      ltb = 'open';
      Iw = channelIw(spec.H, spec.B, spec.tw, spec.tf);
      width = spec.B;
      break;
    case 'box':
      Aw = 2 * (spec.H - 2 * spec.t) * spec.t;
      awNote = 'Aw = 2(H − 2t)·t';
      ltb = 'closed';
      width = spec.B;
      break;
    case 'pipe':
      Aw = p.A / 2;
      awNote = 'τ = 2Q / A(円形鋼管)';
      ltb = 'closed';
      width = spec.D;
      break;
    case 'circle':
      Aw = 0.75 * p.A;
      awNote = 'τ = 4Q / (3A)';
      ltb = 'closed';
      width = spec.d;
      break;
    case 'angle':
      Aw = spec.A * spec.t;
      awNote = 'Aw = A·t(縦の辺)';
      break;
    case 'lip':
      Aw = (spec.H - 2 * spec.t) * spec.t;
      awNote = 'Aw = (H − 2t)·t';
      break;
    case 'tee':
      Aw = (spec.H - spec.tf) * spec.tw;
      awNote = 'Aw = (H − tf)·tw';
      break;
    case 'rect':
      width = spec.b;
      break;
  }
  return {
    name: shapeName(spec),
    family,
    A: p.A,
    Ix: p.Ix,
    Zx: p.Zx,
    Iy: p.Iy,
    J: p.J,
    Iw,
    Aw,
    awNote,
    depth: p.ymax - p.ymin,
    width,
    kgm: (p.A * rho) / 1000,
    ltb,
  };
}

/** 断面性能を直接入れる(mm 単位)。Iy・J・Iw がそろえば開断面として横座屈を見る */
export function directSection(v: { A: number; Ix: number; Zx: number; Aw: number; Iy?: number; J?: number; Iw?: number; kgm: number; depth?: number; width?: number }): Section | null {
  if (!(v.A > 0 && v.Ix > 0 && v.Zx > 0 && v.Aw > 0)) return null;
  const open = (v.Iy ?? 0) > 0 && (v.J ?? 0) > 0 && (v.Iw ?? -1) >= 0;
  return { name: '断面性能を直接入力', family: 'direct', ...v, awNote: 'τ = Q / Aw(入力)', ltb: open ? 'open' : 'unchecked' };
}

// ─────────────────────────────────────────────────────────────────────────────
// 許容応力度
// ─────────────────────────────────────────────────────────────────────────────

export type Allow = { fb: number; fs: number; fcv: number; fbText: string; fsText: string; fcvText: string };

const r2 = (x: number) => (Math.round(x * 100) / 100).toFixed(2);

export function allowables(mat: Material, combo: Combo, snowAdj: boolean, depth?: number): Allow {
  if (mat.kind === 'wood') {
    // 集成材は梁せいで Fb を補正する
    const kh = mat.glulam && depth && depth > 0 ? glulamDepthFactor(depth) : 1;
    const Fb = mat.Fb * kh;
    const fbIn = kh === 1 ? `${mat.Fb}` : `${mat.Fb}×${kh}(せい ${Math.round(depth!)} の係数)`;
    const long = combo.term === 'long';
    const k = long ? 1.1 / 3 : 2 / 3;
    const kt = long ? '1.1' : '2';
    const sf = combo.snow && snowAdj ? (long ? 1.3 : 0.8) : 1;
    const st = sf === 1 ? '' : ` × ${sf}`;
    const kv = long ? 1.5 / 3 : 2 / 3;
    const kvt = long ? '1.5' : '2';
    // めり込みは積雪時の割増しをしない(安全側)。短期の積雪時は 0.8 を掛ける(安全側)
    const sv = combo.snow && snowAdj && !long ? 0.8 : 1;
    const svt = sv === 1 ? '' : ' × 0.8';
    return {
      fb: k * Fb * sf,
      fs: k * mat.Fs * sf,
      fcv: kv * mat.Fcv * sv,
      fbText: `fb = ${kt}Fb/3${st} = ${kt}×${fbIn}/3${st} = ${r2(k * Fb * sf)}`,
      fsText: `fs = ${kt}Fs/3${st} = ${kt}×${mat.Fs}/3${st} = ${r2(k * mat.Fs * sf)}`,
      fcvText: `fcv = ${kvt}Fcv/3${svt} = ${kvt}×${mat.Fcv}/3${svt} = ${r2(kv * mat.Fcv * sv)}`,
    };
  }
  const s = combo.term === 'short' ? 1.5 : 1;
  const st = s === 1 ? '' : ' × 1.5';
  return {
    fb: (mat.F / 1.5) * s,
    fs: (mat.F / (1.5 * Math.sqrt(3))) * s,
    fcv: 0,
    fbText: `ft = F/1.5${st} = ${mat.F}/1.5${st} = ${r2((mat.F / 1.5) * s)}`,
    fsText: `fs = F/(1.5√3)${st} = ${r2((mat.F / (1.5 * Math.sqrt(3))) * s)}`,
    fcvText: '',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 鋼材の横座屈(AIJ 鋼構造許容応力度設計規準 2019 / 鋼構造設計規準 2005)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 区間の両端の曲げモーメント(符号付き: 下端引張が正)と区間内の |M| の最大から、C と pλb を決める。
 *   M2/M1: |M1| ≧ |M2|。複曲率(両端で M の符号が逆)を正、単曲率を負
 *   C = 1.75 + 1.05(M2/M1) + 0.3(M2/M1)² ≦ 2.3、pλb = 0.6 + 0.3(M2/M1)
 *   区間の中で最大になるとき(端より中が大きい)、または先端が自由な片持ちの区間: C = 1、pλb = 0.3
 */
export function ltbCoefficients(Ma: number, Mb: number, MmaxAbs: number, freeEnd: boolean): { C: number; pLb: number; ratio: number | null; note: string } {
  if (freeEnd) return { C: 1, pLb: 0.3, ratio: null, note: '片持ち(先端が自由)なので C = 1・pλb = 0.3' };
  const m1 = Math.abs(Ma) >= Math.abs(Mb) ? Ma : Mb;
  const m2 = Math.abs(Ma) >= Math.abs(Mb) ? Mb : Ma;
  if (Math.abs(m1) < 1e-9 || MmaxAbs > Math.abs(m1) * (1 + 1e-3) + 1e-6) {
    return { C: 1, pLb: 0.3, ratio: null, note: '区間の中で最大になるので C = 1・pλb = 0.3' };
  }
  const ratio = -m2 / m1;
  const C = Math.min(1.75 + 1.05 * ratio + 0.3 * ratio * ratio, 2.3);
  return { C, pLb: 0.6 + 0.3 * ratio, ratio, note: `M2/M1 = ${ratio.toFixed(2)}(${ratio >= 0 ? '複曲率' : '単曲率'})` };
}

export type LtbResult = { Me: number; My: number; lambdaB: number; eLb: number; pLb: number; nu: number; fb: number; branch: 1 | 2 | 3 };

/** 長期の許容曲げ応力度 fb(N/mm²)。短期はこの 1.5 倍 */
export function ltbAllowable(p: { F: number; E: number; G: number; Iy: number; Iw: number; J: number; Zx: number; lb: number; C: number; pLb: number }): LtbResult {
  const { F, E, G, Iy, Iw, J, Zx, lb, C, pLb } = p;
  const Me = C * Math.sqrt((Math.PI ** 4 * E * Iy * E * Iw) / lb ** 4 + (Math.PI ** 2 * E * Iy * G * J) / lb ** 2);
  const My = F * Zx;
  const lambdaB = Math.sqrt(My / Me);
  const eLb = 1 / Math.sqrt(0.6);
  const nu = 1.5 + (2 / 3) * (lambdaB / eLb) ** 2;
  let fb: number;
  let branch: 1 | 2 | 3;
  if (lambdaB <= pLb) {
    fb = F / nu;
    branch = 1;
  } else if (lambdaB <= eLb) {
    fb = ((1 - (0.4 * (lambdaB - pLb)) / (eLb - pLb)) * F) / nu;
    branch = 2;
  } else {
    fb = F / (2.17 * lambdaB * lambdaB);
    branch = 3;
  }
  return { Me, My, lambdaB, eLb, pLb, nu, fb, branch };
}

// ─────────────────────────────────────────────────────────────────────────────
// 準備(形と荷重 → 荷重ケースごとの解。EI = 1 で解いて、断面ごとに割り戻す)
// ─────────────────────────────────────────────────────────────────────────────

export type Prepared = {
  lay: Layout;
  nodes: number[];
  base: Record<LoadCase, Solution>;
  /** 自重 1 N/mm(全長)の解 */
  sw: Solution;
  has: Record<LoadCase, boolean>;
  degree: number;
};

export function prepare(geo: BeamGeometry, loads: CaseLoad[]): { ok: true; pre: Prepared } | { ok: false; reason: string } {
  const lay = layout(geo);
  if ('error' in lay) return { ok: false, reason: lay.error };
  const model = { L: lay.L, supports: lay.supports, hinges: lay.hinges, EI: 1 };
  const swLoad: BeamLoad = { kind: 'dist', a: 0, b: lay.L, w1: 1, w2: 1 };
  const nodes = collectNodes(model, [...loads.map((c) => c.load), swLoad]);
  const solveCase = (ls: BeamLoad[]) => solveBeam(model, ls, nodes);
  const sw = solveCase([swLoad]);
  if (!sw.ok) return { ok: false, reason: sw.reason };
  const base = {} as Record<LoadCase, Solution>;
  const has = { G: false, P: false, S: false };
  for (const c of ['G', 'P', 'S'] as LoadCase[]) {
    const ls = loads.filter((l) => l.case === c).map((l) => l.load);
    has[c] = ls.some((l) => (l.kind === 'dist' ? l.w1 !== 0 || l.w2 !== 0 : l.kind === 'point' ? l.P !== 0 : l.M !== 0));
    const r = solveCase(ls);
    if (!r.ok) return { ok: false, reason: r.reason };
    base[c] = r.sol;
  }
  return { ok: true, pre: { lay, nodes, base, sw: sw.sol, has, degree: sw.sol.degree } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 検定
// ─────────────────────────────────────────────────────────────────────────────

export type DesignOptions = {
  /** 多雪区域(長期に 0.7S を加える) */
  heavySnow: boolean;
  /** 木材: 積雪時の許容応力度(長期 ×1.3・短期 ×0.8)を使う */
  snowAdj: boolean;
  selfWeight: boolean;
  /** 変形増大係数(告示1459号: 木造 2、鉄骨造 1) */
  creep: number;
  /** 片持ち(跳ね出し)のたわみを比べるときの L = 倍率 × 跳ね出しの長さ(慣用で 2) */
  cantFactor: number;
  /** 使用上の目安 L/300 も見る */
  target300: boolean;
  /** 目安(L/300・上限 mm)にも変形増大係数を掛ける */
  targetCreep: boolean;
  /** たわみの上限(mm)。null なら見ない */
  capMm: number | null;
  /** 横補剛の間隔(mm)。null ならスパン(支点の間)ごと */
  lb: number | null;
  /** 床スラブで上フランジを拘束(横座屈を見ない) */
  slab: boolean;
  /** 支点ごとの支持長さ(めり込み用、mm)。geometry の supports と同じ順。null は見ない */
  bearing: (number | null)[];
  /** 荷重ケースの倍率(耐えられる荷重の逆算用。自重は掛けない) */
  factors?: Partial<Record<LoadCase, number>>;
};

export type CheckKind = 'bend' | 'ltb' | 'shear' | 'defl' | 'target' | 'cap' | 'bearing';
export const CHECK_LABEL: Record<CheckKind, string> = {
  bend: '曲げ',
  ltb: '横座屈を考えた曲げ',
  shear: 'せん断',
  defl: 'たわみ(告示1459号)',
  target: 'たわみ(使用上の目安 L/300)',
  cap: 'たわみ(上限)',
  bearing: 'めり込み',
};

export type CheckRow = {
  key: string;
  kind: CheckKind;
  label: string;
  combo: string;
  value: number;
  limit: number;
  unit: string;
  ratio: number;
  /** 代入した式 */
  formula: string;
  /** 許容値の式 */
  limitText: string;
  where: string;
};

export type LtbDetail = {
  combo: string;
  xa: number;
  xb: number;
  lb: number;
  Ma: number;
  Mb: number;
  Mmax: number;
  C: number;
  note: string;
  res: LtbResult;
  fb: number;
  sigma: number;
  ratio: number;
};

export type ComboResult = { combo: Combo; sol: Solution; ex: Extremes };

export type BeamCheck = {
  EI: number;
  wSelf: number;
  combos: ComboResult[];
  rows: CheckRow[];
  worst: CheckRow | null;
  reactions: { x: number; kind: SupportKind; byCase: Record<LoadCase, { R: number; M: number }>; byCombo: { id: ComboId; label: string; R: number; M: number }[] }[];
  ltb: LtbDetail[];
  dl: { D: number; L: number; ratio: number; limit: number; limitText: string } | null;
  warnings: string[];
};

const fx = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');

export function evaluate(pre: Prepared, mat: Material, sec: Section, opt: DesignOptions): BeamCheck {
  const E = mat.E;
  const EI = E * sec.Ix;
  const wSelf = opt.selfWeight ? (sec.kgm * G_ACC) / 1000 : 0; // N/mm
  const fac = { G: opt.factors?.G ?? 1, P: opt.factors?.P ?? 1, S: opt.factors?.S ?? 1 };
  const combos = makeCombos(opt.heavySnow, pre.has.S);
  const warnings: string[] = [];
  const rows: CheckRow[] = [];
  const ltbOut: LtbDetail[] = [];
  const lay = pre.lay;

  const results: ComboResult[] = combos.map((c) => {
    const parts = (['G', 'P', 'S'] as LoadCase[]).filter((k) => c.f[k] !== 0).map((k) => ({ sol: pre.base[k], f: c.f[k] * fac[k] }));
    parts.push({ sol: pre.sw, f: c.f.G * wSelf });
    const sol = combine(parts, EI);
    return { combo: c, sol, ex: extremesIn(sol) };
  });

  const isWood = mat.kind === 'wood';
  for (const r of results) {
    const c = r.combo;
    const al = allowables(mat, c, opt.snowAdj, sec.depth);
    const M = Math.abs(r.ex.Mabs.value);
    const sigma = M / sec.Zx;
    rows.push({
      key: `bend-${c.id}`,
      kind: 'bend',
      label: isWood ? '曲げ' : '曲げ(引張側)',
      combo: c.label,
      value: sigma,
      limit: al.fb,
      unit: 'N/mm²',
      ratio: sigma / al.fb,
      formula: `σb = M/Z = ${fx(M / 1e6)} kN·m / ${fx(sec.Zx / 1e3, 1)} cm³`,
      limitText: al.fbText,
      where: `x = ${fx(r.ex.Mabs.x, 0)} mm`,
    });
    const Q = Math.abs(r.ex.Qabs.value);
    const tau = Q / sec.Aw;
    rows.push({
      key: `shear-${c.id}`,
      kind: 'shear',
      label: 'せん断',
      combo: c.label,
      value: tau,
      limit: al.fs,
      unit: 'N/mm²',
      ratio: tau / al.fs,
      formula: `${sec.awNote}: Q = ${fx(Q / 1e3)} kN、Aw = ${fx(sec.Aw, 0)} mm²`,
      limitText: al.fsText,
      where: `x = ${fx(r.ex.Qabs.x, 0)} mm`,
    });

    // 鋼材の横座屈
    if (mat.kind === 'steel') {
      if (opt.slab) {
        // 見ない(画面で注記)
      } else if (sec.ltb === 'open' && sec.Iy && sec.J && sec.Iw !== undefined) {
        const braces = bracePoints(lay, opt.lb);
        let worst: LtbDetail | null = null;
        for (let i = 0; i + 1 < braces.length; i++) {
          const xa = braces[i];
          const xb = braces[i + 1];
          const lb = xb - xa;
          if (lb <= 1e-6) continue;
          const Ma = valueAt(r.sol, xa, 'R').M;
          const Mb = valueAt(r.sol, xb, 'L').M;
          const Mmax = Math.abs(extremesIn(r.sol, xa, xb).Mabs.value);
          const restrained = lay.supports.filter((s) => s.kind !== 'free').map((s) => s.x);
          const freeEnd = (xa < 1e-6 && !restrained.some((x) => x < 1e-6)) || (xb > lay.L - 1e-6 && !restrained.some((x) => x > lay.L - 1e-6));
          const co = ltbCoefficients(Ma, Mb, Mmax, freeEnd);
          const res = ltbAllowable({ F: mat.F, E: mat.E, G: mat.G, Iy: sec.Iy, Iw: sec.Iw, J: sec.J, Zx: sec.Zx, lb, C: co.C, pLb: co.pLb });
          const fb = res.fb * (c.term === 'short' ? 1.5 : 1);
          const sg = Mmax / sec.Zx;
          const d: LtbDetail = { combo: c.label, xa, xb, lb, Ma, Mb, Mmax, C: co.C, note: co.note, res, fb, sigma: sg, ratio: sg / fb };
          if (!worst || d.ratio > worst.ratio) worst = d;
        }
        if (worst) {
          ltbOut.push(worst);
          const w = worst;
          rows.push({
            key: `ltb-${c.id}`,
            kind: 'ltb',
            label: '横座屈を考えた曲げ(圧縮側)',
            combo: c.label,
            value: w.sigma,
            limit: w.fb,
            unit: 'N/mm²',
            ratio: w.ratio,
            formula: `lb = ${fx(w.lb, 0)} mm、C = ${fx(w.C)}、λb = √(My/Me) = ${fx(w.res.lambdaB, 3)}(pλb ${fx(w.res.pLb, 3)}・eλb ${fx(w.res.eLb, 3)})`,
            limitText: `fb = ${['F/ν', '(1 − 0.4(λb − pλb)/(eλb − pλb))F/ν', 'F/(2.17λb²)'][w.res.branch - 1]}${c.term === 'short' ? ' × 1.5' : ''} = ${fx(w.fb)}`,
            where: `${fx(w.xa, 0)}〜${fx(w.xb, 0)} mm`,
          });
        }
      } else if (sec.ltb === 'unchecked') {
        if (c.id === 'long') warnings.push('この断面(山形・リップ溝形・平鋼・直接入力で Iy・J・Iw が無いもの)は横座屈を見ていません。曲げは引張側の ft で比べています(要確認)');
      }
    }

    // めり込み(木材)
    if (isWood && sec.width) {
      let worst: CheckRow | null = null;
      lay.supports.forEach((s, i) => {
        if (s.kind === 'free') return;
        const lbear = opt.bearing[i];
        if (!lbear || !(lbear > 0)) return;
        const R = Math.max(r.sol.reactions[i].R, 0);
        const area = sec.width! * lbear;
        const sg = R / area;
        const row: CheckRow = {
          key: `bearing-${c.id}`,
          kind: 'bearing',
          label: 'めり込み(支点)',
          combo: c.label,
          value: sg,
          limit: al.fcv,
          unit: 'N/mm²',
          ratio: sg / al.fcv,
          formula: `σcv = R/(b·支持長さ) = ${fx(R / 1e3)} kN / (${fx(sec.width!, 0)} × ${fx(lbear, 0)})`,
          limitText: al.fcvText,
          where: `支点 ${i + 1}(x = ${fx(s.x, 0)})`,
        };
        if (!worst || row.ratio > worst.ratio) worst = row;
      });
      if (worst) rows.push(worst);
    }
  }

  // たわみ(長期の組み合わせ)
  for (const r of results.filter((x) => x.combo.term === 'long')) {
    let wDefl: CheckRow | null = null;
    let wT: CheckRow | null = null;
    let wC: CheckRow | null = null;
    for (const sg of lay.segments) {
      const ex = extremesIn(r.sol, sg.xa, sg.xb);
      const d = Math.abs(ex.vAbs.value);
      const Lref = sg.kind === 'overhang' ? opt.cantFactor * sg.len : sg.len;
      const Ltxt = sg.kind === 'overhang' ? `${opt.cantFactor}×${fx(sg.len, 0)}` : fx(sg.len, 0);
      const v1 = d * opt.creep;
      const row: CheckRow = {
        key: `defl-${r.combo.id}`,
        kind: 'defl',
        label: 'たわみ × 変形増大係数',
        combo: r.combo.label,
        value: v1,
        limit: Lref / 250,
        unit: 'mm',
        ratio: v1 / (Lref / 250),
        formula: `δ ${fx(d)} mm × ${opt.creep} = ${fx(v1)} mm`,
        limitText: `L/250 = ${Ltxt}/250 = ${fx(Lref / 250)}`,
        where: `${sg.label}(x = ${fx(ex.vAbs.x, 0)})`,
      };
      if (!wDefl || row.ratio > wDefl.ratio) wDefl = row;
      const vt = d * (opt.targetCreep ? opt.creep : 1);
      const vtTxt = opt.targetCreep ? `δ ${fx(d)} × ${opt.creep} = ${fx(vt)} mm` : `δ = ${fx(vt)} mm(係数なし)`;
      if (opt.target300) {
        const t: CheckRow = { ...row, key: `target-${r.combo.id}`, kind: 'target', label: 'たわみ 使用上の目安', value: vt, limit: Lref / 300, ratio: vt / (Lref / 300), formula: vtTxt, limitText: `L/300 = ${Ltxt}/300 = ${fx(Lref / 300)}` };
        if (!wT || t.ratio > wT.ratio) wT = t;
      }
      if (opt.capMm && opt.capMm > 0) {
        const t: CheckRow = { ...row, key: `cap-${r.combo.id}`, kind: 'cap', label: 'たわみ 上限', value: vt, limit: opt.capMm, ratio: vt / opt.capMm, formula: vtTxt, limitText: `上限 ${opt.capMm} mm` };
        if (!wC || t.ratio > wC.ratio) wC = t;
      }
    }
    for (const x of [wDefl, wT, wC]) if (x) rows.push(x);
  }

  // 並べ替え(種類 → 組み合わせ)
  const order: CheckKind[] = ['bend', 'ltb', 'shear', 'defl', 'target', 'cap', 'bearing'];
  rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const worst = rows.reduce<CheckRow | null>((w, r) => (!w || r.ratio > w.ratio ? r : w), null);

  // 反力(ケースごと。G は自重を含む)
  const reactions = lay.supports.map((s, i) => {
    const byCase = {} as Record<LoadCase, { R: number; M: number }>;
    for (const k of ['G', 'P', 'S'] as LoadCase[]) {
      const b = pre.base[k].reactions[i];
      const swr = k === 'G' ? pre.sw.reactions[i] : { R: 0, M: 0 };
      byCase[k] = { R: b.R * fac[k] + swr.R * wSelf, M: b.M * fac[k] + swr.M * wSelf };
    }
    return {
      x: s.x,
      kind: s.kind,
      byCase,
      byCombo: results.map((r) => ({ id: r.combo.id, label: r.combo.label, R: r.sol.reactions[i].R, M: r.sol.reactions[i].M })),
    };
  });

  // 告示1459号 第一: 梁せい / 有効長さ(木造の床の梁 1/12 以下・鉄骨造の梁 1/15 以下のとき、たわみの確認が要る)
  let dl: BeamCheck['dl'] = null;
  if (sec.depth && lay.segments.length) {
    const Lm = Math.max(...lay.segments.map((s) => (s.kind === 'overhang' ? opt.cantFactor * s.len : s.len)));
    const limit = isWood ? 1 / 12 : 1 / 15;
    dl = { D: sec.depth, L: Lm, ratio: sec.depth / Lm, limit, limitText: isWood ? '1/12(木造の床の梁)' : '1/15(鉄骨造の床の梁)' };
  }

  if (results.some((r) => Math.abs(r.sol.residual.Q) > 1e-6 * (1 + Math.abs(r.ex.Qabs.value)))) warnings.push('つり合いの確認で誤差が出ています(要確認)');
  if (results.some((r) => r.sol.reactions.some((x) => x.R < -1e-6 && x.kind !== 'free'))) warnings.push('上向きに浮き上がる支点があります(反力が負)。浮き上がりを止める金物・定着が要ります');

  return { EI, wSelf, combos: results, rows, worst, reactions, ltb: ltbOut, dl, warnings };
}

/** 横補剛の位置: 支点(自由を除く)と、各区間を lb 以下に等分する点 */
export function bracePoints(lay: Layout, lb: number | null): number[] {
  const pts = new Set<number>();
  for (const sg of lay.segments) {
    const n = lb && lb > 0 ? Math.max(1, Math.ceil(sg.len / lb - 1e-9)) : 1;
    for (let k = 0; k <= n; k++) pts.add(sg.xa + (sg.len * k) / n);
  }
  return [...pts].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] > 1e-6);
}

/** 形と荷重から 1 回で判定(画面の「判定する」) */
export function checkBeam(geo: BeamGeometry, loads: CaseLoad[], mat: Material, sec: Section, opt: DesignOptions): { ok: true; pre: Prepared; r: BeamCheck } | { ok: false; reason: string } {
  const p = prepare(geo, loads);
  if (!p.ok) return p;
  return { ok: true, pre: p.pre, r: evaluate(p.pre, mat, sec, opt) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 逆算
// ─────────────────────────────────────────────────────────────────────────────

export type Candidate = { sec: Section; ratio: number; by: string };

/** 木材: 流通寸法(幅 × せい)のうち足りるもの。断面積の小さい順(同じならせいの大きい順) */
export function searchWood(pre: Prepared, mat: Material, opt: DesignOptions, rho: number, widths = WOOD_WIDTHS, depths = WOOD_DEPTHS): Candidate[] {
  const out: Candidate[] = [];
  for (const b of widths) {
    for (const h of depths) {
      if (h < b) continue;
      const sec = woodSection(b, h, rho);
      const r = evaluate(pre, mat, sec, opt);
      out.push({ sec, ratio: r.worst?.ratio ?? 0, by: r.worst ? `${r.worst.label}(${r.worst.combo})` : '' });
    }
  }
  return out.sort((a, b) => a.sec.A - b.sec.A || (b.sec.depth ?? 0) - (a.sec.depth ?? 0));
}

export type SteelFamily = HSeries | CatalogFamily;
export const STEEL_FAMILY_LABEL: Record<SteelFamily, string> = {
  HN: 'H 形鋼 細幅(HN)',
  HM: 'H 形鋼 中幅(HM)',
  HW: 'H 形鋼 広幅(HW)',
  ...FAMILY_LABEL,
};

export function steelSections(families: SteelFamily[]): Section[] {
  const out: Section[] = [];
  for (const e of H_BEAM_CATALOG) {
    if (!families.includes(e.series)) continue;
    const s = hSection(e);
    if (s) out.push(s);
  }
  for (const it of STEEL_CATALOG) {
    if (!families.includes(it.family)) continue;
    const s = specSection(it.spec, it.family);
    if (s) out.push(s);
  }
  return out;
}

/** 鋼材: 選んだ系列の中で足りるもの。単位重量の軽い順 */
export function searchSteel(pre: Prepared, mat: Material, opt: DesignOptions, families: SteelFamily[]): Candidate[] {
  return steelSections(families)
    .map((sec) => {
      const r = evaluate(pre, mat, sec, opt);
      return { sec, ratio: r.worst?.ratio ?? 0, by: r.worst ? `${r.worst.label}(${r.worst.combo})` : '' };
    })
    .sort((a, b) => a.sec.kgm - b.sec.kgm);
}

export type Limit = { ok: true; value: number; by: string } | { ok: false; reason: string };

function bisect(f: (s: number) => number | null, start: number, lo0: number, hi0: number): { s: number } | { reason: string } {
  const r0 = f(start);
  if (r0 === null) return { reason: '解けない形になりました' };
  let lo: number;
  let hi: number;
  if (r0 <= 1) {
    lo = start;
    hi = start;
    let r = r0;
    while (r <= 1) {
      lo = hi;
      hi = hi * 1.5;
      if (hi > hi0) return { reason: `上限(${hi0} 倍)まで広げても収まります` };
      const x = f(hi);
      if (x === null) return { reason: '解けない形になりました' };
      r = x;
    }
  } else {
    lo = start;
    hi = start;
    let r = r0;
    while (r > 1) {
      hi = lo;
      lo = lo / 1.5;
      if (lo < lo0) return { reason: 'どこまで小さくしても収まりません' };
      const x = f(lo);
      if (x === null) return { reason: '解けない形になりました' };
      r = x;
    }
  }
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    const x = f(mid);
    if (x === null || x > 1) hi = mid;
    else lo = mid;
  }
  return { s: lo };
}

/** 最大スパン: 形全体(スパン・跳ね出し・荷重の位置)を同じ倍率で伸び縮みさせ、検定比 1 になる倍率を二分法で探す */
export function maxSpanFactor(geo: BeamGeometry, loads: CaseLoad[], mat: Material, sec: Section, opt: DesignOptions): Limit {
  let by = '';
  const f = (s: number) => {
    const p = prepare(scaleGeometry(geo, s), scaleLoads(loads, s));
    if (!p.ok) return null;
    const r = evaluate(p.pre, mat, sec, opt);
    by = r.worst ? `${r.worst.label}(${r.worst.combo})` : '';
    return r.worst?.ratio ?? 0;
  };
  const res = bisect(f, 1, 1e-3, 30);
  if ('reason' in res) return { ok: false, reason: res.reason };
  f(res.s);
  return { ok: true, value: res.s, by };
}

export type LoadTarget = 'P' | 'PS' | 'all';
export const LOAD_TARGET_LABEL: Record<LoadTarget, string> = { P: '積載荷重 P だけ', PS: '積載 P と積雪 S', all: '入力した荷重すべて(自重は除く)' };

/** 耐えられる荷重: 選んだ荷重ケースに掛ける倍率 α を、検定比 1 になるまで二分法で探す */
export function maxLoadFactor(pre: Prepared, mat: Material, sec: Section, opt: DesignOptions, target: LoadTarget): Limit {
  let by = '';
  const f = (a: number) => {
    const factors = { G: target === 'all' ? a : 1, P: a, S: target === 'P' ? 1 : a };
    const r = evaluate(pre, mat, sec, { ...opt, factors });
    by = r.worst ? `${r.worst.label}(${r.worst.combo})` : '';
    return r.worst?.ratio ?? 0;
  };
  const r0 = f(0);
  if (r0 > 1) return { ok: false, reason: target === 'all' ? '自重だけで超えています' : '倍率 0(残りの荷重と自重だけ)でも超えています' };
  const res = bisect(f, 1, 1e-4, 1000);
  if ('reason' in res) return { ok: false, reason: res.reason };
  f(res.s);
  return { ok: true, value: res.s, by };
}
