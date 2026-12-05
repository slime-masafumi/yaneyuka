/**
 * 1 本の梁の解析(設計ツール › 構造設計 › 梁の検討)。2026-12-06
 *
 * オイラー・ベルヌーイ梁(せん断変形を見ない)を、剛性マトリクス法(直接剛性法)で解く。
 *   節点: 梁の両端・支点・中間ヒンジ・荷重の始点と終点・集中荷重と集中モーメントの位置
 *   要素: 節点の間。1 節点 = たわみ v と回転角 θ(= dv/dx)。中間ヒンジの節点は左右で θ を別に持つ
 *   荷重: 分布荷重(等分布・台形・三角 = 1 次式)は「整合のとれた等価節点荷重」(形状関数で積分した値)に置き換える
 *   これで節点のたわみ・回転角は厳密解と一致する(一様断面の梁で、荷重が節点間で多項式のとき)。
 *
 * 反力は R = K·d − F。せん断力 Q(x)・曲げモーメント M(x) は反力と荷重からつり合いで出す(要素の中で厳密)。
 * たわみ δ(x) は、節点の v・θ から EI v'' = −M を要素の中で 2 回積分して出す(要素の中でも厳密)。
 *
 * 単位: 長さ mm、力 N、分布荷重 N/mm(= kN/m)、モーメント N·mm、EI N·mm²。
 * 符号:
 *   荷重 P・分布荷重 w は下向きが正。集中モーメントは時計回りが正
 *   反力 R は上向きが正、反力モーメントは時計回りが正
 *   曲げモーメント M は下端引張(下に凸にたわませる向き)が正。Q = dM/dx(左の部分を上に押す向きが正)
 *   たわみ v は下向きが正
 */

export type SupportKind = 'fixed' | 'pin' | 'roller' | 'free';
export type Support = { x: number; kind: SupportKind };

export type DistLoad = { kind: 'dist'; a: number; b: number; w1: number; w2: number };
export type PointLoad = { kind: 'point'; x: number; P: number };
export type MomentLoad = { kind: 'moment'; x: number; M: number };
export type BeamLoad = DistLoad | PointLoad | MomentLoad;

export type BeamModel = {
  /** 梁の全長(左端 x = 0 から右端 x = L) */
  L: number;
  supports: Support[];
  /** 中間ヒンジの位置(両端は無視) */
  hinges?: number[];
  EI: number;
};

export const SUPPORT_LABEL: Record<SupportKind, string> = {
  fixed: '固定',
  pin: 'ピン',
  roller: 'ローラー',
  free: '自由(支点なし)',
};

export type Reaction = {
  x: number;
  kind: SupportKind;
  /** 鉛直反力(上向き正、N) */
  R: number;
  /** 反力モーメント(時計回り正、N·mm)。固定以外は 0 */
  M: number;
};

/** 要素(節点の間)。M1・Q1 は始点のすぐ右の値、v1・t1 は始点のたわみと回転角(ヒンジは右側) */
export type Element = { x1: number; len: number; q1: number; q2: number; M1: number; Q1: number; v1: number; t1: number };

export type Solution = {
  L: number;
  EI: number;
  xs: number[];
  els: Element[];
  reactions: Reaction[];
  /** 不静定次数(反力の数 − 2 − 中間ヒンジの数) */
  degree: number;
  /** つり合いの残り(右端での Q・M。0 に近いことの確認用) */
  residual: { Q: number; M: number };
};

export type SolveResult = { ok: true; sol: Solution } | { ok: false; reason: string };

/** 節点の位置を集める。extra は荷重ケースをまたいで節点をそろえたいときに渡す */
export function collectNodes(model: BeamModel, loads: BeamLoad[], extra: number[] = []): number[] {
  const L = model.L;
  const pts: number[] = [0, L, ...model.supports.map((s) => s.x), ...(model.hinges ?? []), ...extra];
  for (const ld of loads) {
    if (ld.kind === 'dist') pts.push(ld.a, ld.b);
    else pts.push(ld.x);
  }
  const tol = Math.max(L * 1e-7, 1e-9);
  const sorted = pts.filter((x) => Number.isFinite(x)).map((x) => Math.min(Math.max(x, 0), L)).sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of sorted) if (!out.length || x - out[out.length - 1] > tol) out.push(x);
  if (out[out.length - 1] !== L) out[out.length - 1] = L;
  return out;
}

const nearestNode = (xs: number[], x: number) => {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
  return best;
};

/**
 * 解く。nodes を渡すと、その節点(collectNodes の結果)を使う(荷重ケースの重ね合わせで要素をそろえるため)。
 * 支点が足りない・ヒンジで機構になる(不安定)ときは ok: false と理由を返す。
 */
export function solveBeam(model: BeamModel, loads: BeamLoad[], nodes?: number[]): SolveResult {
  const { L, EI } = model;
  if (!(L > 0) || !(EI > 0)) return { ok: false, reason: '梁の長さと曲げ剛性 EI は正の値にしてください' };
  const xs = nodes ?? collectNodes(model, loads);
  const nN = xs.length;
  const tol = Math.max(L * 1e-6, 1e-9);

  // 中間ヒンジ(両端を除く)
  const hingeAt = new Array<boolean>(nN).fill(false);
  for (const h of model.hinges ?? []) {
    if (!(h > tol && h < L - tol)) continue;
    hingeAt[nearestNode(xs, h)] = true;
  }
  const nHinge = hingeAt.filter(Boolean).length;

  // 自由度の番号: v_i、θ(ヒンジは左 θL と右 θR)
  const vDof: number[] = [];
  const tL: number[] = [];
  const tR: number[] = [];
  let nd = 0;
  for (let i = 0; i < nN; i++) {
    vDof.push(nd++);
    const t = nd++;
    tL.push(t);
    tR.push(hingeAt[i] ? nd++ : t);
  }

  // 支点 → 拘束する自由度
  const supAt = new Map<number, Support>();
  for (const s of model.supports) {
    if (s.kind === 'free') continue;
    if (!(s.x >= -tol && s.x <= L + tol)) return { ok: false, reason: `支点の位置 ${s.x.toFixed(0)} mm が梁の外にあります` };
    const i = nearestNode(xs, s.x);
    const prev = supAt.get(i);
    // 同じ位置に 2 つ置いたら強い方
    if (!prev || (prev.kind !== 'fixed' && s.kind === 'fixed')) supAt.set(i, s);
  }
  const fixedDof = new Set<number>();
  let nReact = 0;
  for (const [i, s] of supAt) {
    fixedDof.add(vDof[i]);
    nReact++;
    if (s.kind === 'fixed') {
      fixedDof.add(tL[i]);
      fixedDof.add(tR[i]);
      nReact++;
    }
  }
  const degree = nReact - 2 - nHinge;
  if (supAt.size === 0) return { ok: false, reason: '支点がありません。梁が落ちてしまう(不安定)ので、固定・ピン・ローラーのどれかを置いてください' };
  if (nReact - nHinge < 2) {
    return {
      ok: false,
      reason: `支点の拘束が足りません(反力の数 ${nReact} − 中間ヒンジ ${nHinge} < 2)。梁が回転してしまう(不安定)ので、支点を足すか 1 つを固定にしてください`,
    };
  }

  // 要素の荷重(節点間で 1 次式)
  const nE = nN - 1;
  const q1 = new Array<number>(nE).fill(0);
  const q2 = new Array<number>(nE).fill(0);
  const F = new Array<number>(nd).fill(0);
  const Pn = new Array<number>(nN).fill(0);
  const Cn = new Array<number>(nN).fill(0);
  for (const ld of loads) {
    if (ld.kind === 'dist') {
      const a = Math.max(Math.min(ld.a, ld.b), 0);
      const b = Math.min(Math.max(ld.a, ld.b), L);
      if (!(b - a > tol)) continue;
      const span = Math.max(ld.b, ld.a) - Math.min(ld.a, ld.b);
      const x0 = Math.min(ld.a, ld.b);
      const wA = ld.a <= ld.b ? ld.w1 : ld.w2;
      const wB = ld.a <= ld.b ? ld.w2 : ld.w1;
      const wAt = (x: number) => wA + ((wB - wA) * (x - x0)) / span;
      for (let e = 0; e < nE; e++) {
        const xm = (xs[e] + xs[e + 1]) / 2;
        if (xm < a || xm > b) continue;
        q1[e] += wAt(xs[e]);
        q2[e] += wAt(xs[e + 1]);
      }
    } else if (ld.kind === 'point') {
      if (ld.x < -tol || ld.x > L + tol) continue;
      Pn[nearestNode(xs, ld.x)] += ld.P;
    } else {
      if (ld.x < -tol || ld.x > L + tol) continue;
      Cn[nearestNode(xs, ld.x)] += ld.M;
    }
  }
  for (let i = 0; i < nN; i++) {
    F[vDof[i]] += Pn[i];
    // 集中モーメントはヒンジの節点では右側に入れる(ヒンジの位置にモーメントを置くことはまれ)
    F[tR[i]] += Cn[i];
  }

  // 全体剛性
  const K: number[][] = Array.from({ length: nd }, () => new Array<number>(nd).fill(0));
  for (let e = 0; e < nE; e++) {
    const l = xs[e + 1] - xs[e];
    const d = [vDof[e], tR[e], vDof[e + 1], tL[e + 1]];
    const c = EI / (l * l * l);
    const k = [
      [12, 6 * l, -12, 6 * l],
      [6 * l, 4 * l * l, -6 * l, 2 * l * l],
      [-12, -6 * l, 12, -6 * l],
      [6 * l, 2 * l * l, -6 * l, 4 * l * l],
    ];
    for (let r = 0; r < 4; r++) for (let s = 0; s < 4; s++) K[d[r]][d[s]] += c * k[r][s];
    // 1 次式の分布荷重の等価節点荷重(形状関数での積分)
    const a = q1[e];
    const b = q2[e];
    F[d[0]] += (l * (7 * a + 3 * b)) / 20;
    F[d[1]] += (l * l * (3 * a + 2 * b)) / 60;
    F[d[2]] += (l * (3 * a + 7 * b)) / 20;
    F[d[3]] -= (l * l * (2 * a + 3 * b)) / 60;
  }

  // 拘束しない自由度で解く(対角で正規化してからガウスの消去法。ピボットが小さければ不安定)
  const free: number[] = [];
  for (let i = 0; i < nd; i++) if (!fixedDof.has(i)) free.push(i);
  const n = free.length;
  const dvec = new Array<number>(nd).fill(0);
  if (n > 0) {
    const sc = free.map((i) => (K[i][i] > 0 ? 1 / Math.sqrt(K[i][i]) : 0));
    if (sc.some((s) => s === 0)) return { ok: false, reason: unstableReason(nHinge) };
    const A = free.map((i, r) => free.map((j, c) => K[i][j] * sc[r] * sc[c]));
    const rhs = free.map((i, r) => F[i] * sc[r]);
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
      if (Math.abs(A[piv][col]) < 1e-10) return { ok: false, reason: unstableReason(nHinge) };
      if (piv !== col) {
        [A[piv], A[col]] = [A[col], A[piv]];
        [rhs[piv], rhs[col]] = [rhs[col], rhs[piv]];
      }
      for (let r = col + 1; r < n; r++) {
        const f = A[r][col] / A[col][col];
        if (f === 0) continue;
        for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
        rhs[r] -= f * rhs[col];
      }
    }
    const y = new Array<number>(n).fill(0);
    for (let r = n - 1; r >= 0; r--) {
      let s = rhs[r];
      for (let c = r + 1; c < n; c++) s -= A[r][c] * y[c];
      y[r] = s / A[r][r];
    }
    free.forEach((i, r) => (dvec[i] = y[r] * sc[r]));
  }

  // 反力 R = K·d − F(自由度の向き = 下向き・時計回り)
  const reactF = (i: number) => {
    let s = -F[i];
    for (let j = 0; j < nd; j++) s += K[i][j] * dvec[j];
    return s;
  };
  const Rn = new Array<number>(nN).fill(0);
  const RMn = new Array<number>(nN).fill(0);
  const reactions: Reaction[] = [];
  for (const s of model.supports) {
    if (s.kind === 'free') {
      reactions.push({ x: s.x, kind: s.kind, R: 0, M: 0 });
      continue;
    }
    const i = nearestNode(xs, s.x);
    const sup = supAt.get(i)!;
    if (sup !== s) {
      reactions.push({ x: s.x, kind: s.kind, R: 0, M: 0 });
      continue;
    }
    const R = -reactF(vDof[i]);
    let M = 0;
    if (s.kind === 'fixed') M = hingeAt[i] ? reactF(tL[i]) + reactF(tR[i]) : reactF(tL[i]);
    Rn[i] = R;
    RMn[i] = M;
    reactions.push({ x: s.x, kind: s.kind, R, M });
  }

  // つり合いで Q・M を左から順に(各節点で 反力 − 集中荷重、反力モーメント + 集中モーメント)
  const els: Element[] = [];
  let Q = 0;
  let M = 0;
  for (let i = 0; i < nN; i++) {
    Q += Rn[i] - Pn[i];
    M += RMn[i] + Cn[i];
    if (i === nN - 1) break;
    const l = xs[i + 1] - xs[i];
    const a = q1[i];
    const b = q2[i];
    els.push({ x1: xs[i], len: l, q1: a, q2: b, M1: M, Q1: Q, v1: dvec[vDof[i]], t1: dvec[tR[i]] });
    M = M + Q * l - (a * l * l) / 2 - ((b - a) * l * l) / 6;
    Q = Q - ((a + b) * l) / 2;
  }
  return { ok: true, sol: { L, EI, xs, els, reactions, degree, residual: { Q, M } } };
}

function unstableReason(nHinge: number) {
  return nHinge > 0
    ? '支点と中間ヒンジの組み合わせで、梁の一部が回転・落下してしまいます(不安定な構造)。ヒンジの両側にそれぞれ支点が要ります'
    : '支点の組み合わせで梁が動いてしまいます(不安定な構造)。支点を足すか、1 つを固定にしてください';
}

/**
 * 重ね合わせ: Σ factor × 解。要素の切り方が同じ(同じ nodes で解いた)ものだけ足せる。
 * たわみは EI に反比例するので、EI を変えるときは EI を渡す(力は EI が一様なら変わらない)。
 */
export function combine(parts: { sol: Solution; f: number }[], EI?: number): Solution {
  const base = parts[0].sol;
  const EIt = EI ?? base.EI;
  const els: Element[] = base.els.map((e) => ({ ...e, q1: 0, q2: 0, M1: 0, Q1: 0, v1: 0, t1: 0 }));
  const reactions: Reaction[] = base.reactions.map((r) => ({ ...r, R: 0, M: 0 }));
  const residual = { Q: 0, M: 0 };
  for (const { sol, f } of parts) {
    if (sol.els.length !== els.length) throw new Error('combine: 要素の切り方が違う解は足せません');
    const fv = (f * sol.EI) / EIt;
    sol.els.forEach((e, k) => {
      const t = els[k];
      t.q1 += f * e.q1;
      t.q2 += f * e.q2;
      t.M1 += f * e.M1;
      t.Q1 += f * e.Q1;
      t.v1 += fv * e.v1;
      t.t1 += fv * e.t1;
    });
    sol.reactions.forEach((r, k) => {
      reactions[k].R += f * r.R;
      reactions[k].M += f * r.M;
    });
    residual.Q += f * sol.residual.Q;
    residual.M += f * sol.residual.M;
  }
  return { ...base, EI: EIt, els, reactions, residual };
}

// ─────────────────────────────────────────────────────────────────────────────
// 要素の中の値(すべて閉じた式)
// ─────────────────────────────────────────────────────────────────────────────

export const elQ = (e: Element, s: number) => e.Q1 - e.q1 * s - ((e.q2 - e.q1) * s * s) / (2 * e.len);
export const elM = (e: Element, s: number) => e.M1 + e.Q1 * s - (e.q1 * s * s) / 2 - ((e.q2 - e.q1) * s ** 3) / (6 * e.len);
export const elT = (e: Element, s: number, EI: number) =>
  e.t1 - (e.M1 * s + (e.Q1 * s * s) / 2 - (e.q1 * s ** 3) / 6 - ((e.q2 - e.q1) * s ** 4) / (24 * e.len)) / EI;
export const elV = (e: Element, s: number, EI: number) =>
  e.v1 + e.t1 * s - ((e.M1 * s * s) / 2 + (e.Q1 * s ** 3) / 6 - (e.q1 * s ** 4) / 24 - ((e.q2 - e.q1) * s ** 5) / (120 * e.len)) / EI;

export type At = { x: number; Q: number; M: number; v: number; theta: number };

/** 位置 x の値。side = 'R' はすぐ右(既定)、'L' はすぐ左(集中荷重・支点で Q が、集中モーメントで M が飛ぶ) */
export function valueAt(sol: Solution, x: number, side: 'L' | 'R' = 'R'): At {
  const els = sol.els;
  let k = 0;
  if (side === 'R') {
    k = els.length - 1;
    for (let i = 0; i < els.length; i++) if (x < els[i].x1 + els[i].len - 1e-9 * sol.L) { k = i; break; }
  } else {
    for (let i = els.length - 1; i >= 0; i--) if (x > els[i].x1 + 1e-9 * sol.L) { k = i; break; }
  }
  const e = els[k];
  const s = Math.min(Math.max(x - e.x1, 0), e.len);
  return { x, Q: elQ(e, s), M: elM(e, s), v: elV(e, s, sol.EI), theta: elT(e, s, sol.EI) };
}

const quadRoots = (a: number, b: number, c: number): number[] => {
  if (Math.abs(a) < 1e-300 || Math.abs(a) * 1e12 < Math.abs(b)) return Math.abs(b) > 0 ? [-c / b] : [];
  const D = b * b - 4 * a * c;
  if (D < 0) return [];
  const sq = Math.sqrt(D);
  const q = -0.5 * (b + Math.sign(b || 1) * sq);
  const r: number[] = [q / a];
  if (q !== 0) r.push(c / q);
  return r;
};

export type Extreme = { value: number; x: number };
export type Extremes = {
  Mpos: Extreme;
  Mneg: Extreme;
  Mabs: Extreme;
  Qabs: Extreme;
  /** 下向き最大(正)と上向き最大(負) */
  vDown: Extreme;
  vUp: Extreme;
  vAbs: Extreme;
};

/**
 * 区間 [xa, xb] の最大・最小(厳密)。
 *   M: 要素の端と Q = 0 の点(2 次式の根)
 *   Q: 要素の端と q = 0 の点
 *   v: 要素の端と θ = 0 の点(4 次式。区間を 48 に分けて符号の変わり目を二分法で詰める)
 */
export function extremesIn(sol: Solution, xa = 0, xb = sol.L): Extremes {
  const r: Extremes = {
    Mpos: { value: 0, x: xa },
    Mneg: { value: 0, x: xa },
    Mabs: { value: 0, x: xa },
    Qabs: { value: 0, x: xa },
    vDown: { value: 0, x: xa },
    vUp: { value: 0, x: xa },
    vAbs: { value: 0, x: xa },
  };
  const EI = sol.EI;
  const tolx = 1e-9 * sol.L;
  for (const e of sol.els) {
    const s0 = Math.max(xa - e.x1, 0);
    const s1 = Math.min(xb - e.x1, e.len);
    // 区間と重ならない要素、端の 1 点だけで接する要素(飛びの反対側の値を拾わないため)は見ない
    if (s1 - s0 <= tolx && xb - xa > tolx) continue;
    if (s1 < s0 - tolx) continue;
    const cand = [s0, s1];
    // Q = 0: −(q2−q1)/(2l) s² − q1 s + Q1 = 0
    for (const s of quadRoots(-(e.q2 - e.q1) / (2 * e.len), -e.q1, e.Q1)) if (s > s0 && s < s1) cand.push(s);
    for (const s of cand) {
      const m = elM(e, s);
      const x = e.x1 + s;
      if (m > r.Mpos.value) r.Mpos = { value: m, x };
      if (m < r.Mneg.value) r.Mneg = { value: m, x };
    }
    const qc = [s0, s1];
    if (e.q2 !== e.q1) {
      const s = (-e.q1 * e.len) / (e.q2 - e.q1);
      if (s > s0 && s < s1) qc.push(s);
    }
    for (const s of qc) {
      const q = elQ(e, s);
      if (Math.abs(q) > Math.abs(r.Qabs.value)) r.Qabs = { value: q, x: e.x1 + s };
    }
    const vc = [s0, s1];
    const N = 48;
    let pa = s0;
    let ta = elT(e, s0, EI);
    for (let k = 1; k <= N; k++) {
      const pb = s0 + ((s1 - s0) * k) / N;
      const tb = elT(e, pb, EI);
      if (tb === 0) vc.push(pb);
      if ((ta < 0 && tb > 0) || (ta > 0 && tb < 0)) {
        let lo = pa;
        let hi = pb;
        let tlo = ta;
        for (let it = 0; it < 60; it++) {
          const mid = (lo + hi) / 2;
          const tm = elT(e, mid, EI);
          if ((tlo < 0) === (tm < 0)) {
            lo = mid;
            tlo = tm;
          } else hi = mid;
        }
        vc.push((lo + hi) / 2);
      }
      pa = pb;
      ta = tb;
    }
    for (const s of vc) {
      const v = elV(e, s, EI);
      const x = e.x1 + s;
      if (v > r.vDown.value) r.vDown = { value: v, x };
      if (v < r.vUp.value) r.vUp = { value: v, x };
    }
  }
  r.Mabs = Math.abs(r.Mneg.value) > Math.abs(r.Mpos.value) ? r.Mneg : r.Mpos;
  r.vAbs = Math.abs(r.vUp.value) > Math.abs(r.vDown.value) ? r.vUp : r.vDown;
  return r;
}

export type Sample = { x: number; Q: number; M: number; v: number };

/** 図を描く点。全体で n 点以上。節点では左右の値を両方入れる(飛びを描くため) */
export function sampleBeam(sol: Solution, n = 400): Sample[] {
  const out: Sample[] = [];
  for (const e of sol.els) {
    const k = Math.max(2, Math.ceil((n * e.len) / sol.L));
    for (let i = 0; i <= k; i++) {
      const s = (e.len * i) / k;
      out.push({ x: e.x1 + s, Q: elQ(e, s), M: elM(e, s), v: elV(e, s, sol.EI) });
    }
  }
  return out;
}
