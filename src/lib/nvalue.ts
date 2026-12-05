/**
 * N値計算(設計ツール › 構造 › N値計算)。木造軸組の柱頭・柱脚の接合部の仕様を選ぶ。2026-12-06
 *
 * 根拠: 平成12年建設省告示第1460号 第二号ただし書の「N値計算法」
 *   平屋の柱・2階建ての2階の柱:  N = A1 × B1 − L
 *   2階建ての1階の柱:            N = A1 × B1 + A2 × B2 − L
 *     A1 = 当該柱の両側の軸組の壁倍率の差 + 筋かいの補正値
 *     A2 = 当該柱に連続する2階の柱の両側の軸組の壁倍率の差 + 筋かいの補正値
 *     B1・B2 = 出隅の柱 0.8 / その他の柱 0.5
 *     L = 平屋・2階の柱 出隅 0.4 / その他 0.6、2階建ての1階の柱 出隅 1.0 / その他 1.6
 *
 * 筋かいの補正値(片側の筋かい・たすき掛けでないもの):
 *   木材 15×90・鉄筋 φ9 = 0 / 30×90・45×90 = 柱頭側 +0.5・柱脚側 −0.5 / 90×90 = 柱頭側 +2.0・柱脚側 −2.0 / たすき掛け = 0
 *   柱の両側に筋かいが付くときは、国土交通省「2階建ての木造一戸建て住宅(軸組構法)等の確認申請・審査マニュアル」
 *   第3章 表3-14「柱に取り付く筋かいの種類と位置による補正値」(日本木造住宅産業協会の 2025 年改正対応の解説書 p.102 と同じ表)。
 *     両側とも柱頭側 = 両側の値の和 / 両側とも柱脚側 = 0
 *     一方が柱頭側・他方が柱脚側 = SPLIT_TABLE(和にならない。30×90 どうしで 0.5 など)
 *     一方が片筋かい・他方がたすき掛け = 片筋かいが柱頭側なら片筋かいの値、柱脚側なら 0 / 両側ともたすき掛け = 0
 *   2026-12-06 照合。それまでは両側の和にしていた(柱脚側どうし・柱頭と柱脚の組み合わせで違っていた)。
 *
 * 接合部の仕様と N値の上限(告示1460号 表三 (い)〜(ぬ))。
 *   上限は (財)日本住宅・木材技術センター「木造住宅の接合部の設計」の N値計算法の表。
 *   計算例(日本木造住宅産業協会の資料: N=3.0→(ち)、1.9→(と)、1.65→(へ)、0.9→(は)、−0.35→(い))で照合(2026-11-16 監査)。
 *
 * N値 1.0 は引張力 5.3 kN 相当(1.96 kN/m × 2.7 m)。
 * 壁倍率は 建築基準法施行令第46条 表1 と 昭和56年建設省告示第1100号 の代表値。
 * 面材と筋かいの併用は、N値計算では倍率を足した実際の和を使い、頭打ちにしない(旧ツールの監査済みの扱い)。
 * 壁量計算の壁倍率の上限は 2025 年 4 月施行の改正で 5 倍から 7 倍になった。頭打ちにしたいときは画面で上限を入れられる。
 * React を使わない純粋な計算だけ。画面は src/components/content/Userpage/design-tools/NValueCalc.tsx。
 */

// ---------------------------------------------------------------- 型

/** top = 平屋の柱・2階建ての2階の柱、first = 2階建ての1階の柱 */
export type FloorKind = 'top' | 'first';
export type BraceKind = 'none' | 'b15' | 'phi9' | 'b30' | 'b45' | 'b90';
/** single = 片筋かい、cross = たすき掛け */
export type BraceMode = 'single' | 'cross';
/** 片筋かいが、検討する柱のどこに取り付くか */
export type BraceAt = 'top' | 'foot';
/** 通りの区間の片筋かいの向き。up = 左下→右上、down = 左上→右下 */
export type Lean = 'up' | 'down';

/** 壁の 1 層(面材・塗り壁など)。preset が 'custom' のとき custom の値を使う */
export type Layer = { preset: string; custom: number };
export type WallSpec = { layers: Layer[]; brace: BraceKind; braceMode: BraceMode };
/** 1 本ずつのときの柱の片側 */
export type SideSpec = WallSpec & { at: BraceAt };
/** 通りの柱と柱の間の区間 */
export type SegSpec = WallSpec & { lean: Lean };
/** 壁倍率の合計の上限 */
export type CapOpt = { on: boolean; value: number };

export type Msg = { level: 'error' | 'info'; text: string };

// ---------------------------------------------------------------- 定数

/** N値 1.0 あたりの引張力(kN)。1.96 kN/m × 2.7 m */
export const TENSION_PER_N = 5.3;
/** 壁倍率の上限(壁量計算・令46条。2025 年 4 月施行の改正で 7)。N値計算では既定で頭打ちにしない */
export const WALL_CAP = 7.0;
export const DEFAULT_CAP: CapOpt = { on: false, value: WALL_CAP };
/** 同じ位置とみなす距離(mm) */
const SAME_X = 1;
const EPS = 1e-9;

export type JointSpec = { sym: string; spec: string; max: number };
/** 告示1460号 表三 (い)〜(ぬ) と N値の上限 */
export const JOINT_SPECS: JointSpec[] = [
  { sym: '(い)', spec: '短ほぞ差し・かすがい打ち', max: 0.0 },
  { sym: '(ろ)', spec: '長ほぞ差し込み栓打ち・かど金物 CP-L', max: 0.65 },
  { sym: '(は)', spec: 'かど金物 CP-T・山形プレート VP', max: 1.0 },
  { sym: '(に)', spec: '羽子板ボルト・短ざく金物(スクリュー釘なし)', max: 1.4 },
  { sym: '(ほ)', spec: '羽子板ボルト・短ざく金物(スクリュー釘あり)', max: 1.6 },
  { sym: '(へ)', spec: '引き寄せ金物 HD-B10・S-HD10(10kN)', max: 1.8 },
  { sym: '(と)', spec: '引き寄せ金物 HD-B15・S-HD15(15kN)', max: 2.8 },
  { sym: '(ち)', spec: '引き寄せ金物 HD-B20・S-HD20(20kN)', max: 3.7 },
  { sym: '(り)', spec: '引き寄せ金物 HD-B25・S-HD25(25kN)', max: 4.7 },
  { sym: '(ぬ)', spec: '引き寄せ金物 HD-B15・S-HD15 × 2 組(30kN)', max: 5.6 },
];
/** 引き寄せ金物((へ)以上)が始まる番号 */
export const HOLDDOWN_FROM = 5;

export type WallPreset = { id: string; label: string; short: string; value: number; basis: string };
/** 面材・塗り壁などの壁倍率(筋かいは BRACE_TYPES で別に選ぶ) */
export const WALL_PRESETS: WallPreset[] = [
  { id: 'none', label: 'なし', short: '', value: 0, basis: '' },
  { id: 'tsuchi', label: '土塗り壁等 0.5', short: '土壁', value: 0.5, basis: '令46条 表1' },
  { id: 'kizuri1', label: '木ずり 片面 0.5', short: '木ずり片', value: 0.5, basis: '令46条 表1' },
  { id: 'kizuri2', label: '木ずり 両面 1.0', short: '木ずり両', value: 1.0, basis: '令46条 表1' },
  { id: 'plywood', label: '構造用合板 大壁 N50@150 2.5', short: '合板', value: 2.5, basis: '昭和56年建設省告示第1100号' },
  { id: 'sgbA', label: '構造用せっこうボード A種 1.7', short: '構造GB-A', value: 1.7, basis: '昭和56年建設省告示第1100号' },
  { id: 'gb', label: 'せっこうボード 大壁 0.9', short: 'GB', value: 0.9, basis: '昭和56年建設省告示第1100号' },
  { id: 'custom', label: '自分で入れる', short: '入力', value: 0, basis: '入力値' },
];

export type BraceType = { id: BraceKind; label: string; short: string; single: number; cross: number; corr: number };
/** 筋かいの壁倍率(令46条 表1)と補正値(告示1460号) */
export const BRACE_TYPES: BraceType[] = [
  { id: 'none', label: '筋かいなし', short: '', single: 0, cross: 0, corr: 0 },
  { id: 'b15', label: '木材 15×90 以上', short: '筋15', single: 1.0, cross: 2.0, corr: 0 },
  { id: 'phi9', label: '鉄筋 φ9 以上', short: 'φ9', single: 1.0, cross: 2.0, corr: 0 },
  { id: 'b30', label: '木材 30×90 以上', short: '筋30', single: 1.5, cross: 3.0, corr: 0.5 },
  { id: 'b45', label: '木材 45×90 以上', short: '筋45', single: 2.0, cross: 4.0, corr: 0.5 },
  { id: 'b90', label: '木材 90×90 以上', short: '筋90', single: 3.0, cross: 5.0, corr: 2.0 },
];

// ---------------------------------------------------------------- 小さな道具

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** −0 を 0 にする */
const z = (v: number) => (Math.abs(v) < EPS ? 0 : v);
/** 表示用。マイナスは「−」 */
export const f2 = (v: number, d = 2) => (Number.isFinite(v) ? z(v).toFixed(d).replace('-', '−') : '—');
/** 式の中の数。マイナスはかっこで囲む */
const fx = (v: number, d = 2) => (z(v) < 0 ? `(${f2(v, d)})` : f2(v, d));
/** 補正値の表示(+0.50 / −0.50 / 0) */
export const fsign = (v: number) => (z(v) === 0 ? '0' : z(v) > 0 ? `+${f2(v)}` : f2(v));

export const wallPreset = (id: string) => WALL_PRESETS.find((p) => p.id === id) ?? WALL_PRESETS[0];
export const braceType = (id: BraceKind) => BRACE_TYPES.find((b) => b.id === id) ?? BRACE_TYPES[0];

export const emptyWall = (): WallSpec => ({ layers: [{ preset: 'none', custom: 0 }, { preset: 'none', custom: 0 }], brace: 'none', braceMode: 'single' });
export const emptySide = (): SideSpec => ({ ...emptyWall(), at: 'top' });
export const emptySeg = (): SegSpec => ({ ...emptyWall(), lean: 'up' });

let idSeq = 0;
export const newId = () => `c${Date.now().toString(36)}${(idSeq++).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

// ---------------------------------------------------------------- 壁倍率

export const layerValue = (l: Layer) => (l.preset === 'custom' ? num(l.custom) : wallPreset(l.preset).value);
export const braceMultiplier = (kind: BraceKind, mode: BraceMode) => {
  const b = braceType(kind);
  return mode === 'cross' ? b.cross : b.single;
};

export type WallValue = {
  /** 足し合わせた値 */
  raw: number;
  /** 計算に使う値(上限で頭打ち・マイナスは 0) */
  used: number;
  capped: boolean;
  negative: boolean;
  /** 内訳(例: 合板 2.5 + 筋45 片 2.0) */
  text: string;
  /** 図に書く短い名前 */
  short: string;
};

/** 1 つの軸組(柱の片側・区間)の壁倍率 */
export function wallValue(w: WallSpec | null, cap: CapOpt = DEFAULT_CAP): WallValue {
  if (!w) return { raw: 0, used: 0, capped: false, negative: false, text: '壁なし', short: '' };
  const parts: string[] = [];
  const shorts: string[] = [];
  let raw = 0;
  let negative = false;
  for (const l of w.layers) {
    if (l.preset === 'none') continue;
    const v = layerValue(l);
    if (v < 0) negative = true;
    raw += v;
    const p = wallPreset(l.preset);
    parts.push(`${l.preset === 'custom' ? '入力' : p.short} ${f2(v, 1)}`);
    shorts.push(p.short);
  }
  if (w.brace !== 'none') {
    const b = braceType(w.brace);
    const v = braceMultiplier(w.brace, w.braceMode);
    raw += v;
    parts.push(`${b.short} ${w.braceMode === 'cross' ? 'たすき' : '片'} ${f2(v, 1)}`);
    shorts.push(`${b.short}${w.braceMode === 'cross' ? 'たすき' : '片'}`);
  }
  let used = Math.max(0, raw);
  let capped = false;
  if (cap.on && Number.isFinite(cap.value) && cap.value > 0 && used > cap.value + EPS) {
    used = cap.value;
    capped = true;
  }
  const text = parts.length === 0 ? '壁なし' : parts.length === 1 ? parts[0] : `${parts.join(' + ')} = ${f2(raw, 1)}`;
  return { raw, used, capped, negative, text: capped ? `${text} → 上限 ${f2(cap.value, 1)}` : text, short: shorts.join('+') };
}

// ---------------------------------------------------------------- 筋かいの補正値

/** 片側の筋かいの補正値。たすき掛け・筋かいなしは 0 */
export function braceCorrection(kind: BraceKind, mode: BraceMode, at: BraceAt): number {
  if (kind === 'none' || mode === 'cross') return 0;
  const c = braceType(kind).corr;
  return z(at === 'top' ? c : -c);
}

/**
 * 通りの区間の片筋かいが、区間の左端・右端の柱のどこに取り付くか。
 * 左下→右上(up)は 左の柱の柱脚・右の柱の柱頭。左上→右下(down)は 左の柱の柱頭・右の柱の柱脚。
 */
export function segBraceAt(lean: Lean, end: 'left' | 'right'): BraceAt {
  if (lean === 'up') return end === 'left' ? 'foot' : 'top';
  return end === 'left' ? 'top' : 'foot';
}

/** 区間の筋かいが、その区間の左端(end = left)・右端(end = right)の柱に与える補正値 */
export const segCorrection = (s: SegSpec | null, end: 'left' | 'right') =>
  s ? braceCorrection(s.brace, s.braceMode, segBraceAt(s.lean, end)) : 0;

const hasBrace = (w: WallSpec | null) => !!w && w.brace !== 'none';

/** 柱の片側の筋かい(無ければ null) */
export type BraceSide = { kind: BraceKind; mode: BraceMode; at: BraceAt } | null;
const CORR_INDEX: Record<BraceKind, number> = { none: -1, b15: 0, phi9: 0, b30: 1, b45: 2, b90: 3 };
/**
 * 表3-14 柱の両側に片筋かいがあり、一方が柱頭側・他方が柱脚側に付くとき。行 = 柱頭側の筋かい、列 = 柱脚側の筋かい。
 * 並びは 15×90・φ9 / 30×90 / 45×90 / 90×90。
 * 柱頭 15×90 × 柱脚 90×90 の欄は審査マニュアルの印字が「2」(同じ行のほかは −0.5 なので −2.0 の誤植の可能性がある)。安全側の 2.0 を使う。
 */
export const SPLIT_TABLE: readonly (readonly number[])[] = [
  [0, -0.5, -0.5, 2.0],
  [0.5, 0.5, 0, 1.5],
  [0.5, 0.5, 0.5, 1.5],
  [2.0, 1.5, 1.5, 2.0],
];

export type PairCorr = { value: number; rule: string };
/** 柱の両側の筋かいの補正値(表3-14) */
export function pairCorrection(a: BraceSide, b: BraceSide): PairCorr {
  const sides = [a, b].filter((x): x is NonNullable<BraceSide> => !!x && x.kind !== 'none');
  if (sides.length === 0) return { value: 0, rule: '筋かいなし' };
  if (sides.length === 1) {
    const s = sides[0];
    if (s.mode === 'cross') return { value: 0, rule: '片側にたすき掛け' };
    return { value: braceCorrection(s.kind, s.mode, s.at), rule: `片側に片筋かい(${s.at === 'top' ? '柱頭側' : '柱脚側'})` };
  }
  const [p, q] = sides;
  if (p.mode === 'cross' && q.mode === 'cross') return { value: 0, rule: '両側ともたすき掛け' };
  if (p.mode === 'cross' || q.mode === 'cross') {
    const s = p.mode === 'cross' ? q : p;
    return s.at === 'top'
      ? { value: braceType(s.kind).corr, rule: '片筋かい(柱頭側)とたすき掛け' }
      : { value: 0, rule: '片筋かい(柱脚側)とたすき掛け' };
  }
  if (p.at === 'top' && q.at === 'top') return { value: z(braceType(p.kind).corr + braceType(q.kind).corr), rule: '両側とも柱頭側' };
  if (p.at === 'foot' && q.at === 'foot') return { value: 0, rule: '両側とも柱脚側' };
  const top = p.at === 'top' ? p : q;
  const foot = p.at === 'top' ? q : p;
  return { value: SPLIT_TABLE[CORR_INDEX[top.kind]][CORR_INDEX[foot.kind]], rule: '一方が柱頭側・他方が柱脚側' };
}

const sideOfWall = (w: WallSpec | null, at: BraceAt): BraceSide => (w && w.brace !== 'none' ? { kind: w.brace, mode: w.braceMode, at } : null);

// ---------------------------------------------------------------- A・N

export type AValue = {
  left: WallValue;
  right: WallValue;
  diff: number;
  corrLeft: number;
  corrRight: number;
  /** 表3-14 の補正値 */
  corrAuto: number;
  /** どの欄を使ったか */
  corrRule: string;
  /** 計算に使った補正値(手入力があればそれ) */
  corr: number;
  manual: boolean;
  /** 両側に筋かいがある(告示の両側の表で確かめる) */
  bothBraces: boolean;
  A: number;
};

/** 柱の両側の壁と補正値から A(A1 または A2)を出す */
export function aValue(left: WallSpec | null, right: WallSpec | null, atLeft: BraceAt, atRight: BraceAt, override: number | null, cap: CapOpt): AValue {
  const l = wallValue(left, cap);
  const r = wallValue(right, cap);
  const diff = Math.abs(l.used - r.used);
  const sl = sideOfWall(left, atLeft);
  const sr = sideOfWall(right, atRight);
  const corrLeft = sl ? braceCorrection(sl.kind, sl.mode, sl.at) : 0;
  const corrRight = sr ? braceCorrection(sr.kind, sr.mode, sr.at) : 0;
  const pc = pairCorrection(sl, sr);
  const corrAuto = z(pc.value);
  const manual = override !== null && Number.isFinite(override);
  const corr = manual ? (override as number) : corrAuto;
  return { left: l, right: r, diff, corrLeft: z(corrLeft), corrRight: z(corrRight), corrAuto, corrRule: pc.rule, corr, manual, bothBraces: hasBrace(left) && hasBrace(right), A: z(diff + corr) };
}

export type JointPick = { index: number; spec: JointSpec } | null;

/** N値に合う接合部の仕様。5.6 を超えると null(告示の仕様にない) */
export function pickJoint(n: number): JointPick {
  const i = JOINT_SPECS.findIndex((h) => n <= h.max + EPS);
  return i < 0 ? null : { index: i, spec: JOINT_SPECS[i] };
}

export type Margin = {
  /** 上限まであといくつ N が増えてよいか(この仕様のまま) */
  up: number | null;
  next: JointSpec | null;
  /** いくつ下がれば 1 つ下の仕様になるか */
  down: number | null;
  prev: JointSpec | null;
};

/** 今の仕様の上限・1 つ下の仕様の上限までの余裕 */
export function jointMargin(n: number): Margin {
  const p = pickJoint(n);
  if (!p) return { up: null, next: null, down: z(n - JOINT_SPECS[JOINT_SPECS.length - 1].max), prev: JOINT_SPECS[JOINT_SPECS.length - 1] };
  const i = p.index;
  return {
    up: z(p.spec.max - n),
    next: JOINT_SPECS[i + 1] ?? null,
    down: i > 0 ? z(n - JOINT_SPECS[i - 1].max) : null,
    prev: i > 0 ? JOINT_SPECS[i - 1] : null,
  };
}

export const coefB = (corner: boolean) => (corner ? 0.8 : 0.5);
export const coefL = (kind: FloorKind, corner: boolean) => (kind === 'top' ? (corner ? 0.4 : 0.6) : corner ? 1.0 : 1.6);

export type NResult = {
  kind: FloorKind;
  corner: boolean;
  A1: number;
  A2: number;
  B: number;
  L: number;
  N: number;
  /** 数字を入れた式 */
  formula: string;
  joint: JointPick;
  /** 引張力(kN)。N が 0 以下なら 0 */
  tension: number;
};

/** N値。kind = top は A2 を使わない */
export function nValue(p: { kind: FloorKind; corner: boolean; A1: number; A2?: number }): NResult {
  const B = coefB(p.corner);
  const L = coefL(p.kind, p.corner);
  const A1 = num(p.A1);
  const A2 = p.kind === 'first' ? num(p.A2) : 0;
  const N = z(p.kind === 'first' ? A1 * B + A2 * B - L : A1 * B - L);
  const formula =
    p.kind === 'first'
      ? `N = ${fx(A1)} × ${B} + ${fx(A2)} × ${B} − ${L.toFixed(1)} = ${f2(N)}`
      : `N = ${fx(A1)} × ${B} − ${L.toFixed(1)} = ${f2(N)}`;
  return { kind: p.kind, corner: p.corner, A1, A2, B, L, N, formula, joint: pickJoint(N), tension: Math.max(0, N) * TENSION_PER_N };
}

// ---------------------------------------------------------------- 1 本ずつ

export type Single = {
  kind: FloorKind;
  corner: boolean;
  /** 検討する柱の左右 */
  s1: SideSpec;
  s2: SideSpec;
  /** 2階建ての1階の柱のとき、上に連続する2階の柱の左右 */
  u1: SideSpec;
  u2: SideSpec;
  /** 補正値を手で入れたとき(null = 自動) */
  corr1: number | null;
  corr2: number | null;
};

export const defaultSingle = (): Single => ({
  kind: 'top',
  corner: true,
  s1: { ...emptySide(), layers: [{ preset: 'plywood', custom: 0 }, { preset: 'none', custom: 0 }] },
  s2: emptySide(),
  u1: emptySide(),
  u2: emptySide(),
  corr1: null,
  corr2: null,
});

export function computeSingle(s: Single, cap: CapOpt = DEFAULT_CAP) {
  const a1 = aValue(s.s1, s.s2, s.s1.at, s.s2.at, s.corr1, cap);
  const a2 = s.kind === 'first' ? aValue(s.u1, s.u2, s.u1.at, s.u2.at, s.corr2, cap) : null;
  const res = nValue({ kind: s.kind, corner: s.corner, A1: a1.A, A2: a2 ? a2.A : 0 });
  return { a1, a2, res, margin: jointMargin(res.N) };
}

const wallUsed = (w: WallSpec) => w.layers.some((l) => l.preset !== 'none') || w.brace !== 'none';

export function validateSingle(s: Single, cap: CapOpt = DEFAULT_CAP): Msg[] {
  const out: Msg[] = [];
  const sides: [string, SideSpec][] = [
    ['この柱の左側', s.s1],
    ['この柱の右側', s.s2],
  ];
  if (s.kind === 'first') sides.push(['2階の柱の左側', s.u1], ['2階の柱の右側', s.u2]);
  for (const [name, w] of sides) {
    const v = wallValue(w, cap);
    if (v.negative) out.push({ level: 'error', text: `${name}: 壁倍率がマイナスです。0 以上を入れてください(計算では 0 にしています)。` });
    if (v.capped) out.push({ level: 'info', text: `${name}: 合計 ${f2(v.raw, 1)} は上限 ${f2(cap.value, 1)} で頭打ちにしています。` });
  }
  if (s.kind === 'top' && (wallUsed(s.u1) || wallUsed(s.u2))) {
    out.push({ level: 'info', text: '「平屋の柱・2階建ての2階の柱」を選んでいるので、2階の柱の入力は計算に使っていません。' });
  }
  if (s.corr1 !== null && !Number.isFinite(s.corr1)) out.push({ level: 'error', text: '補正値の手入力が数字になっていません。' });
  return out;
}

// ---------------------------------------------------------------- 通りでまとめて

export type LineCol = { id: string; x: number; corner: boolean; corr: number | null };
/** segs[i] は cols[i] と cols[i + 1] の間 */
export type Storey = { cols: LineCol[]; segs: SegSpec[] };
export type Line = { name: string; twoStorey: boolean; f1: Storey; f2: Storey };

export type LineRow = {
  floor: 1 | 2;
  /** 0 始まり */
  idx: number;
  col: LineCol;
  a: AValue;
  /** 1階の柱: 上に連続する2階の柱(あれば) */
  aboveId: string | null;
  /** 2階の柱: 真下に1階の柱があるか */
  belowId: string | null;
  res: NResult;
};

const segAt = (st: Storey, i: number): SegSpec | null => (i >= 0 && i < st.segs.length ? st.segs[i] : null);

function storeyA(st: Storey, cap: CapOpt): AValue[] {
  return st.cols.map((c, i) => {
    const left = i > 0 ? segAt(st, i - 1) : null;
    const right = i < st.cols.length - 1 ? segAt(st, i) : null;
    // 左の区間ではこの柱は右端、右の区間では左端
    return aValue(left, right, left ? segBraceAt(left.lean, 'right') : 'top', right ? segBraceAt(right.lean, 'left') : 'top', c.corr, cap);
  });
}

const findAt = (st: Storey, x: number) => st.cols.find((c) => Math.abs(c.x - x) < SAME_X) ?? null;

/** 通りのすべての柱の N値。2階 → 1階の順 */
export function computeLine(line: Line, cap: CapOpt = DEFAULT_CAP): { f1: LineRow[]; f2: LineRow[] } {
  const two = line.twoStorey;
  const a2s = two ? storeyA(line.f2, cap) : [];
  const f2: LineRow[] = two
    ? line.f2.cols.map((c, i) => {
        const below = findAt(line.f1, c.x);
        return { floor: 2, idx: i, col: c, a: a2s[i], aboveId: null, belowId: below ? below.id : null, res: nValue({ kind: 'top', corner: c.corner, A1: a2s[i].A }) };
      })
    : [];
  const a1s = storeyA(line.f1, cap);
  const f1: LineRow[] = line.f1.cols.map((c, i) => {
    const up = two ? line.f2.cols.findIndex((u) => Math.abs(u.x - c.x) < SAME_X) : -1;
    const A2 = up >= 0 ? a2s[up].A : 0;
    return {
      floor: 1,
      idx: i,
      col: c,
      a: a1s[i],
      aboveId: up >= 0 ? line.f2.cols[up].id : null,
      belowId: null,
      res: nValue({ kind: two ? 'first' : 'top', corner: c.corner, A1: a1s[i].A, A2 }),
    };
  });
  return { f1, f2 };
}

export function validateLine(line: Line, cap: CapOpt = DEFAULT_CAP): Msg[] {
  const out: Msg[] = [];
  const check = (st: Storey, fl: string) => {
    if (st.cols.length < 2) out.push({ level: 'error', text: `${fl}: 柱が 2 本より少なくなっています。` });
    if (st.segs.length !== Math.max(0, st.cols.length - 1)) out.push({ level: 'error', text: `${fl}: 柱と区間の数が合っていません。テンプレートから作り直してください。` });
    st.cols.forEach((c, i) => {
      if (!Number.isFinite(c.x)) out.push({ level: 'error', text: `${fl} 柱${i + 1}: 位置が数字になっていません。` });
      else if (c.x < 0) out.push({ level: 'error', text: `${fl} 柱${i + 1}: 位置がマイナスです。` });
      if (i > 0 && c.x <= st.cols[i - 1].x) out.push({ level: 'error', text: `${fl} 柱${i + 1}: 位置が 1 つ前の柱と同じか手前です。左から順に大きくしてください。` });
    });
    st.segs.forEach((s, i) => {
      const v = wallValue(s, cap);
      const name = `${fl} 柱${i + 1}–柱${i + 2}`;
      if (v.negative) out.push({ level: 'error', text: `${name}: 壁倍率がマイナスです。0 以上を入れてください(計算では 0 にしています)。` });
      if (v.capped) out.push({ level: 'info', text: `${name}: 合計 ${f2(v.raw, 1)} は上限 ${f2(cap.value, 1)} で頭打ちにしています。` });
    });
  };
  check(line.f1, '1階');
  if (line.twoStorey) {
    check(line.f2, '2階');
    line.f2.cols.forEach((c, i) => {
      if (!findAt(line.f1, c.x))
        out.push({ level: 'info', text: `2階 柱${i + 1}(${Math.round(c.x).toLocaleString('ja-JP')}): 真下に1階の柱がありません。この柱の N値は2階の式で出しています。梁で受けるときの引抜きの扱いは解説書で確かめてください。` });
    });
    const e1 = line.f1.cols.length ? line.f1.cols[line.f1.cols.length - 1].x : 0;
    const e2 = line.f2.cols.length ? line.f2.cols[line.f2.cols.length - 1].x : 0;
    if (e2 > e1 + SAME_X) out.push({ level: 'info', text: '2階の通りが1階より長くなっています(オーバーハング)。張り出した部分の柱は解説書で確かめてください。' });
  } else if (line.f2.segs.some(wallUsed)) {
    out.push({ level: 'info', text: '平屋にしているので、2階の入力は残したまま計算に使っていません。' });
  }
  return out;
}

/** 位置 x に柱を足す。間の区間は元の区間を 2 つに分ける(壁・筋かいはそのまま写す) */
export function insertColumn(st: Storey, x: number): Storey {
  if (!Number.isFinite(x) || findAt(st, x)) return st;
  const col: LineCol = { id: newId(), x, corner: false, corr: null };
  const cols = st.cols.slice();
  const segs = st.segs.map((s) => ({ ...s, layers: s.layers.map((l) => ({ ...l })) }));
  if (cols.length === 0) return { cols: [col], segs: [] };
  if (x < cols[0].x) {
    cols.unshift(col);
    segs.unshift(emptySeg());
    return { cols, segs };
  }
  if (x > cols[cols.length - 1].x) {
    cols.push(col);
    segs.push(emptySeg());
    return { cols, segs };
  }
  const i = cols.findIndex((c) => c.x > x); // 新しい柱は i 番目に入る
  cols.splice(i, 0, col);
  const base = segs[i - 1] ?? emptySeg();
  segs.splice(i - 1, 1, { ...base, layers: base.layers.map((l) => ({ ...l })) }, { ...base, layers: base.layers.map((l) => ({ ...l })) });
  return { cols, segs };
}

/** 柱を外す。間の柱なら左の区間を残して 1 つにまとめる。2 本は残す */
export function removeColumn(st: Storey, idx: number): Storey {
  if (st.cols.length <= 2 || idx < 0 || idx >= st.cols.length) return st;
  const cols = st.cols.slice();
  const segs = st.segs.slice();
  const wasCorner = cols[idx].corner;
  cols.splice(idx, 1);
  if (idx === 0) {
    segs.splice(0, 1);
    if (wasCorner) cols[0] = { ...cols[0], corner: true };
  } else if (idx === st.cols.length - 1) {
    segs.splice(segs.length - 1, 1);
    if (wasCorner) cols[cols.length - 1] = { ...cols[cols.length - 1], corner: true };
  } else segs.splice(idx, 1);
  return { cols, segs };
}

/** 右端に 1 本足す。右端の出隅の印は新しい右端へ移す */
export function appendColumn(st: Storey, step: number): Storey {
  const last = st.cols[st.cols.length - 1];
  const x = (last ? last.x : 0) + (step > 0 ? step : 910);
  const cols = st.cols.slice();
  if (last && last.corner) cols[cols.length - 1] = { ...last, corner: false };
  cols.push({ id: newId(), x, corner: !!last?.corner, corr: null });
  return { cols, segs: [...st.segs, emptySeg()] };
}

// ---------------------------------------------------------------- テンプレート

const L1 = (preset: string): Layer[] => [{ preset, custom: 0 }, { preset: 'none', custom: 0 }];
const seg = (preset: string, brace: BraceKind = 'none', braceMode: BraceMode = 'single', lean: Lean = 'up'): SegSpec => ({ layers: L1(preset), brace, braceMode, lean });
function storey(xs: number[], segs: SegSpec[]): Storey {
  return { cols: xs.map((x, i) => ({ id: newId(), x, corner: i === 0 || i === xs.length - 1, corr: null })), segs };
}

export const LINE_TEMPLATES: { id: string; label: string }[] = [
  { id: 'example', label: '例: 2階建ての外壁の通り(7,280)' },
  { id: 'm4-2', label: '910 モジュール 4 スパン(2階建て・合板)' },
  { id: 'm4-1', label: '910 モジュール 4 スパン(平屋・合板)' },
  { id: 'm8-2', label: '910 モジュール 8 スパン(2階建て・壁なし)' },
  { id: 'blank', label: '柱 2 本だけ(平屋)' },
];

export function makeTemplate(id: string, module = 910): Line {
  const m = module > 0 ? module : 910;
  const at = (ks: number[]) => ks.map((k) => k * m);
  if (id === 'm4-2' || id === 'm4-1') {
    const xs = at([0, 1, 2, 3, 4]);
    const p = () => [0, 1, 2, 3].map(() => seg('plywood'));
    return { name: 'X1 通り', twoStorey: id === 'm4-2', f1: storey(xs, p()), f2: storey(xs, p()) };
  }
  if (id === 'm8-2') {
    const xs = at([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const e = () => xs.slice(1).map(() => seg('none'));
    return { name: 'X1 通り', twoStorey: true, f1: storey(xs, e()), f2: storey(xs, e()) };
  }
  if (id === 'blank') {
    const xs = at([0, 2]);
    return { name: 'X1 通り', twoStorey: false, f1: storey(xs, [seg('none')]), f2: storey(xs, [seg('none')]) };
  }
  // 例: 間口 7,280(910 × 8)の 2 階建ての外壁。窓・玄関で壁が切れる
  const xs = at([0, 2, 3, 5, 6, 8]);
  return {
    name: 'X1 通り',
    twoStorey: true,
    f1: storey(xs, [
      seg('plywood', 'b45', 'single', 'up'), // 合板 + 筋かい 45×90 片(左下→右上)
      seg('none'), // 窓
      seg('plywood'),
      seg('none'), // 玄関
      seg('plywood', 'b45', 'single', 'down'), // 合板 + 筋かい 45×90 片(左上→右下)
    ]),
    f2: storey(xs, [seg('plywood'), seg('none'), seg('none', 'b45', 'cross'), seg('none'), seg('plywood')]),
  };
}

// ---------------------------------------------------------------- CSV

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** 結果の表を CSV に(UTF-8・BOM 付き。Excel で日本語が化けない) */
export function rowsToCsv(lineName: string, rows: LineRow[]): string {
  const head = ['通り', '階', '柱', '位置(mm)', '出隅', '左の壁倍率', '右の壁倍率', '差', '補正値', '補正値の手入力', 'A1', 'A2', 'B', 'L', 'N値', '仕様', '接合部', '引張力(kN)', '式'];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        lineName,
        `${r.floor}階`,
        `柱${r.idx + 1}`,
        Math.round(r.col.x),
        r.col.corner ? '出隅' : '',
        r.a.left.used.toFixed(2),
        r.a.right.used.toFixed(2),
        r.a.diff.toFixed(2),
        z(r.a.corr).toFixed(2),
        r.a.manual ? '手入力' : '',
        r.res.A1.toFixed(2),
        r.res.kind === 'first' ? r.res.A2.toFixed(2) : '',
        r.res.B,
        r.res.L,
        r.res.N.toFixed(2),
        r.res.joint ? r.res.joint.spec.sym : '仕様外',
        r.res.joint ? r.res.joint.spec.spec : 'N > 5.6 は告示の仕様にない(構造計算で金物を決める)',
        r.res.tension.toFixed(1),
        r.res.formula.replace(/−/g, '-'),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- 保存データの読み戻し

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const BRACE_IDS = BRACE_TYPES.map((b) => b.id) as string[];
const PRESET_IDS = WALL_PRESETS.map((p) => p.id);

function cleanWall(v: unknown): WallSpec {
  if (!isObj(v)) return emptyWall();
  const layers = Array.isArray(v.layers)
    ? v.layers.slice(0, 2).map((l) => (isObj(l) && typeof l.preset === 'string' && PRESET_IDS.includes(l.preset) ? { preset: l.preset, custom: num(l.custom) } : { preset: 'none', custom: 0 }))
    : [];
  while (layers.length < 2) layers.push({ preset: 'none', custom: 0 });
  return {
    layers,
    brace: typeof v.brace === 'string' && BRACE_IDS.includes(v.brace) ? (v.brace as BraceKind) : 'none',
    braceMode: v.braceMode === 'cross' ? 'cross' : 'single',
  };
}
const cleanSide = (v: unknown): SideSpec => ({ ...cleanWall(v), at: isObj(v) && v.at === 'foot' ? 'foot' : 'top' });
const cleanSeg = (v: unknown): SegSpec => ({ ...cleanWall(v), lean: isObj(v) && v.lean === 'down' ? 'down' : 'up' });
const cleanCorr = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function cleanStorey(v: unknown): Storey | null {
  if (!isObj(v) || !Array.isArray(v.cols) || !Array.isArray(v.segs)) return null;
  const cols: LineCol[] = v.cols.filter(isObj).map((c) => ({ id: typeof c.id === 'string' ? c.id : newId(), x: num(c.x), corner: c.corner === true, corr: cleanCorr(c.corr) }));
  if (cols.length < 2) return null;
  const rawSegs: unknown[] = Array.isArray(v.segs) ? v.segs : [];
  const segs = cols.slice(1).map((_, i) => cleanSeg(rawSegs[i]));
  return { cols, segs };
}

/** localStorage から読んだものを Line に。形が崩れていれば null */
export function sanitizeLine(v: unknown): Line | null {
  if (!isObj(v)) return null;
  const f1 = cleanStorey(v.f1);
  const f2 = cleanStorey(v.f2);
  if (!f1 || !f2) return null;
  return { name: typeof v.name === 'string' ? v.name.slice(0, 40) : 'X1 通り', twoStorey: v.twoStorey !== false, f1, f2 };
}

export function sanitizeSingle(v: unknown): Single | null {
  if (!isObj(v)) return null;
  return {
    kind: v.kind === 'first' ? 'first' : 'top',
    corner: v.corner !== false,
    s1: cleanSide(v.s1),
    s2: cleanSide(v.s2),
    u1: cleanSide(v.u1),
    u2: cleanSide(v.u2),
    corr1: cleanCorr(v.corr1),
    corr2: cleanCorr(v.corr2),
  };
}
