/**
 * 規格の断面の寸法表(H 形鋼以外)と、形の指定 → 図形への変換。2026-12-06
 *
 * 断面性能はここに書かず、寸法から src/lib/sectionGeom.ts で計算する(表の写し間違いを持ち込まないため)。
 * JIS の表の値との差(scripts/test-section-geom.ts で確認):
 *   角形鋼管: 角の丸みを外 2t・内 t とみなす。□-50×2.3・□-100×3.2 で 0.5% 以内(厚い管は JIS の丸みが大きく、1〜3% 大きめに出る)
 *   山形鋼  : r1・r2 を含めて 1.5% 以内
 *   溝形鋼  : フランジの内側のこう配と先端の丸み r2 を見ないので 2〜4% ずれる
 *   軽量形鋼: 角の内側の半径 1.5t を含めて 2% 以内
 * H 形鋼は src/lib/hBeamCatalog.ts(メーカーのカタログの値)。
 */
import { angleGeom, boxGeom, channelGeom, circleGeom, compositeGeom, hGeom, lipChannelGeom, pipeGeom, polygonGeom, rectGeom, teeGeom, type Geometry, type Pt, type RectPart } from './sectionGeom.ts';

export type ShapeSpec =
  | { kind: 'rect'; b: number; h: number }
  | { kind: 'circle'; d: number }
  | { kind: 'pipe'; D: number; t: number }
  | { kind: 'box'; B: number; H: number; t: number; ro?: number; ri?: number }
  | { kind: 'h'; H: number; B: number; tw: number; tf: number; r?: number }
  | { kind: 'channel'; H: number; B: number; tw: number; tf: number; r?: number }
  | { kind: 'angle'; A: number; B: number; t: number; r1?: number; r2?: number }
  | { kind: 'tee'; B: number; H: number; tw: number; tf: number; r?: number }
  | { kind: 'lip'; H: number; A: number; C: number; t: number }
  | { kind: 'composite'; rects: RectPart[]; circles?: { x: number; y: number; d: number; sign: 1 | -1 }[] }
  | { kind: 'polygon'; polys: { pts: Pt[]; sign: 1 | -1 }[] };

export function shapeGeom(s: ShapeSpec): Geometry | null {
  switch (s.kind) {
    case 'rect':
      return s.b > 0 && s.h > 0 ? rectGeom(s.b, s.h) : null;
    case 'circle':
      return s.d > 0 ? circleGeom(s.d) : null;
    case 'pipe':
      return pipeGeom(s.D, s.t);
    case 'box':
      return boxGeom(s.B, s.H, s.t, s.ro ?? 2 * s.t, s.ri ?? s.t);
    case 'h':
      return hGeom(s.H, s.B, s.tw, s.tf, s.r ?? 0);
    case 'channel':
      return channelGeom(s.H, s.B, s.tw, s.tf, s.r ?? 0);
    case 'angle':
      return angleGeom(s.A, s.B, s.t, s.r1 ?? 0, s.r2 ?? 0);
    case 'tee':
      return teeGeom(s.B, s.H, s.tw, s.tf, s.r ?? 0);
    case 'lip':
      return lipChannelGeom(s.H, s.A, s.C, s.t);
    case 'composite':
      return compositeGeom(s.rects, s.circles ?? []);
    case 'polygon':
      return polygonGeom(s.polys);
  }
}

const n = (x: number) => (Number.isInteger(x) ? String(x) : String(x));

/** 図面に書く呼び方 */
export function shapeName(s: ShapeSpec): string {
  switch (s.kind) {
    case 'rect':
      return `${n(s.b)}×${n(s.h)}`;
    case 'circle':
      return `φ${n(s.d)}`;
    case 'pipe':
      return `○-${n(s.D)}×${n(s.t)}`;
    case 'box':
      return `□-${n(s.H)}×${n(s.B)}×${n(s.t)}`;
    case 'h':
      return `H-${n(s.H)}×${n(s.B)}×${n(s.tw)}×${n(s.tf)}`;
    case 'channel':
      return `[-${n(s.H)}×${n(s.B)}×${n(s.tw)}×${n(s.tf)}`;
    case 'angle':
      return `L-${n(s.A)}×${n(s.B)}×${n(s.t)}`;
    case 'tee':
      return `T-${n(s.H)}×${n(s.B)}×${n(s.tw)}×${n(s.tf)}`;
    case 'lip':
      return `C-${n(s.H)}×${n(s.A)}×${n(s.C)}×${n(s.t)}`;
    case 'composite':
      return '組み合わせ断面';
    case 'polygon':
      return '多角形断面';
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 規格の寸法表
// ─────────────────────────────────────────────────────────────────────────────

export type CatalogItem = { family: CatalogFamily; spec: ShapeSpec };
export type CatalogFamily = 'stkr-sq' | 'stkr-rect' | 'stk' | 'angle' | 'channel' | 'lip' | 'flat';

export const FAMILY_LABEL: Record<CatalogFamily, string> = {
  'stkr-sq': '角形鋼管(正方形)JIS G 3466',
  'stkr-rect': '角形鋼管(長方形)JIS G 3466',
  stk: '鋼管 JIS G 3444',
  angle: '等辺山形鋼 JIS G 3192',
  channel: '溝形鋼 JIS G 3192',
  lip: 'リップ溝形鋼(軽量形鋼)JIS G 3350',
  flat: '平鋼 JIS G 3194',
};

const sq: [number, number[]][] = [
  [50, [1.6, 2.3, 3.2]], [60, [1.6, 2.3, 3.2]], [75, [2.3, 3.2, 4.5]], [100, [2.3, 3.2, 4.0, 4.5, 6.0]], [125, [3.2, 4.5, 6.0]],
  [150, [3.2, 4.5, 6.0, 9.0]], [175, [4.5, 6.0]], [200, [4.5, 6.0, 8.0, 9.0, 12.0]], [250, [6.0, 9.0, 12.0]], [300, [9.0, 12.0]],
];
const rectTubes: [number, number, number[]][] = [
  [50, 20, [1.6, 2.3]], [75, 45, [2.3, 3.2]], [100, 50, [2.3, 3.2, 4.5]], [125, 75, [3.2, 4.5]], [150, 100, [3.2, 4.5, 6.0]],
  [200, 100, [4.5, 6.0, 9.0]], [200, 150, [4.5, 6.0]], [250, 150, [6.0, 9.0]], [300, 200, [6.0, 9.0, 12.0]],
];
const pipes: [number, number[]][] = [
  [21.7, [2.0]], [27.2, [2.0, 2.3]], [34.0, [2.3]], [42.7, [2.3]], [48.6, [2.3, 3.2]], [60.5, [2.3, 3.2, 4.0]], [76.3, [2.8, 3.2, 4.0]],
  [89.1, [2.8, 3.2]], [101.6, [3.2, 4.0, 5.0]], [114.3, [3.5, 4.5, 6.0]], [139.8, [4.0, 4.5, 6.0]], [165.2, [4.5, 5.0, 6.0, 7.1]],
  [190.7, [5.3, 6.0, 7.0]], [216.3, [4.5, 5.8, 6.0, 7.0, 8.0]], [267.4, [6.0, 6.6, 8.0, 9.3]], [318.5, [6.0, 6.9, 8.0, 10.3]],
  [355.6, [6.4, 7.9, 9.5, 12.0]], [406.4, [7.9, 9.5, 12.7]],
];
// A × t、r1、r2
const angles: [number, number, number, number][] = [
  [40, 3, 4.5, 2], [40, 5, 4.5, 3], [45, 4, 6.5, 3], [50, 4, 6.5, 3], [50, 6, 6.5, 4.5], [60, 5, 6.5, 3], [65, 6, 8.5, 4], [65, 8, 8.5, 6],
  [70, 6, 8.5, 4], [75, 6, 8.5, 4], [75, 9, 8.5, 6], [75, 12, 8.5, 6], [80, 6, 8.5, 4], [90, 7, 10, 5], [90, 10, 10, 7], [100, 7, 10, 5],
  [100, 10, 10, 7], [100, 13, 10, 7], [120, 8, 12, 5], [130, 9, 12, 6], [130, 12, 12, 8.5], [150, 12, 14, 7], [150, 15, 14, 10],
  [175, 12, 15, 11], [200, 15, 17, 12],
];
// H × B × tw × tf、r1
const channels: [number, number, number, number, number][] = [
  [75, 40, 5, 7, 8], [100, 50, 5, 7.5, 8], [125, 65, 6, 8, 8], [150, 75, 6.5, 10, 10], [150, 75, 9, 12.5, 15], [180, 75, 7, 10.5, 11],
  [200, 70, 7, 10, 11], [200, 80, 7.5, 11, 12], [200, 90, 8, 13.5, 14], [250, 90, 9, 13, 14], [250, 90, 11, 14.5, 17], [300, 90, 9, 13, 14],
  [300, 90, 10, 15.5, 19], [300, 90, 12, 16, 19], [380, 100, 10.5, 16, 18], [380, 100, 13, 16.5, 18], [380, 100, 13, 20, 24],
];
// H × A × C、厚さ
const lips: [number, number, number, number[]][] = [
  [60, 30, 10, [1.6, 2.3]], [75, 45, 15, [1.6, 2.3]], [100, 50, 20, [1.6, 2.0, 2.3, 3.2]], [120, 60, 20, [2.3, 3.2]], [125, 50, 20, [2.3, 3.2, 4.0, 4.5]],
  [150, 50, 20, [2.3, 3.2, 4.5]], [150, 65, 20, [2.3, 3.2, 4.0, 4.5]], [150, 75, 20, [3.2, 4.0, 4.5]], [200, 75, 25, [3.2, 4.0, 4.5]], [250, 75, 25, [4.5]],
];
// 厚さ × 幅
const flats: [number, number][] = [
  [6, 50], [9, 50], [12, 50], [6, 65], [9, 65], [12, 65], [16, 65], [9, 75], [12, 75], [16, 75], [19, 75], [9, 100], [12, 100], [16, 100], [19, 100], [22, 100],
  [12, 125], [16, 125], [19, 125], [12, 150], [16, 150], [19, 150], [22, 150], [25, 150], [16, 200], [19, 200], [22, 200], [25, 200],
];

export const STEEL_CATALOG: CatalogItem[] = [
  ...sq.flatMap(([B, ts]) => ts.map((t) => ({ family: 'stkr-sq' as const, spec: { kind: 'box' as const, B, H: B, t } }))),
  ...rectTubes.flatMap(([H, B, ts]) => ts.map((t) => ({ family: 'stkr-rect' as const, spec: { kind: 'box' as const, B, H, t } }))),
  ...pipes.flatMap(([D, ts]) => ts.map((t) => ({ family: 'stk' as const, spec: { kind: 'pipe' as const, D, t } }))),
  ...angles.map(([A, t, r1, r2]) => ({ family: 'angle' as const, spec: { kind: 'angle' as const, A, B: A, t, r1, r2 } })),
  ...channels.map(([H, B, tw, tf, r]) => ({ family: 'channel' as const, spec: { kind: 'channel' as const, H, B, tw, tf, r } })),
  ...lips.flatMap(([H, A, C, ts]) => ts.map((t) => ({ family: 'lip' as const, spec: { kind: 'lip' as const, H, A, C, t } }))),
  ...flats.map(([t, w]) => ({ family: 'flat' as const, spec: { kind: 'rect' as const, b: t, h: w } })),
];

/** 木材の流通寸法(幅 × せい、mm)。梁の候補に使う */
export const WOOD_WIDTHS = [105, 120, 150];
export const WOOD_DEPTHS = [105, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420, 450];

/** 材料の密度(t/m³ = g/cm³)。単位重量 kg/m = A(mm²) × 密度 / 1000 */
export const DENSITIES: { id: string; label: string; rho: number }[] = [
  { id: 'steel', label: '鋼材', rho: 7.85 },
  { id: 'sus', label: 'ステンレス SUS304', rho: 7.93 },
  { id: 'al', label: 'アルミニウム合金', rho: 2.7 },
  { id: 'rc', label: '鉄筋コンクリート', rho: 2.4 },
  { id: 'sugi', label: '木材 すぎ(気乾)', rho: 0.38 },
  { id: 'hinoki', label: '木材 ひのき(気乾)', rho: 0.44 },
  { id: 'beimatsu', label: '木材 べいまつ(気乾)', rho: 0.53 },
  { id: 'glulam', label: '集成材(気乾)', rho: 0.5 },
];
