/**
 * 断面性能計算(設計ツール › 構造設計)の付属の計算。2026-12-06
 *
 *   1. 幅厚比と部材種別(FA〜FD)       … 昭和55年建設省告示第1792号 第4(Ds を出すときの柱・はりの種別)。FA の値は第1791号 第2 第四号(ルート2)と同じ
 *   2. 断面を 90° 回す(強軸と弱軸を入れ替える)
 *   3. 多角形の座標の貼り付けを読む
 *   4. 必要な断面性能から規格品を探す(逆引き)
 *
 * 画面は src/components/content/Userpage/design-tools/SectionCalc.tsx。テストは scripts/test-section-calc.ts。
 */
import { computeSection, type Geometry, type Part, type Pt } from './sectionGeom.ts';
import { STEEL_CATALOG, WOOD_DEPTHS, WOOD_WIDTHS, shapeGeom, shapeName, type CatalogFamily, type ShapeSpec } from './steelShapes.ts';
import { H_BEAM_CATALOG, type HSeries } from './hBeamCatalog.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 1. 幅厚比
// ─────────────────────────────────────────────────────────────────────────────

export type Rank = 'FA' | 'FB' | 'FC' | 'FD';

/**
 * 柱・はりの種別の幅厚比の上限(F = 235 のときの値。FA・FB・FC の上限。超えたら FD)。
 * H 形鋼・角形鋼管は √(235/F) 倍、円形鋼管は (235/F) 倍して使う。
 * 2026-12-06 照合: FA の列(9.5・43・33・50・9・60 と √(235/F)・235/F)は、昭和55年建設省告示第1791号 第2 第四号の表の原文
 *   (国土交通省 告示データ noticedata/pdf/201703/00006622.pdf)と一致。
 *   FB・FC の列は第1792号 第4 の表で、告示の原文は国土交通省のサイトで見つからず照合できていない(鉄鋼メーカーの資料に載る値)。
 */
export const WT_TABLE = {
  hColumnFlange: [9.5, 12, 15.5],
  hColumnWeb: [43, 45, 48],
  hBeamFlange: [9, 11, 15.5],
  hBeamWeb: [60, 65, 71],
  boxColumn: [33, 37, 48],
  pipeColumn: [50, 70, 100],
} as const satisfies Record<string, readonly [number, number, number]>;

export const WT_SOURCE = '昭和55年建設省告示第1792号 第4(柱及びはりの種別)。FA の値は第1791号 第2 第四号の表(ルート2の幅厚比)の原文で照合済み';

/** 鋼材の基準強度 F(N/mm²)。平成12年建設省告示第2464号。板厚 40mm を超えると下がる鋼種がある */
export const STEEL_F: { id: string; label: string; F: number }[] = [
  { id: '235', label: 'SS400・SN400・STKR400・STK400(F = 235)', F: 235 },
  { id: '325', label: 'SN490・STKR490・STK490(F = 325)', F: 325 },
  { id: '295', label: 'BCR295(F = 295)', F: 295 },
];

const RANKS: Rank[] = ['FA', 'FB', 'FC', 'FD'];

/** 比 ratio が上限 limits(F を考えた後の値)のどこに入るか */
export function rankOf(ratio: number, limits: readonly number[]): Rank {
  for (let i = 0; i < 3; i++) if (ratio <= limits[i] + 1e-9) return RANKS[i];
  return 'FD';
}

/** 悪い方の種別 */
export const worseRank = (a: Rank, b: Rank): Rank => (RANKS.indexOf(a) >= RANKS.indexOf(b) ? a : b);

export type WtElement = {
  /** フランジ・ウェブ・板・管 */
  part: string;
  /** b/t などの式 */
  formula: string;
  ratio: number;
  /** 柱としての上限(FA・FB・FC)と種別 */
  colLimits: number[];
  colRank: Rank;
  /** 梁としての上限と種別(表に無いものは null) */
  beamLimits: number[] | null;
  beamRank: Rank | null;
};

export type WtResult = {
  elements: WtElement[];
  /** 部材の種別 = 各部位の種別のうち悪い方(FA になるには全部位が FA の値以下であること) */
  column: Rank;
  beam: Rank | null;
  /** √(235/F) または 235/F */
  factorText: string;
};

const scale = (base: readonly number[], f: number) => base.map((x) => x * f);

/**
 * 幅厚比と部材種別。H 形・角形鋼管・円形鋼管だけ(告示の表にある形)。それ以外は null。
 *   H 形: フランジ b/tf(b = B/2)、ウェブ d/tw(d = H − 2tf)
 *   角形鋼管: B/t(長方形は長い辺)
 *   円形鋼管: D/t
 */
export function widthThickness(spec: ShapeSpec, F: number): WtResult | null {
  if (!(F > 0)) return null;
  const sq = Math.sqrt(235 / F);
  if (spec.kind === 'h') {
    if (!(spec.tf > 0 && spec.tw > 0 && spec.H > 2 * spec.tf)) return null;
    const rf = spec.B / 2 / spec.tf;
    const rw = (spec.H - 2 * spec.tf) / spec.tw;
    const f: WtElement = {
      part: 'フランジ',
      formula: `b/tf = (${spec.B}/2)/${spec.tf}`,
      ratio: rf,
      colLimits: scale(WT_TABLE.hColumnFlange, sq),
      colRank: 'FA',
      beamLimits: scale(WT_TABLE.hBeamFlange, sq),
      beamRank: 'FA',
    };
    const w: WtElement = {
      part: 'ウェブ',
      formula: `d/tw = (${spec.H} − 2×${spec.tf})/${spec.tw}`,
      ratio: rw,
      colLimits: scale(WT_TABLE.hColumnWeb, sq),
      colRank: 'FA',
      beamLimits: scale(WT_TABLE.hBeamWeb, sq),
      beamRank: 'FA',
    };
    for (const e of [f, w]) {
      e.colRank = rankOf(e.ratio, e.colLimits);
      e.beamRank = rankOf(e.ratio, e.beamLimits as number[]);
    }
    return {
      elements: [f, w],
      column: worseRank(f.colRank, w.colRank),
      beam: worseRank(f.beamRank as Rank, w.beamRank as Rank),
      factorText: `√(235/F) = ${sq.toFixed(3)}`,
    };
  }
  if (spec.kind === 'box') {
    if (!(spec.t > 0)) return null;
    const b = Math.max(spec.B, spec.H);
    const e: WtElement = {
      part: '板',
      formula: `B/t = ${b}/${spec.t}`,
      ratio: b / spec.t,
      colLimits: scale(WT_TABLE.boxColumn, sq),
      colRank: 'FA',
      beamLimits: null,
      beamRank: null,
    };
    e.colRank = rankOf(e.ratio, e.colLimits);
    return { elements: [e], column: e.colRank, beam: null, factorText: `√(235/F) = ${sq.toFixed(3)}` };
  }
  if (spec.kind === 'pipe') {
    if (!(spec.t > 0)) return null;
    const f = 235 / F;
    const e: WtElement = {
      part: '管',
      formula: `D/t = ${spec.D}/${spec.t}`,
      ratio: spec.D / spec.t,
      colLimits: scale(WT_TABLE.pipeColumn, f),
      colRank: 'FA',
      beamLimits: null,
      beamRank: null,
    };
    e.colRank = rankOf(e.ratio, e.colLimits);
    return { elements: [e], column: e.colRank, beam: null, factorText: `235/F = ${f.toFixed(3)}` };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. 90° 回す
// ─────────────────────────────────────────────────────────────────────────────

/** 反時計回りに 90° 回す((x, y) → (−y, x))。強軸と弱軸が入れ替わる。J・Iw は変わらない */
export function rotateGeom90(g: Geometry): Geometry {
  const parts: Part[] = g.parts.map((p) =>
    p.kind === 'circle' ? { ...p, cx: -p.cy, cy: p.cx } : { ...p, pts: p.pts.map(([x, y]) => [-y, x] as Pt) },
  );
  return { ...g, parts };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. 多角形の貼り付け
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 1 行 1 点(「x, y」「x y」「x<TAB>y」)。空行で次の多角形。
 * 多角形の最初の行に「穴」と書くと、その多角形を引く(穴にする)。数字でない行は見出しとして読み飛ばす。
 * 3 点未満の多角形は捨てる。
 */
export function parsePolygonText(text: string): { polys: { pts: Pt[]; sign: 1 | -1 }[]; skipped: number } {
  const polys: { pts: Pt[]; sign: 1 | -1 }[] = [];
  let cur: { pts: Pt[]; sign: 1 | -1 } = { pts: [], sign: 1 };
  let skipped = 0;
  const flush = () => {
    if (cur.pts.length >= 3) polys.push(cur);
    else if (cur.pts.length > 0) skipped++;
    cur = { pts: [], sign: 1 };
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const nums = line
      .replace(/−/g, '-')
      .replace(/[,、，\t]/g, ' ')
      .trim()
      .split(/\s+/)
      .map((s) => Number(s));
    if (nums.length >= 2 && nums.every((x) => Number.isFinite(x))) {
      cur.pts.push([nums[0], nums[1]]);
    } else {
      // 見出しの行。点が始まる前なら「穴」を見る。途中なら区切りとして扱う
      if (cur.pts.length > 0) flush();
      if (/穴|hole/i.test(line)) cur.sign = -1;
    }
  }
  flush();
  return { polys, skipped };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. 逆引き
// ─────────────────────────────────────────────────────────────────────────────

export type SearchFamily = 'HW' | 'HM' | 'HN' | 'box' | 'stk' | 'channel' | 'angle' | 'lip' | 'flat' | 'wood';

export const SEARCH_FAMILY_LABEL: Record<SearchFamily, string> = {
  HW: 'H 形鋼 広幅 HW',
  HM: 'H 形鋼 中幅 HM',
  HN: 'H 形鋼 細幅 HN',
  box: '角形鋼管',
  stk: '鋼管',
  channel: '溝形鋼',
  angle: '等辺山形鋼',
  lip: 'リップ溝形鋼',
  flat: '平鋼',
  wood: '木材(流通寸法)',
};

/** 候補を読み込むための参照 */
export type CandidateRef =
  | { type: 'h'; label: string }
  | { type: 'steel'; family: CatalogFamily; spec: ShapeSpec }
  | { type: 'wood'; b: number; h: number };

/** 候補 1 つ。断面性能は mm 単位、kgm は単位重量 */
export type Candidate = {
  family: SearchFamily;
  name: string;
  kgm: number;
  A: number;
  Zx: number;
  Ix: number;
  Zy: number;
  Iy: number;
  ref: CandidateRef;
};

const STEEL_RHO = 7.85;
/** 木材の重さに使う密度(すぎ 気乾)。並びは断面積の順と同じになる */
export const WOOD_RHO = 0.38;

const famOf = (f: CatalogFamily): SearchFamily | null =>
  f === 'stkr-sq' || f === 'stkr-rect' ? 'box' : f === 'stk' ? 'stk' : f === 'angle' ? 'angle' : f === 'channel' ? 'channel' : f === 'lip' ? 'lip' : f === 'flat' ? 'flat' : null;

let cache: Candidate[] | null = null;

/** 候補の全部(初回だけ計算して持っておく)。H 形鋼はカタログの値、ほかは寸法から計算した値 */
export function allCandidates(): Candidate[] {
  if (cache) return cache;
  const out: Candidate[] = [];
  for (const e of H_BEAM_CATALOG) {
    if (!(e.Zx_cm3 && e.Ix_cm4 && e.A_cm2)) continue;
    out.push({
      family: e.series as HSeries,
      name: e.label,
      kgm: e.unitWeightKgPerM ?? (e.A_cm2 * 100 * STEEL_RHO) / 1000,
      A: e.A_cm2 * 100,
      Zx: e.Zx_cm3 * 1e3,
      Ix: e.Ix_cm4 * 1e4,
      Zy: (e.Zy_cm3 ?? 0) * 1e3,
      Iy: (e.Iy_cm4 ?? 0) * 1e4,
      ref: { type: 'h', label: e.label },
    });
  }
  for (const it of STEEL_CATALOG) {
    const fam = famOf(it.family);
    if (!fam) continue;
    const g = shapeGeom(it.spec);
    const p = g ? computeSection(g) : null;
    if (!p) continue;
    out.push({
      family: fam,
      name: it.family === 'flat' && it.spec.kind === 'rect' ? `FB-${it.spec.b}×${it.spec.h}` : shapeName(it.spec),
      kgm: (p.A * STEEL_RHO) / 1000,
      A: p.A,
      Zx: p.Zx,
      Ix: p.Ix,
      Zy: p.Zy,
      Iy: p.Iy,
      ref: { type: 'steel', family: it.family, spec: it.spec },
    });
  }
  for (const b of WOOD_WIDTHS) {
    for (const h of WOOD_DEPTHS) {
      if (h < b) continue;
      const A = b * h;
      out.push({
        family: 'wood',
        name: `${b}×${h}`,
        kgm: (A * WOOD_RHO) / 1000,
        A,
        Zx: (b * h * h) / 6,
        Ix: (b * h ** 3) / 12,
        Zy: (h * b * b) / 6,
        Iy: (h * b ** 3) / 12,
        ref: { type: 'wood', b, h },
      });
    }
  }
  cache = out;
  return out;
}

/** 必要な値(mm 単位。0・空は見ない) */
export type Required = { Zx?: number; Ix?: number; Zy?: number; Iy?: number };

/** 比 = 必要な値 ÷ その断面の値 の最大(1 以下で足りる)。必要な値が 1 つも無ければ NaN */
export function demandRatio(c: Candidate, q: Required): number {
  const rs: number[] = [];
  if (q.Zx && q.Zx > 0) rs.push(q.Zx / c.Zx);
  if (q.Ix && q.Ix > 0) rs.push(q.Ix / c.Ix);
  if (q.Zy && q.Zy > 0) rs.push(q.Zy / c.Zy);
  if (q.Iy && q.Iy > 0) rs.push(q.Iy / c.Iy);
  return rs.length ? Math.max(...rs) : NaN;
}

export type SearchHit = Candidate & { ratio: number };

/** 足りる候補を軽い順に。perFamily = 形ごとの上位、overall = 全体の上位 */
export function searchSections(q: Required, families: SearchFamily[], perFamilyN = 3, overallN = 5): { perFamily: { family: SearchFamily; hits: SearchHit[] }[]; overall: SearchHit[] } {
  const fams = new Set(families);
  const hits: SearchHit[] = [];
  for (const c of allCandidates()) {
    if (!fams.has(c.family)) continue;
    const ratio = demandRatio(c, q);
    if (!(ratio <= 1 + 1e-9)) continue;
    hits.push({ ...c, ratio });
  }
  hits.sort((a, b) => a.kgm - b.kgm || b.ratio - a.ratio);
  const perFamily = families.map((family) => ({ family, hits: hits.filter((h) => h.family === family).slice(0, perFamilyN) }));
  return { perFamily, overall: hits.slice(0, overallN) };
}
