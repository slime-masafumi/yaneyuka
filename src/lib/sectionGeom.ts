/**
 * 断面性能の計算エンジン(設計ツール › 構造設計 › 断面性能・梁の検討で共通)。2026-12-06
 *
 * どんな形も「足す図形」と「引く図形」(多角形・円)の組み合わせとして持ち、
 * 面積・図心・断面二次モーメント・相乗モーメント・主軸・断面係数(上下・左右の縁ごと)・
 * 断面二次半径・塑性断面係数を、図形の式から直接出す(数表を引かない)。
 *
 *   多角形: 頂点の座標から面積と 1 次・2 次のモーメントを出す式(グリーンの定理)
 *   円   : 閉じた式(π d⁴ / 64 など)。塑性断面係数は弓形の面積と 1 次モーメントの式
 *   塑性断面係数 Zp: 中立軸を「上と下の面積が等しくなる位置」に二分法で置き、
 *                    上側・下側それぞれの中立軸まわりの 1 次モーメントを足す
 *
 * 座標は mm。x = 横(幅の向き)、y = 縦(せいの向き)。強軸(x 軸まわり)= y 方向に曲げる向き。
 * フィレット(H 形鋼の r)・角形鋼管の角の丸みは、円弧を細かい折れ線に置き換えて持つ(誤差 0.01% 程度)。
 *
 * サン・ブナンのねじり定数 J・曲げねじり定数 Iw は形ごとの近似式(薄肉断面の式)を各ビルダーで付ける。
 */

export type Pt = [number, number];

/** 足す(+1)か引く(−1)図形 */
export type Part =
  | { kind: 'poly'; pts: Pt[]; sign: 1 | -1 }
  | { kind: 'circle'; cx: number; cy: number; r: number; sign: 1 | -1 };

export type Geometry = {
  parts: Part[];
  /** サン・ブナンのねじり定数 mm⁴(近似。無ければ出さない) */
  J?: number;
  /** 曲げねじり定数 mm⁶(H 形・溝形など。無ければ出さない) */
  Iw?: number;
  /** J・Iw の式の説明 */
  note?: string;
};

export type SectionProps = {
  A: number;
  /** 図心(原点からの位置) */
  cx: number;
  cy: number;
  /** 図心を通る x 軸・y 軸まわり */
  Ix: number;
  Iy: number;
  Ixy: number;
  /** 主軸まわり(I1 ≧ I2)と、x 軸から主軸 1 までの角度(度) */
  I1: number;
  I2: number;
  thetaDeg: number;
  /** 断面係数: 上の縁・下の縁・右の縁・左の縁と、小さい方 */
  ZxTop: number;
  ZxBot: number;
  Zx: number;
  ZyRight: number;
  ZyLeft: number;
  Zy: number;
  /** 断面二次半径 */
  ix: number;
  iy: number;
  /** 主軸 2(弱い方)の断面二次半径 = 座屈で効く最小値 */
  iMin: number;
  /** 塑性断面係数と形状係数 Zp / Z */
  Zpx: number;
  Zpy: number;
  /** 外形の範囲 */
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  J?: number;
  Iw?: number;
};

// ─────────────────────────────────────────────────────────────────────────────
// 図形ごとの量
// ─────────────────────────────────────────────────────────────────────────────

type Mom = { A: number; Sx: number; Sy: number; Ixx: number; Iyy: number; Ixy: number };
const ZERO: Mom = { A: 0, Sx: 0, Sy: 0, Ixx: 0, Iyy: 0, Ixy: 0 };
const add = (a: Mom, b: Mom, s = 1): Mom => ({
  A: a.A + s * b.A,
  Sx: a.Sx + s * b.Sx,
  Sy: a.Sy + s * b.Sy,
  Ixx: a.Ixx + s * b.Ixx,
  Iyy: a.Iyy + s * b.Iyy,
  Ixy: a.Ixy + s * b.Ixy,
});

/** 多角形の量(原点まわり)。Sx = ∫y dA、Sy = ∫x dA、Ixx = ∫y² dA、Iyy = ∫x² dA、Ixy = ∫xy dA。向きによらず正の面積で返す */
function polyMom(p: Pt[]): Mom {
  let A = 0, Sx = 0, Sy = 0, Ixx = 0, Iyy = 0, Ixy = 0;
  const n = p.length;
  if (n < 3) return ZERO;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % n];
    const c = x0 * y1 - x1 * y0;
    A += c / 2;
    Sx += ((y0 + y1) * c) / 6;
    Sy += ((x0 + x1) * c) / 6;
    Ixx += ((y0 * y0 + y0 * y1 + y1 * y1) * c) / 12;
    Iyy += ((x0 * x0 + x0 * x1 + x1 * x1) * c) / 12;
    Ixy += ((x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c) / 24;
  }
  const s = A < 0 ? -1 : 1;
  return { A: s * A, Sx: s * Sx, Sy: s * Sy, Ixx: s * Ixx, Iyy: s * Iyy, Ixy: s * Ixy };
}

function circleMom(cx: number, cy: number, r: number): Mom {
  const A = Math.PI * r * r;
  const I0 = (Math.PI * r ** 4) / 4;
  return { A, Sx: A * cy, Sy: A * cx, Ixx: I0 + A * cy * cy, Iyy: I0 + A * cx * cx, Ixy: A * cx * cy };
}

function partMom(p: Part): Mom {
  return p.kind === 'poly' ? polyMom(p.pts) : circleMom(p.cx, p.cy, p.r);
}

/** 図形を、直線 y = c より上(above = true)だけ残したときの面積と ∫y dA(塑性断面係数用) */
function clipY(p: Part, c: number, above: boolean): { A: number; S: number } {
  if (p.kind === 'circle') {
    // 弓形: 中心からの距離 d = c − cy の線より上の面積 = r² acos(d/r) − d√(r²−d²)、中心まわりの 1 次モーメント = (2/3)(r²−d²)^1.5
    const r = p.r;
    let d = c - p.cy;
    if (!above) d = -d;
    if (d >= r) return { A: 0, S: 0 };
    if (d <= -r) return { A: Math.PI * r * r, S: Math.PI * r * r * p.cy };
    const A = r * r * Math.acos(d / r) - d * Math.sqrt(r * r - d * d);
    const m = (2 / 3) * Math.pow(r * r - d * d, 1.5);
    return { A, S: A * p.cy + (above ? m : -m) };
  }
  // 1 本の半平面による切り取り(凹の多角形でも、面積・モーメントは正しく出る)
  const inside = (q: Pt) => (above ? q[1] >= c : q[1] <= c);
  const out: Pt[] = [];
  const pts = p.pts;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ia = inside(a);
    const ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (c - a[1]) / (b[1] - a[1]);
      out.push([a[0] + t * (b[0] - a[0]), c]);
    }
  }
  const m = polyMom(out);
  return { A: m.A, S: m.Sx };
}

/** x 方向の塑性断面係数は、座標を入れ替えて同じ計算をする */
const swapXY = (p: Part): Part =>
  p.kind === 'circle' ? { ...p, cx: p.cy, cy: p.cx } : { ...p, pts: p.pts.map(([x, y]) => [y, x] as Pt) };

function plasticModulus(parts: Part[], ymin: number, ymax: number, Atotal: number): number {
  const above = (c: number) => parts.reduce((s, p) => s + p.sign * clipY(p, c, true).A, 0);
  let lo = ymin;
  let hi = ymax;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (above(mid) > Atotal / 2) lo = mid;
    else hi = mid;
  }
  const yp = (lo + hi) / 2;
  let z = 0;
  for (const p of parts) {
    const u = clipY(p, yp, true);
    const d = clipY(p, yp, false);
    z += p.sign * (u.S - yp * u.A + (yp * d.A - d.S));
  }
  return z;
}

function bounds(parts: Part[]) {
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const p of parts) {
    if (p.sign < 0) continue;
    if (p.kind === 'circle') {
      xmin = Math.min(xmin, p.cx - p.r); xmax = Math.max(xmax, p.cx + p.r);
      ymin = Math.min(ymin, p.cy - p.r); ymax = Math.max(ymax, p.cy + p.r);
    } else {
      for (const [x, y] of p.pts) {
        xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
        ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
      }
    }
  }
  return { xmin, xmax, ymin, ymax };
}

/** 図形の組から断面性能を出す。面積が 0 以下(引く図形が大きすぎる等)なら null */
export function computeSection(g: Geometry): SectionProps | null {
  const parts = g.parts.filter((p) => (p.kind === 'circle' ? p.r > 0 : p.pts.length >= 3));
  if (!parts.length) return null;
  let m: Mom = ZERO;
  for (const p of parts) m = add(m, partMom(p), p.sign);
  if (!(m.A > 1e-9)) return null;
  const cx = m.Sy / m.A;
  const cy = m.Sx / m.A;
  const Ix = m.Ixx - m.A * cy * cy;
  const Iy = m.Iyy - m.A * cx * cx;
  const Ixy = m.Ixy - m.A * cx * cy;
  const avg = (Ix + Iy) / 2;
  const rad = Math.sqrt(((Ix - Iy) / 2) ** 2 + Ixy ** 2);
  const I1 = avg + rad;
  const I2 = avg - rad;
  // 主軸 1 の向き(x 軸から反時計回り)。tan 2θ = −2Ixy / (Ix − Iy)
  const thetaDeg = Math.abs(Ixy) < 1e-9 * Math.max(Ix, Iy) ? (Ix >= Iy ? 0 : 90) : ((0.5 * Math.atan2(-2 * Ixy, Ix - Iy)) * 180) / Math.PI;
  const b = bounds(parts);
  const ZxTop = Ix / (b.ymax - cy);
  const ZxBot = Ix / (cy - b.ymin);
  const ZyRight = Iy / (b.xmax - cx);
  const ZyLeft = Iy / (cx - b.xmin);
  const Zpx = plasticModulus(parts, b.ymin, b.ymax, m.A);
  const sw = parts.map(swapXY);
  const Zpy = plasticModulus(sw, b.xmin, b.xmax, m.A);
  return {
    A: m.A,
    cx,
    cy,
    Ix,
    Iy,
    Ixy,
    I1,
    I2,
    thetaDeg,
    ZxTop,
    ZxBot,
    Zx: Math.min(ZxTop, ZxBot),
    ZyRight,
    ZyLeft,
    Zy: Math.min(ZyRight, ZyLeft),
    ix: Math.sqrt(Ix / m.A),
    iy: Math.sqrt(Iy / m.A),
    iMin: Math.sqrt(Math.max(I2, 0) / m.A),
    Zpx,
    Zpy,
    ...b,
    J: g.J,
    Iw: g.Iw,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 形をつくる道具
// ─────────────────────────────────────────────────────────────────────────────

const ARC_SEG = 24;

/** 長方形(左下 x0,y0、幅 w、高さ h) */
export const rectPts = (x0: number, y0: number, w: number, h: number): Pt[] => [
  [x0, y0],
  [x0 + w, y0],
  [x0 + w, y0 + h],
  [x0, y0 + h],
];

/** 角を半径 r で丸めた長方形(中心 cx,cy) */
export function roundRectPts(cx: number, cy: number, w: number, h: number, r: number): Pt[] {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr === 0) return rectPts(cx - w / 2, cy - h / 2, w, h);
  const pts: Pt[] = [];
  const corners: [number, number, number][] = [
    [cx + w / 2 - rr, cy - h / 2 + rr, -90],
    [cx + w / 2 - rr, cy + h / 2 - rr, 0],
    [cx - w / 2 + rr, cy + h / 2 - rr, 90],
    [cx - w / 2 + rr, cy - h / 2 + rr, 180],
  ];
  for (const [x, y, a0] of corners) {
    for (let i = 0; i <= ARC_SEG; i++) {
      const a = ((a0 + (90 * i) / ARC_SEG) * Math.PI) / 180;
      pts.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
    }
  }
  return pts;
}

/**
 * 入隅のフィレット(すみ肉の丸み)。角の点 (x, y) から、dx・dy の向き(±1)に r の正方形を取り、
 * 角と反対側に中心がある 1/4 円を除いた部分(=足す面)
 */
function filletPts(x: number, y: number, dx: 1 | -1, dy: 1 | -1, r: number): Pt[] {
  const pts: Pt[] = [[x, y], [x + dx * r, y]];
  const cxp = x + dx * r;
  const cyp = y + dy * r;
  // 円弧: (x + dx r, y) から (x, y + dy r) へ、中心 (cxp, cyp)
  const a0 = Math.atan2(y - cyp, x + dx * r - cxp);
  const a1 = Math.atan2(y + dy * r - cyp, x - cxp);
  let da = a1 - a0;
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;
  for (let i = 1; i < ARC_SEG; i++) {
    const a = a0 + (da * i) / ARC_SEG;
    pts.push([cxp + r * Math.cos(a), cyp + r * Math.sin(a)]);
  }
  pts.push([x, y + dy * r]);
  return pts;
}

const poly = (pts: Pt[], sign: 1 | -1 = 1): Part => ({ kind: 'poly', pts, sign });

// ─────────────────────────────────────────────────────────────────────────────
// 形
// ─────────────────────────────────────────────────────────────────────────────

/** 長方形 b(幅)× h(せい) */
export function rectGeom(b: number, h: number): Geometry {
  // ねじり定数(長方形の近似式): J = β b t³、t = 短い辺。β ≒ 1/3 (1 − 0.63 t/b)
  const t = Math.min(b, h);
  const w = Math.max(b, h);
  return { parts: [poly(rectPts(-b / 2, -h / 2, b, h))], J: (w * t ** 3 * (1 - (0.63 * t) / w)) / 3, note: 'J ≒ (1/3)(1 − 0.63t/b) b t³' };
}

/** 中空の長方形(角形鋼管・箱形)。外形 B × H、厚さ t、外側の角の半径 ro・内側の半径 ri */
export function boxGeom(B: number, H: number, t: number, ro = 0, ri = 0): Geometry | null {
  if (!(B > 2 * t && H > 2 * t && t > 0)) return null;
  // 閉断面のねじり定数(ブレットの式): J = 4 Am² t / s、Am = 板厚中心線で囲む面積、s = 中心線の周長
  const Am = (B - t) * (H - t);
  const s = 2 * (B - t + H - t);
  return {
    parts: [poly(roundRectPts(0, 0, B, H, ro)), poly(roundRectPts(0, 0, B - 2 * t, H - 2 * t, ri), -1)],
    J: (4 * Am * Am * t) / s,
    note: 'J = 4Am²t / s(閉断面・板厚中心線)',
  };
}

/** 中実の円 直径 d */
export function circleGeom(d: number): Geometry {
  return { parts: [{ kind: 'circle', cx: 0, cy: 0, r: d / 2, sign: 1 }], J: (Math.PI * d ** 4) / 32, note: 'J = πd⁴/32' };
}

/** 円形鋼管 外径 D × 厚さ t */
export function pipeGeom(D: number, t: number): Geometry | null {
  if (!(D > 2 * t && t > 0)) return null;
  const d = D - 2 * t;
  return {
    parts: [
      { kind: 'circle', cx: 0, cy: 0, r: D / 2, sign: 1 },
      { kind: 'circle', cx: 0, cy: 0, r: d / 2, sign: -1 },
    ],
    J: (Math.PI * (D ** 4 - d ** 4)) / 32,
    note: 'J = π(D⁴ − d⁴)/32',
  };
}

/** H 形(I 形)。せい H・幅 B・ウェブ厚 tw・フランジ厚 tf・フィレット r(0 で溶接組立の H) */
export function hGeom(H: number, B: number, tw: number, tf: number, r = 0): Geometry | null {
  if (!(H > 2 * tf && B >= tw && tw > 0 && tf > 0)) return null;
  const parts: Part[] = [
    poly(rectPts(-B / 2, H / 2 - tf, B, tf)),
    poly(rectPts(-B / 2, -H / 2, B, tf)),
    poly(rectPts(-tw / 2, -H / 2 + tf, tw, H - 2 * tf)),
  ];
  const rr = Math.min(r, (B - tw) / 2, (H - 2 * tf) / 2);
  if (rr > 0) {
    const yi = H / 2 - tf;
    parts.push(poly(filletPts(tw / 2, yi, 1, -1, rr)));
    parts.push(poly(filletPts(-tw / 2, yi, -1, -1, rr)));
    parts.push(poly(filletPts(tw / 2, -yi, 1, 1, rr)));
    parts.push(poly(filletPts(-tw / 2, -yi, -1, 1, rr)));
  }
  const h0 = H - tf;
  return {
    parts,
    J: (2 * B * tf ** 3 + (H - 2 * tf) * tw ** 3) / 3,
    Iw: (tf * B ** 3 * h0 * h0) / 24,
    note: 'J ≒ (2Btf³ + (H−2tf)tw³)/3、Iw = If·h₀²/2(If = 片側フランジの弱軸の I、h₀ = H − tf)',
  };
}

/** 溝形(コ形)。ウェブが左。せい H・幅 B・ウェブ厚 tw・フランジ厚 tf・フィレット r。フランジのこう配は見ない */
export function channelGeom(H: number, B: number, tw: number, tf: number, r = 0): Geometry | null {
  if (!(H > 2 * tf && B > tw && tw > 0 && tf > 0)) return null;
  const parts: Part[] = [
    poly(rectPts(0, H / 2 - tf, B, tf)),
    poly(rectPts(0, -H / 2, B, tf)),
    poly(rectPts(0, -H / 2 + tf, tw, H - 2 * tf)),
  ];
  const rr = Math.min(r, B - tw, (H - 2 * tf) / 2);
  if (rr > 0) {
    parts.push(poly(filletPts(tw, H / 2 - tf, 1, -1, rr)));
    parts.push(poly(filletPts(tw, -H / 2 + tf, 1, 1, rr)));
  }
  return { parts, J: (2 * B * tf ** 3 + (H - 2 * tf) * tw ** 3) / 3, note: 'J ≒ Σ b t³ / 3(開断面)' };
}

/** 山形(L 形)。縦の辺 A・横の辺 B・厚さ t・入隅の r1・辺の先端の丸み r2(JIS の表の性能は両方を含む)。角は左下 */
export function angleGeom(A: number, B: number, t: number, r = 0, r2 = 0): Geometry | null {
  if (!(A > t && B > t && t > 0)) return null;
  const parts: Part[] = [poly(rectPts(0, 0, B, t)), poly(rectPts(0, t, t, A - t))];
  const rr = Math.min(r, A - t, B - t);
  if (rr > 0) parts.push(poly(filletPts(t, t, 1, 1, rr)));
  const r2c = Math.min(r2, t);
  if (r2c > 0) {
    // 先端の内側の角を丸める = 角の小片を引く
    parts.push(poly(filletPts(B, t, -1, -1, r2c), -1));
    parts.push(poly(filletPts(t, A, -1, -1, r2c), -1));
  }
  return { parts, J: ((A + B - t) * t ** 3) / 3, note: 'J ≒ (A + B − t) t³ / 3' };
}

/** T 形。フランジ幅 B・全体のせい H・ウェブ厚 tw・フランジ厚 tf(フランジが上) */
export function teeGeom(B: number, H: number, tw: number, tf: number, r = 0): Geometry | null {
  if (!(H > tf && B >= tw && tw > 0 && tf > 0)) return null;
  const parts: Part[] = [poly(rectPts(-B / 2, H - tf, B, tf)), poly(rectPts(-tw / 2, 0, tw, H - tf))];
  const rr = Math.min(r, (B - tw) / 2, H - tf);
  if (rr > 0) {
    parts.push(poly(filletPts(tw / 2, H - tf, 1, -1, rr)));
    parts.push(poly(filletPts(-tw / 2, H - tf, -1, -1, rr)));
  }
  return { parts, J: (B * tf ** 3 + (H - tf) * tw ** 3) / 3, note: 'J ≒ Σ b t³ / 3(開断面)' };
}

/**
 * リップ溝形(軽量形鋼 C)。せい H・幅 A・リップ C・厚さ t。ウェブが左。
 * 角は内側の半径 1.5t の丸み(JIS G 3350 の表の性能はこの丸みを含む)。曲がりの部分は折れ線で持つ
 */
export function lipChannelGeom(H: number, A: number, C: number, t: number): Geometry | null {
  if (!(H > 2 * t && A > 2 * t && C > t && t > 0 && C < H / 2)) return null;
  // 板厚中心線に沿った折れ線を作り、両側に t/2 ずつ太らせた多角形にする
  const ri = 1.5 * t;
  const rc = ri + t / 2; // 中心線の半径
  const h = H / 2 - t / 2;
  const a = A - t / 2;
  const c = C - t / 2;
  // 中心線(右上のリップの先 → 上フランジ → ウェブ → 下フランジ → 右下のリップの先)
  const center: Pt[] = [];
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= ARC_SEG / 2; i++) {
      const q = a0 + ((a1 - a0) * i) / (ARC_SEG / 2);
      center.push([cx + rc * Math.cos(q), cy + rc * Math.sin(q)]);
    }
  };
  center.push([t / 2 + a, h - c]);
  arc(t / 2 + a - rc, h - rc, 0, Math.PI / 2);
  arc(t / 2 + rc, h - rc, Math.PI / 2, Math.PI);
  arc(t / 2 + rc, -h + rc, Math.PI, (3 * Math.PI) / 2);
  arc(t / 2 + a - rc, -h + rc, (3 * Math.PI) / 2, 2 * Math.PI);
  center.push([t / 2 + a, -h + c]);
  const parts = thickenPolyline(center, t);
  const len = center.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - center[i][0], p[1] - center[i][1]), 0);
  return { parts, J: (len * t ** 3) / 3, note: 'J ≒ (中心線の長さ) × t³ / 3' };
}

/** 折れ線を厚さ t の帯(区間ごとの四角形)にする。曲がりの継ぎ目の小さな重なり・すき間は無視できる大きさ */
function thickenPolyline(pts: Pt[], t: number): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 1e-9) continue;
    const nx = (-(y1 - y0) / L) * (t / 2);
    const ny = ((x1 - x0) / L) * (t / 2);
    out.push(poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]));
  }
  return out;
}

/** 長方形を足し引きした組み合わせ断面(左下の座標・幅・高さ) */
export type RectPart = { x: number; y: number; w: number; h: number; sign: 1 | -1 };
export function compositeGeom(rects: RectPart[], circles: { x: number; y: number; d: number; sign: 1 | -1 }[] = []): Geometry {
  return {
    parts: [
      ...rects.filter((r) => r.w > 0 && r.h > 0).map((r) => poly(rectPts(r.x, r.y, r.w, r.h), r.sign)),
      ...circles.filter((c) => c.d > 0).map((c) => ({ kind: 'circle' as const, cx: c.x, cy: c.y, r: c.d / 2, sign: c.sign })),
    ],
  };
}

/** 多角形を座標の表で入れる(1 行 1 点。穴は別の多角形を sign −1 で) */
export function polygonGeom(polys: { pts: Pt[]; sign: 1 | -1 }[]): Geometry {
  return { parts: polys.filter((p) => p.pts.length >= 3).map((p) => poly(p.pts, p.sign)) };
}
