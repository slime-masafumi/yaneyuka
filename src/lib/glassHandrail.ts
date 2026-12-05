/**
 * ガラス手すりの強度検討(設計ツール › 意匠設計 › 手すり強度 › ガラス)。2026-12-06
 *
 * 2 つの形を見る。
 *   自立型(下端をアルミの枠・金物で固定し、上を自由にした片持ちのガラス)
 *     笠木の高さの水平線荷重 w(N/m)を、固定部から荷重点までの高さ h の片持ち板で受ける。幅 1 mm あたり
 *       M = w/1000 × h、σ = 6M / t²、δ = 4 (ws/1000) h³ / (E t³)(片持ち梁 δ = Ph³/3EI、I = t³/12)
 *     風圧 q(N/m²)を受けるとき(屋外): M = q/10⁶ × h² / 2
 *     最大の応力は固定部の上端に沿って幅いっぱいに出て、ガラスの切り口(縦の辺)に達するので、既定は「エッジ」の許容応力で比べる
 *   はめ込み型(支柱・笠木・下桟の間にガラスをはめる)。手すりの線荷重は笠木と支柱が受ける(金属の検討で見る)。
 *     ガラスは面に掛かる荷重(風圧など)を、2 辺支持(フリー辺あり)か 4 辺支持の板で受ける
 *       σ = β q a² / t²、δ = α q a⁴ / (E t³)(NSG 技術資料 5-3 の ① 四辺単純支持・④ 二辺単純支持 等分布荷重の式と β・α 表)
 *       4 辺支持は面中央 σc を「面内」、2 辺支持はフリー辺中央 σe を「エッジ」の許容応力と比べる(同資料)
 *
 * ガラスの値(一次資料で確認、2026-12-06):
 *   日本板硝子(NSG)「ガラス建材総合カタログ 技術資料編」5-3 板ガラスの強度と強度設計
 *     表 3 各種板ガラスの短期・長期許容応力(N/mm²)
 *       フロート 8mm 以下 短期 面内 24.5・エッジ 17.7 / 長期 9.8・6.9
 *                8 超 12 以下 22.1・17.7 / 8.8・6.9、12 超 20 以下 19.6・17.7 / 7.8・6.9、20 超 18.6・17.7 / 7.4・6.9
 *       強化ガラス(水平強化)短期 88.3・79.4 / 長期 73.5・68.6
 *       倍強度ガラス 短期 44.1・35.3 / 長期 29.4・24.5
 *     6 合わせガラス: 等価な単板の厚さ t = 0.866T − 0.268(T = 中間膜を除く合計板厚)で応力・たわみを計算する。
 *       適用は中間膜が PVB(または同等)、極端に高温でないこと。範囲外は各板の荷重分担で計算する。
 *       許容応力は「合計板厚と同じ厚さのフロートの値」と「構成する各板の値」の最も低い値。
 *       強化・倍強度だけで構成するときは、構成する板の低い方の値。
 *     ヤング率 7.16×10⁴ N/mm²、ポアソン比 0.23
 *   人が押す荷重・風圧は短期の荷重なので、短期の許容応力で比べる(同資料 表 2: 短期 = 風荷重など短期間の荷重)。
 *
 * 荷重は金属の手すりと同じ(BLS SR:2026 表−6・表−7、アルミ手摺工業会ガイドライン。src/lib/handrail.ts)。
 * たわみの限度は、自立型はガラスが支柱の役をするので BL の支柱と同じ h/50(295 N/m 時)を目安に当てる。
 * はめ込み型のたわみの限度は資料に数値がないので、ガラス厚計算と同じ 1/200 を既定にして変えられるようにする。
 *
 * 見ていないもの: 固定部の金物・アンカーの耐力(メーカーの許容荷重表で確認)、穴あけボルト止めの孔まわりの応力
 * (AGC は枠を使わない一辺支持は FEM 等で確認するよう求めている)、衝撃(人の衝突)、熱割れ、強化ガラスの自然破損、破損後の残存性能。
 */

export type GlassKind = 'tempered' | 'heat' | 'float';
export type Site = 'inPlane' | 'edge';
export type Interlayer = 'pvb' | 'none';

export const GLASS_KIND_LABEL: Record<GlassKind, string> = {
  tempered: '強化ガラス',
  heat: '倍強度ガラス',
  float: 'フロート板ガラス',
};

export const E_GLASS = 71600;

/** 短期・長期の許容応力(NSG 技術資料 5-3 表 3) */
export function glassAllowable(kind: GlassKind, t: number, site: Site, term: 'short' | 'long' = 'short'): number {
  if (kind === 'tempered') return term === 'short' ? (site === 'edge' ? 79.4 : 88.3) : site === 'edge' ? 68.6 : 73.5;
  if (kind === 'heat') return term === 'short' ? (site === 'edge' ? 35.3 : 44.1) : site === 'edge' ? 24.5 : 29.4;
  if (site === 'edge') return term === 'short' ? 17.7 : 6.9;
  if (term === 'short') return t <= 8 ? 24.5 : t <= 12 ? 22.1 : t <= 20 ? 19.6 : 18.6;
  return t <= 8 ? 9.8 : t <= 12 ? 8.8 : t <= 20 ? 7.8 : 7.4;
}

export type Ply = { kind: GlassKind; t: number };
export type Composition = { plies: Ply[]; interlayer: Interlayer };

export const compLabel = (c: Composition) => {
  if (c.plies.length === 1) return `${GLASS_KIND_LABEL[c.plies[0].kind]} ${c.plies[0].t}mm`;
  const same = c.plies.every((p) => p.kind === c.plies[0].kind);
  const head = same ? `${c.plies[0].kind === 'tempered' ? '強化' : c.plies[0].kind === 'heat' ? '倍強度' : 'フロート'}合わせ` : '合わせ';
  return `${head} ${c.plies.map((p) => (same ? `${p.t}` : `${p.kind === 'tempered' ? 'T' : p.kind === 'heat' ? 'HS' : 'FL'}${p.t}`)).join('+')}mm${c.interlayer === 'none' ? '(荷重分担)' : ''}`;
};

/**
 * 応力の出方。曲げ M(幅 1 mm あたり N·mm/mm)を掛けると各板の応力になる係数 k と、その板の許容応力 fa。
 * 合わせ(PVB): 等価板厚 te の単板として 1 本(k = 6/te²、fa = 合わせの許容応力)
 * 合わせ(荷重分担): 板ごとに k_i = 6 t_i / Σt³(曲げを板の剛さ t³ に比例して分け合う)、fa_i = その板の値
 */
export type Behaviour = {
  rows: { label: string; k: number; fa: number }[];
  /** 曲げ剛さに効く厚さの 3 乗(たわみ δ ∝ 1 / t3) */
  t3: number;
  /** 等価板厚(説明用) */
  te: number;
  /** 合計板厚 */
  T: number;
  formula: string;
};

export function behaviour(c: Composition, site: Site, term: 'short' | 'long' = 'short'): Behaviour | null {
  const plies = c.plies.filter((p) => p.t > 0);
  if (!plies.length) return null;
  const T = plies.reduce((s, p) => s + p.t, 0);
  if (plies.length === 1) {
    const t = plies[0].t;
    return { rows: [{ label: '単板', k: 6 / (t * t), fa: glassAllowable(plies[0].kind, t, site, term) }], t3: t ** 3, te: t, T, formula: `σ = 6M / t²(t = ${t})` };
  }
  if (c.interlayer === 'pvb') {
    const te = 0.866 * T - 0.268;
    if (!(te > 0)) return null;
    const plyFa = plies.map((p) => glassAllowable(p.kind, p.t, site, term));
    const onlyStrong = plies.every((p) => p.kind !== 'float');
    const fa = onlyStrong ? Math.min(...plyFa) : Math.min(glassAllowable('float', T, site, term), ...plyFa);
    return { rows: [{ label: '合わせ(等価単板)', k: 6 / (te * te), fa }], t3: te ** 3, te, T, formula: `te = 0.866T − 0.268 = 0.866×${T} − 0.268 = ${te.toFixed(2)}、σ = 6M / te²` };
  }
  const t3 = plies.reduce((s, p) => s + p.t ** 3, 0);
  return {
    rows: plies.map((p, i) => ({ label: `${i + 1} 枚目 ${p.t}mm`, k: (6 * p.t) / t3, fa: glassAllowable(p.kind, p.t, site, term) })),
    t3,
    te: Math.cbrt(t3),
    T,
    formula: `σi = 6M ti / Σt³(Σt³ = ${Math.round(t3)})`,
  };
}

/** 各板の検定比の最大(M = 幅 1 mm あたりの曲げ) */
const stressRatio = (b: Behaviour, M: number) =>
  b.rows.reduce((a, r) => {
    const s = r.k * M;
    const ratio = s / r.fa;
    return ratio > a.ratio ? { sigma: s, fa: r.fa, ratio, label: r.label } : a;
  }, { sigma: 0, fa: 1, ratio: -1, label: '' });

// ─────────────────────────────────────────────────────────────────────────────
// 自立型(片持ち)
// ─────────────────────────────────────────────────────────────────────────────

export type Check = { key: string; label: string; value: number; limit: number; unit: string; ratio: number; formula: string };

export type CantileverIn = {
  /** 固定部の上端から荷重点(ガラス上端・笠木)までの高さ h(mm) */
  h: number;
  /** 水平荷重 w(N/m)と、たわみを見る荷重 ws(N/m) */
  w: number;
  ws: number;
  /** 風圧 q(N/m²)。0 = 見ない。風を受けるガラスの高さ(固定部より上)hw(mm) */
  q: number;
  hw: number;
  /** ガラス 1 枚の幅 B(mm)。固定部の M・Q を 1 枚あたりにするのと、集中荷重の有効幅に使う */
  B: number;
  /** 上端の集中荷重 P(N)。0 = 見ない。onEdge = ガラスの端(縦の辺の上)に掛かる */
  P: number;
  onEdge: boolean;
  comp: Composition;
  site: Site;
  /** たわみの限度 h / defl */
  defl: number;
};

export type CantileverOut = {
  checks: Check[];
  worst: Check;
  /** 固定部の幅 1 m あたりの曲げ(kN·m/m)・せん断(kN/m)と、1 枚あたり */
  Mm: number;
  Qm: number;
  Mpanel: number;
  Qpanel: number;
  b: Behaviour;
  /** 集中荷重の有効幅(mm) */
  bEff: number | null;
};

export function checkCantilever(v: CantileverIn): CantileverOut | null {
  const b = behaviour(v.comp, v.site);
  if (!b || !(v.h > 0)) return null;
  const checks: Check[] = [];
  const Mline = (v.w / 1000) * v.h; // N·mm/mm
  const s1 = stressRatio(b, Mline);
  checks.push({ key: 'line-s', label: '人が押す荷重のガラスの曲げ応力度', value: s1.sigma, limit: s1.fa, unit: 'N/mm²', ratio: s1.ratio, formula: `M = w·h = ${v.w}/1000 × ${v.h}、${b.formula}${b.rows.length > 1 ? `(${s1.label} が厳しい)` : ''}` });
  const d1 = (4 * (v.ws / 1000) * v.h ** 3) / (E_GLASS * b.t3);
  checks.push({ key: 'line-d', label: `ガラス上端のたわみ(${v.ws} N/m 時)`, value: d1, limit: v.h / v.defl, unit: 'mm', ratio: d1 / (v.h / v.defl), formula: `δ = 4 ws h³ / (E t³) ≦ h/${v.defl}` });
  let bEff: number | null = null;
  if (v.P > 0) {
    // 集中荷重は固定部まで 45° で広がるとみる目安: 中ほど 2h、端 h(どちらもガラスの幅まで)
    bEff = Math.min(v.B > 0 ? v.B : Infinity, v.onEdge ? v.h : 2 * v.h);
    const Mp = (v.P * v.h) / bEff;
    const s2 = stressRatio(b, Mp);
    checks.push({ key: 'point-s', label: `上端の集中荷重 ${v.P} N(${v.onEdge ? 'ガラスの端' : '中ほど'})`, value: s2.sigma, limit: s2.fa, unit: 'N/mm²', ratio: s2.ratio, formula: `M = P·h / b有効、b有効 = ${Math.round(bEff)}mm(45° の広がりの目安)` });
  }
  if (v.q > 0 && v.hw > 0) {
    const Mw = ((v.q / 1e6) * v.hw * v.hw) / 2;
    const s3 = stressRatio(b, Mw);
    checks.push({ key: 'wind-s', label: `風圧 ${v.q} N/m² のガラスの曲げ応力度`, value: s3.sigma, limit: s3.fa, unit: 'N/mm²', ratio: s3.ratio, formula: `M = q·hw² / 2 = ${v.q}/10⁶ × ${v.hw}² / 2` });
    const d3 = ((v.q / 1e6) * v.hw ** 4 * 1.5) / (E_GLASS * b.t3);
    checks.push({ key: 'wind-d', label: '風圧時のガラス上端のたわみ', value: d3, limit: v.hw / v.defl, unit: 'mm', ratio: d3 / (v.hw / v.defl), formula: `δ = q hw⁴ / 8EI = 1.5 q hw⁴ / (E t³)` });
  }
  const worst = checks.reduce((a, c) => (c.ratio > a.ratio ? c : a), checks[0]);
  const Mmax = Math.max(Mline, v.q > 0 ? ((v.q / 1e6) * v.hw * v.hw) / 2 : 0); // N·mm/mm
  const Qmax = Math.max(v.w / 1000, v.q > 0 ? (v.q / 1e6) * v.hw : 0); // N/mm
  return {
    checks,
    worst,
    Mm: Mmax / 1000, // N·mm/mm = kN·m/m ÷ 1000 → kN·m/m
    Qm: Qmax, // N/mm = kN/m
    Mpanel: v.B > 0 ? (Mmax * v.B) / 1e6 : 0, // kN·m
    Qpanel: v.B > 0 ? (Qmax * v.B) / 1000 : 0, // kN
    b,
    bEff,
  };
}

/** 自立型の逆算: 高さの上限(mm) */
export function cantileverMaxHeight(v: Omit<CantileverIn, 'h'>): { value: number; by: string; all: { value: number; by: string }[] } | null {
  const b = behaviour(v.comp, v.site);
  if (!b) return null;
  const kfa = Math.min(...b.rows.map((r) => r.fa / r.k)); // 許容される M(N·mm/mm)
  const all = [
    { value: kfa / (v.w / 1000), by: '人が押す荷重の曲げ応力度' },
    // 4 ws h³ / (E t3) ≦ h/defl → h ≦ √(E t3 / (4 ws defl))
    { value: Math.sqrt((E_GLASS * b.t3) / (4 * (v.ws / 1000) * v.defl)), by: `たわみ h/${v.defl}` },
  ];
  if (v.P > 0) {
    // M = P h / b有効。端: b = h → M = P(h によらない)、中ほど: b = 2h → M = P/2。幅で頭打ちのときは h に比例
    const Mp = v.onEdge ? v.P : v.P / 2;
    if (Mp > kfa) all.push({ value: 0, by: '集中荷重(高さを下げても変わらない)' });
  }
  const ok = all.filter((x) => Number.isFinite(x.value));
  const min = ok.reduce((a, c) => (c.value < a.value ? c : a), ok[0]);
  return { ...min, all };
}

/** 自立型の逆算: 耐えられる水平荷重(N/m、強さだけ) */
export function cantileverMaxLoad(v: Omit<CantileverIn, 'w'>): number | null {
  const b = behaviour(v.comp, v.site);
  if (!b || !(v.h > 0)) return null;
  const kfa = Math.min(...b.rows.map((r) => r.fa / r.k));
  return (1000 * kfa) / v.h;
}

// ─────────────────────────────────────────────────────────────────────────────
// はめ込み型(2 辺・4 辺支持の板)
// ─────────────────────────────────────────────────────────────────────────────

export type InfillSupport = 'four' | 'two-posts' | 'two-rails';

type BA = [number, number, number];
/** NSG 技術資料 5-3 ① 四辺単純支持 等分布荷重(b/a、β、α)。a は短辺 */
const FOUR: BA[] = [
  [1.0, 0.272, 0.047], [1.2, 0.362, 0.065], [1.5, 0.476, 0.088], [2.0, 0.603, 0.116], [3.0, 0.711, 0.139], [4.0, 0.74, 0.146], [5.0, 0.748, 0.148],
];
/** 同 ④ 二辺単純支持 等分布荷重(b/a、β、α)。a はフリー辺(支持辺の間隔)、b は支持辺の長さ */
const TWO: BA[] = [
  [0.5, 0.765, 0.16], [1.0, 0.782, 0.163], [2.0, 0.791, 0.165], [1e6, 0.791, 0.165],
];
function lookup(tab: BA[], r: number): { beta: number; alpha: number } {
  if (r <= tab[0][0]) return { beta: tab[0][1], alpha: tab[0][2] };
  for (let i = 0; i < tab.length - 1; i++) {
    const [r0, b0, a0] = tab[i];
    const [r1, b1, a1] = tab[i + 1];
    if (r <= r1) {
      const t = (r - r0) / (r1 - r0);
      return { beta: b0 + t * (b1 - b0), alpha: a0 + t * (a1 - a0) };
    }
  }
  const l = tab[tab.length - 1];
  return { beta: l[1], alpha: l[2] };
}

export type InfillIn = {
  /** ガラスの幅(支柱の間)W・高さ Hg(mm) */
  W: number;
  Hg: number;
  support: InfillSupport;
  /** 面荷重 q(N/m²) */
  q: number;
  comp: Composition;
  /** たわみの限度 a / defl */
  defl: number;
};

export function checkInfill(v: InfillIn) {
  if (!(v.W > 0 && v.Hg > 0 && v.q > 0)) return null;
  const four = v.support === 'four';
  const site: Site = four ? 'inPlane' : 'edge';
  const b = behaviour(v.comp, site);
  if (!b) return null;
  // 4 辺: a = 短辺。2 辺(支柱で左右を支持): フリー辺 = 上下の辺(長さ W)、a = W、b = Hg。2 辺(上下の桟で支持): a = Hg、b = W
  const a = four ? Math.min(v.W, v.Hg) : v.support === 'two-posts' ? v.W : v.Hg;
  const bb = four ? Math.max(v.W, v.Hg) : v.support === 'two-posts' ? v.Hg : v.W;
  const { beta, alpha } = lookup(four ? FOUR : TWO, bb / a);
  const qq = v.q / 1e6; // N/mm²
  // σ = β q a² / t² を、6M/t² の形にそろえる: M相当 = β q a² / 6
  const Meq = (beta * qq * a * a) / 6;
  const s = stressRatio(b, Meq);
  const d = (alpha * qq * a ** 4) / (E_GLASS * b.t3);
  const checks: Check[] = [
    { key: 'inf-s', label: `ガラスの曲げ応力度(${four ? '面中央・面内' : 'フリー辺の中央・エッジ'})`, value: s.sigma, limit: s.fa, unit: 'N/mm²', ratio: s.ratio, formula: `σ = β q a² / t²、β = ${beta.toFixed(3)}(b/a = ${(bb / a).toFixed(2)})、a = ${Math.round(a)}` },
    { key: 'inf-d', label: 'ガラスのたわみ', value: d, limit: a / v.defl, unit: 'mm', ratio: d / (a / v.defl), formula: `δ = α q a⁴ / (E t³)、α = ${alpha.toFixed(3)} ≦ a/${v.defl}` },
  ];
  const worst = checks.reduce((x, c) => (c.ratio > x.ratio ? c : x), checks[0]);
  return { checks, worst, b, a, beta, alpha };
}

// ─────────────────────────────────────────────────────────────────────────────
// 必要な構成(候補から)
// ─────────────────────────────────────────────────────────────────────────────

const lam = (kind: GlassKind, ts: number[]): Composition => ({ plies: ts.map((t) => ({ kind, t })), interlayer: 'pvb' });
const mono = (kind: GlassKind, t: number): Composition => ({ plies: [{ kind, t }], interlayer: 'pvb' });

/** 手すりに使う代表の構成(薄い順に並べ直して使う)。フロートの単板は手すりに使わない */
export const GLASS_CANDIDATES: Composition[] = [
  ...[[5, 5], [6, 6], [8, 8], [10, 10], [12, 12], [15, 15], [19, 19]].map((ts) => lam('tempered', ts)),
  ...[[6, 6], [8, 8], [10, 10], [12, 12]].map((ts) => lam('heat', ts)),
  ...[[5, 5], [6, 6], [8, 8], [10, 10], [12, 12]].map((ts) => lam('float', ts)),
  ...[8, 10, 12, 15, 19].map((t) => mono('tempered', t)),
];

export type GlassPick = { comp: Composition; ratio: number; T: number; kgm2: number };

/** 条件を満たす構成を、薄い(軽い)順に。check は構成を受け取り検定比の最大を返す */
export function pickGlass(check: (c: Composition) => number | null, interlayer: Interlayer): GlassPick[] {
  const out: GlassPick[] = [];
  for (const c0 of GLASS_CANDIDATES) {
    const c = c0.plies.length > 1 ? { ...c0, interlayer } : c0;
    const r = check(c);
    if (r === null || r > 1) continue;
    const T = c.plies.reduce((s, p) => s + p.t, 0);
    out.push({ comp: c, ratio: r, T, kgm2: T * 2.5 });
  }
  return out.sort((a, b) => a.T - b.T || a.ratio - b.ratio);
}
