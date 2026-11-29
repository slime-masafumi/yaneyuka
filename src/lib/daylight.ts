/**
 * 採光計算(建築基準法 第 28 条第 1 項・施行令 第 19 条・第 20 条)。2026-11-29
 *
 * 照合した一次資料(画面にも出す):
 * - 建築基準法 第 28 条(e-Gov 法令検索)
 * - 建築基準法施行令 第 19 条・第 20 条(e-Gov 法令検索。令和 8 年政令第 284 号による改正 2026-11-01 施行版)
 * - 昭和 55 年建設省告示第 1800 号(照明設備の設置等の基準)
 *     平成 30 年国土交通省告示第 474 号・令和 5 年国土交通省告示第 86 号による改正後(国交省掲載の改正告示の新旧対照表で照合)
 * - 平成 15 年国土交通省告示第 303 号(採光に有効な部分の面積の算定方法で別に定めるもの)
 *     平成 30 年国土交通省告示第 474 号による改正後(同上)
 */

export type ZoneGroup = 'res' | 'ind' | 'com';

/** 令 20 条 2 項 各号の区分 */
export const ZONE_GROUPS: Record<ZoneGroup, { label: string; a: number; b: number; thr: number; no: string }> = {
  res: { label: '住居系(第一号)', a: 6, b: 1.4, thr: 7, no: '令 20 条 2 項 1 号' },
  ind: { label: '工業系(第二号)', a: 8, b: 1.0, thr: 5, no: '令 20 条 2 項 2 号' },
  com: { label: '商業系・用途地域の指定なし(第三号)', a: 10, b: 1.0, thr: 4, no: '令 20 条 2 項 3 号' },
};

export const ZONES: { id: string; label: string; group: ZoneGroup }[] = [
  { id: '1low', label: '第一種低層住居専用地域', group: 'res' },
  { id: '2low', label: '第二種低層住居専用地域', group: 'res' },
  { id: '1mid', label: '第一種中高層住居専用地域', group: 'res' },
  { id: '2mid', label: '第二種中高層住居専用地域', group: 'res' },
  { id: '1res', label: '第一種住居地域', group: 'res' },
  { id: '2res', label: '第二種住居地域', group: 'res' },
  { id: 'qres', label: '準住居地域', group: 'res' },
  { id: 'den', label: '田園住居地域', group: 'res' },
  { id: 'kinsho', label: '近隣商業地域', group: 'com' },
  { id: 'sho', label: '商業地域', group: 'com' },
  { id: 'qind', label: '準工業地域', group: 'ind' },
  { id: 'ind', label: '工業地域', group: 'ind' },
  { id: 'xind', label: '工業専用地域', group: 'ind' },
  { id: 'none', label: '用途地域の指定のない区域', group: 'com' },
];

/** 告示 1800 号の緩和(令 19 条 3 項ただし書) */
export type Relax = {
  id: string;
  /** 緩和後の割合 */
  ratio: number;
  /** 措置の内容 */
  cond: string;
  basis: string;
  /** 床から 50cm 以上の部分だけで割合を満たす必要がある(1800 号 第一 第二号 ロ) */
  above50?: boolean;
};

export type UseDef = {
  id: string;
  label: string;
  ratio: number;
  /** 令 19 条 3 項の表の項 */
  row: string;
  relax?: Relax;
};

/** 令 19 条 3 項の表(居室の種類と割合)。表の項と 19 条 2 項の号はここで読み替えて書く */
export const USES: UseDef[] = [
  {
    id: 'house',
    label: '住宅の居住のための居室',
    ratio: 1 / 7,
    row: '(三)',
    relax: { id: 'h4', ratio: 1 / 10, cond: '床面において 50 ルックス以上の照度を確保できる照明設備を設ける', basis: '告示 1800 号 第一 第四号・第二 第二号(令和 5 年国交告第 86 号で追加)' },
  },
  {
    id: 'kinder',
    label: '幼稚園の教室・幼保連携型認定こども園の教室',
    ratio: 1 / 5,
    row: '(一)',
    relax: { id: 'h1', ratio: 1 / 7, cond: '床面において 200 ルックス以上の照度を確保できる照明設備を設ける', basis: '告示 1800 号 第一 第一号・第二 第一号' },
  },
  {
    id: 'nursery',
    label: '保育所・幼保連携型認定こども園の保育室',
    ratio: 1 / 5,
    row: '(二)(令 19 条 2 項 1 号)',
    relax: { id: 'h1', ratio: 1 / 7, cond: '床面において 200 ルックス以上の照度を確保できる照明設備を設ける', basis: '告示 1800 号 第一 第一号・第二 第一号' },
  },
  {
    id: 'school',
    label: '小学校・中学校・義務教育学校・高等学校・中等教育学校の教室',
    ratio: 1 / 5,
    row: '(一)',
    relax: {
      id: 'h2',
      ratio: 1 / 7,
      cond: '床から 50cm の水平面で 200 ルックス以上の照明設備を設け、かつ床から 50cm 以上の部分の有効採光面積が床面積の 1/7 以上',
      basis: '告示 1800 号 第一 第二号・第二 第一号',
      above50: true,
    },
  },
  {
    id: 'music',
    label: '同 音楽教室・視聴覚教室(令 20 条の 2 の換気設備あり)',
    ratio: 1 / 5,
    row: '(一)',
    relax: { id: 'h3', ratio: 1 / 10, cond: '床から 50cm の水平面で 200 ルックス以上の照明設備を設ける(令 20 条の 2 の換気設備があること)', basis: '告示 1800 号 第一 第三号・第二 第二号' },
  },
  { id: 'ward', label: '病院・診療所の病室', ratio: 1 / 7, row: '(四)' },
  { id: 'dorm', label: '寄宿舎の寝室・下宿の宿泊室', ratio: 1 / 7, row: '(五)' },
  { id: 'welfare-bed', label: '児童福祉施設等の寝室(入所する者が使うもの)', ratio: 1 / 7, row: '(六)(令 19 条 2 項 3 号)' },
  { id: 'welfare-room', label: '児童福祉施設等の保育・訓練・日常生活の便宜の供与などに使う居室', ratio: 1 / 7, row: '(六)(令 19 条 2 項 4 号)' },
  { id: 'other-school', label: '(一)以外の学校の教室(大学・専修学校など)', ratio: 1 / 10, row: '(七)' },
  { id: 'lounge', label: '病院・診療所・児童福祉施設等の談話室・娯楽室など', ratio: 1 / 10, row: '(八)(令 19 条 2 項 5 号)' },
];

export const fracLabel = (r: number) => {
  for (const n of [5, 7, 10]) if (Math.abs(r - 1 / n) < 1e-9) return `1/${n}`;
  return r.toFixed(3);
};

/** 開口部の直上にある建築物の部分 1 つ: 境界線(または対向部)までの水平距離 d と、開口部の中心までの垂直距離 h */
export type Part = { d: number; h: number };

export type Face = 'adj' | 'road' | 'park';

export type WindowIn = {
  /** 開口部の面積(m²) */
  area: number;
  /** うち床から 50cm 未満の部分の面積(1800 号 第一 第二号 ロ のときだけ使う) */
  below50?: number;
  skylight?: boolean;
  /** 外側に幅 90cm 以上の縁側(ぬれ縁を除く)などがある */
  engawa?: boolean;
  face: Face;
  /** 道・公園・川などの幅(m)。道は反対側の境界線、公園などは幅の 1/2 だけ外側の線までを d に足す */
  width?: number;
  parts: Part[];
};

export type CoefOut = {
  ok: boolean;
  /** 採光関係比率 = min(d/h) */
  ratio: number;
  /** 比率を決めた部分の番号と、その水平距離(道・公園の幅を足したもの) */
  gov: number;
  dGov: number;
  /** 式の値 a × 比率 − b */
  raw: number;
  /** イ・ロ・ハを当てたあとの値 */
  adj: number;
  rule: '' | 'イ' | 'ロ' | 'ハ';
  mult: number;
  capped: boolean;
  coef: number;
  note: string;
};

/** 道・公園の幅を足した水平距離 */
export const addWidth = (d: number, face: Face, width = 0) => (face === 'road' ? d + width : face === 'park' ? d + width / 2 : d);

/** 採光補正係数(令 20 条 2 項)。shift は全部の部分の水平距離に足す値(逆算用) */
export function coefficient(w: WindowIn, g: ZoneGroup, shift = 0): CoefOut {
  const z = ZONE_GROUPS[g];
  const bad = (note: string): CoefOut => ({ ok: false, ratio: NaN, gov: -1, dGov: NaN, raw: NaN, adj: NaN, rule: '', mult: 1, capped: false, coef: 0, note });
  if (!w.parts.length) return bad('直上の部分がありません');
  let ratio = Infinity;
  let gov = -1;
  let dGov = NaN;
  for (let i = 0; i < w.parts.length; i++) {
    const p = w.parts[i];
    if (!(p.h > 0) || !(p.d >= 0) || !Number.isFinite(p.d)) return bad(`部分 ${i + 1} の d・h を確かめてください(h > 0、d ≥ 0)`);
    const d = addWidth(p.d, w.face, w.width ?? 0) + shift;
    const r = d / p.h;
    if (r < ratio) {
      ratio = r;
      gov = i;
      dGov = d;
    }
  }
  const raw = z.a * ratio - z.b;
  let adj = raw;
  let rule: CoefOut['rule'] = '';
  if (w.face === 'road') {
    if (raw < 1) {
      adj = 1;
      rule = 'イ';
    }
  } else if (dGov >= z.thr) {
    if (raw < 1) {
      adj = 1;
      rule = 'ロ';
    }
  } else if (raw < 0) {
    adj = 0;
    rule = 'ハ';
  }
  const mult = w.skylight ? 3 : w.engawa ? 0.7 : 1;
  let coef = adj * mult;
  let capped = false;
  if (coef > 3) {
    coef = 3;
    capped = true;
  }
  return { ok: true, ratio, gov, dGov, raw, adj, rule, mult, capped, coef, note: '' };
}

export type RoomIn = {
  floor: number;
  use: string;
  relax: boolean;
  windows: WindowIn[];
  /** 割合を入れ直すとき(表・告示より優先) */
  ratio?: number;
  /** 他の室から加える有効採光面積(告示 303 号 第三号で、壁の開口部を全部有効とみなした分など) */
  extra?: number;
};

export type WinOut = CoefOut & { eff: number; eff50: number };

export type RoomOut = {
  use: UseDef;
  /** 使う割合(緩和後) */
  ratio: number;
  relaxed: boolean;
  required: number;
  eff: number;
  wins: WinOut[];
  /** 50cm 以上の部分の有効面積と、その必要量(1800 号 第一 第二号 ロ) */
  eff50: number | null;
  required50: number | null;
  /** 足りる度合い(有効 / 必要)。50cm の条件があるときは小さいほう */
  margin: number;
  short: number;
  ok: boolean;
};

export const defOf = (id: string) => USES.find((u) => u.id === id) ?? USES[0];

export function checkRoom(r: RoomIn, g: ZoneGroup): RoomOut {
  const use = defOf(r.use);
  const relaxed = !!(r.relax && use.relax) && !(r.ratio && r.ratio > 0);
  const ratio = r.ratio && r.ratio > 0 ? r.ratio : relaxed ? use.relax!.ratio : use.ratio;
  const wins: WinOut[] = r.windows.map((w) => {
    const c = coefficient(w, g);
    const a = Math.max(0, w.area);
    const b = Math.min(a, Math.max(0, w.below50 ?? 0));
    return { ...c, eff: a * c.coef, eff50: (a - b) * c.coef };
  });
  const extra = Math.max(0, r.extra ?? 0);
  const eff = wins.reduce((s, w) => s + w.eff, 0) + extra;
  const required = r.floor * ratio;
  let margin = required > 0 ? eff / required : Infinity;
  let eff50: number | null = null;
  let required50: number | null = null;
  if (relaxed && use.relax!.above50) {
    eff50 = wins.reduce((s, w) => s + w.eff50, 0) + extra;
    required50 = r.floor / 7;
    margin = Math.min(margin, required50 > 0 ? eff50 / required50 : Infinity);
  }
  const short = Math.max(0, required - eff, required50 !== null && eff50 !== null ? required50 - eff50 : 0);
  return { use, ratio, relaxed, required, eff, wins, eff50, required50, margin, short, ok: margin >= 1 - 1e-12 };
}

/** 2 室を 1 室とみなす(法 28 条 4 項のふすま・障子など / 告示 303 号 第二号の一体利用)。割合は厳しいほう */
export function checkCombined(a: RoomIn, b: RoomIn, g: ZoneGroup) {
  const ra = checkRoom(a, g);
  const rb = checkRoom(b, g);
  const ratio = Math.max(ra.ratio, rb.ratio);
  const floor = a.floor + b.floor;
  const eff = ra.eff + rb.eff;
  const required = floor * ratio;
  const margin = required > 0 ? eff / required : Infinity;
  return { ratio, floor, eff, required, margin, short: Math.max(0, required - eff), ok: margin >= 1 - 1e-12 };
}

/**
 * 告示 303 号 第三号(近隣商業・商業地域の住宅で、開口部のある壁で区切られた 2 室)。
 * 窓のある室 host の有効採光面積が 2 室の床面積の合計の 1/7 以上なら、もう一方の室では壁の開口部の面積をそのまま有効とする。
 */
export function wallOpening(host: RoomIn, other: RoomIn, wallArea: number, g: ZoneGroup) {
  const h = checkRoom({ ...host, extra: 0 }, g);
  const need = (host.floor + other.floor) / 7;
  const ok = h.eff >= need - 1e-12;
  return { hostEff: h.eff, need, ok, add: ok ? Math.max(0, wallArea) : 0 };
}

// ---- 逆算 ----

/** 窓 i 以外はそのままで、窓 i の面積をいくつにすれば足りるか(補正係数は変わらない) */
export function needArea(r: RoomIn, g: ZoneGroup, i: number): { area: number; coef: number } | null {
  const out = checkRoom(r, g);
  const w = out.wins[i];
  if (!w || !(w.coef > 0)) return null;
  const extra = Math.max(0, r.extra ?? 0);
  const others = out.wins.reduce((s, x, j) => (j === i ? s : s + x.eff), 0) + extra;
  let area = (out.required - others) / w.coef;
  if (out.required50 !== null) {
    const others50 = out.wins.reduce((s, x, j) => (j === i ? s : s + x.eff50), 0) + extra;
    const b = Math.max(0, r.windows[i].below50 ?? 0);
    area = Math.max(area, (out.required50 - others50) / w.coef + b);
  }
  return { area: Math.max(0, area), coef: w.coef };
}

/** 床面積の上限(窓はそのまま) */
export function maxFloor(r: RoomIn, g: ZoneGroup): number {
  const out = checkRoom(r, g);
  let f = out.ratio > 0 ? out.eff / out.ratio : Infinity;
  if (out.eff50 !== null) f = Math.min(f, out.eff50 * 7);
  return f;
}

/**
 * 窓 i の直上の部分を全部いっしょに境界線から離すとき(建物を寄せ直す・ひさしを短くする場合の目安)、
 * あと何 m 離せば室が足りるか。足りないまま係数 3.0 の上限に当たるなら null。
 */
export function needShift(r: RoomIn, g: ZoneGroup, i: number, maxShift = 100): { shift: number; coef: number; dGov: number } | null {
  const out = checkRoom(r, g);
  if (out.ok) return { shift: 0, coef: out.wins[i]?.coef ?? 0, dGov: out.wins[i]?.dGov ?? 0 };
  const w = r.windows[i];
  if (!w) return null;
  const extra = Math.max(0, r.extra ?? 0);
  const others = out.wins.reduce((s, x, j) => (j === i ? s : s + x.eff), 0) + extra;
  const others50 = out.wins.reduce((s, x, j) => (j === i ? s : s + x.eff50), 0) + extra;
  const a = Math.max(0, w.area);
  const a50 = a - Math.min(a, Math.max(0, w.below50 ?? 0));
  const enough = (c: number) => others + a * c >= out.required - 1e-9 && (out.required50 === null || others50 + a50 * c >= out.required50 - 1e-9);
  if (!enough(3)) return null;
  // 係数は距離について単調に増える(ロ の閾値で 1.0 に跳ぶところがある)。1cm 刻みで最初に足りる距離を探す
  const step = 0.01;
  for (let k = 0; k * step <= maxShift; k++) {
    const s = k * step;
    const c = coefficient(w, g, s);
    if (c.ok && enough(c.coef)) return { shift: s, coef: c.coef, dGov: c.dGov };
  }
  return null;
}

/** 係数 c を出すのに要る採光関係比率(イ・ロ・ハと縁側・天窓の倍率を戻したもの。参考表示用) */
export function ratioFor(c: number, g: ZoneGroup, mult = 1): number {
  const z = ZONE_GROUPS[g];
  return (c / mult + z.b) / z.a;
}
