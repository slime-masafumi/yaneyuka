// 梁の検討(src/lib/beamSolver.ts・src/lib/beamDesign.ts)のテスト。  node scripts/test-beam.ts
// 答えは閉じた式(はりの公式)と、つり合い。許容差 0.1% 以内。
import { solveBeam, extremesIn, valueAt, sampleBeam, combine, type BeamLoad, type BeamModel, type Solution } from '../src/lib/beamSolver.ts';

let bad = 0;
const near = (label: string, got: number, want: number, tolRel = 1e-3, tolAbs = 1e-9) => {
  const ok = Math.abs(got - want) <= Math.abs(want) * tolRel + tolAbs;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${got.toPrecision(7)} (want ${Number(want.toPrecision(7))})`);
};
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
const solve = (m: BeamModel, loads: BeamLoad[]): Solution => {
  const r = solveBeam(m, loads);
  if (!r.ok) throw new Error(r.reason);
  return r.sol;
};

const EI = 205000 * 1.0e8; // N·mm²
const L = 6000;
const w = 10; // N/mm = kN/m
const P = 20000; // N

console.log('— 解析(beamSolver)');
// 単純梁 等分布: M = wL²/8、δ = 5wL⁴/384EI、R = wL/2
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }] }, [{ kind: 'dist', a: 0, b: L, w1: w, w2: w }]);
  const ex = extremesIn(s);
  near('単純梁 UDL M', ex.Mpos.value, (w * L * L) / 8);
  near('単純梁 UDL M の位置', ex.Mpos.x, L / 2);
  near('単純梁 UDL δ', ex.vDown.value, (5 * w * L ** 4) / (384 * EI));
  near('単純梁 UDL R', s.reactions[0].R, (w * L) / 2);
  near('単純梁 UDL Q', Math.abs(ex.Qabs.value), (w * L) / 2);
  near('つり合いの残り Q', s.residual.Q, 0, 0, 1e-6);
  near('つり合いの残り M', s.residual.M, 0, 0, 1e-3);
  check('静定(不静定次数 0)', s.degree, 0);
  check('図の点は 400 以上', sampleBeam(s).length >= 400, true);
}
// 単純梁 中央集中: PL/4、PL³/48EI
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }] }, [{ kind: 'point', x: L / 2, P }]);
  const ex = extremesIn(s);
  near('中央集中 M', ex.Mpos.value, (P * L) / 4);
  near('中央集中 δ', ex.vDown.value, (P * L ** 3) / (48 * EI));
  near('中央集中 Q の飛び(左)', valueAt(s, L / 2, 'L').Q, P / 2);
  near('中央集中 Q の飛び(右)', valueAt(s, L / 2, 'R').Q, -P / 2);
}
// 偏心集中 a = 2000、b = 4000: M = Pab/L、δmax = Pb(L²−b²)^1.5 / (9√3 L EI)(a > b のとき x = √((L²−b²)/3))。ここでは b > a なので反対から
{
  const a = 2000;
  const b = L - a;
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }] }, [{ kind: 'point', x: a, P }]);
  const ex = extremesIn(s);
  near('偏心集中 M', ex.Mpos.value, (P * a * b) / L);
  // a < b のとき、最大は右の支点から √((L²−a²)/3)
  near('偏心集中 δmax', ex.vDown.value, (P * a * (L * L - a * a) ** 1.5) / (9 * Math.sqrt(3) * L * EI));
  near('偏心集中 δmax の位置', ex.vDown.x, L - Math.sqrt((L * L - a * a) / 3));
  near('偏心集中 RA', s.reactions[0].R, (P * b) / L);
}
// 片持ち梁 等分布: wL²/2、wL⁴/8EI / 先端集中: PL、PL³/3EI
{
  const m: BeamModel = { L, EI, supports: [{ x: 0, kind: 'fixed' }] };
  const s = solve(m, [{ kind: 'dist', a: 0, b: L, w1: w, w2: w }]);
  const ex = extremesIn(s);
  near('片持ち UDL M(根元・負)', ex.Mneg.value, (-w * L * L) / 2);
  near('片持ち UDL δ', ex.vDown.value, (w * L ** 4) / (8 * EI));
  near('片持ち UDL 反力モーメント(反時計回り = 負)', s.reactions[0].M, (-w * L * L) / 2);
  const t = solve(m, [{ kind: 'point', x: L, P }]);
  const et = extremesIn(t);
  near('片持ち 先端集中 M', et.Mneg.value, -P * L);
  near('片持ち 先端集中 δ', et.vDown.value, (P * L ** 3) / (3 * EI));
  near('片持ち 先端集中 δ の位置', et.vDown.x, L);
  // 右端を固定にした片持ち(左右反転)も同じ
  const u = solve({ L, EI, supports: [{ x: L, kind: 'fixed' }] }, [{ kind: 'point', x: 0, P }]);
  near('片持ち(右固定)δ', extremesIn(u).vDown.value, (P * L ** 3) / (3 * EI));
}
// 両端固定 等分布: 端 wL²/12、中央 wL²/24、δ = wL⁴/384EI
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'fixed' }, { x: L, kind: 'fixed' }] }, [{ kind: 'dist', a: 0, b: L, w1: w, w2: w }]);
  const ex = extremesIn(s);
  near('両端固定 端 M', ex.Mneg.value, (-w * L * L) / 12);
  near('両端固定 中央 M', ex.Mpos.value, (w * L * L) / 24);
  near('両端固定 δ', ex.vDown.value, (w * L ** 4) / (384 * EI));
  check('両端固定 不静定次数 2', s.degree, 2);
}
// 一端固定・他端ピン 等分布: M固定 = wL²/8、R ピン = 3wL/8、δmax = 0.005416 wL⁴/EI
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'fixed' }, { x: L, kind: 'roller' }] }, [{ kind: 'dist', a: 0, b: L, w1: w, w2: w }]);
  const ex = extremesIn(s);
  near('一端固定 M固定', ex.Mneg.value, (-w * L * L) / 8);
  near('一端固定 R ピン', s.reactions[1].R, (3 * w * L) / 8);
  near('一端固定 中間 M = 9wL²/128', ex.Mpos.value, (9 * w * L * L) / 128);
  // 厳密: δmax = wL⁴/(185 EI) 相当。閉じた式 (39 + 55√33) / 65536 ≒ 0.0054159
  near('一端固定 δmax', ex.vDown.value, ((39 + 55 * Math.sqrt(33)) / 65536) * (w * L ** 4) / EI);
  near('一端固定 δmax ≒ wL⁴/185EI(0.2%)', ex.vDown.value, (w * L ** 4) / (185 * EI), 2e-3);
  near('一端固定 δmax の位置 x = (15 − √33)L/16(固定端から)', ex.vDown.x, ((15 - Math.sqrt(33)) / 16) * L);
}
// 2 スパン連続(等スパン)等分布: 中間支点 M = wL²/8、R 中 = 1.25wL
{
  const s = solve({ L: 2 * L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }, { x: 2 * L, kind: 'roller' }] }, [{ kind: 'dist', a: 0, b: 2 * L, w1: w, w2: w }]);
  near('2 スパン 中間支点 M', valueAt(s, L).M, (-w * L * L) / 8);
  near('2 スパン R 中', s.reactions[1].R, 1.25 * w * L);
  near('2 スパン R 端', s.reactions[0].R, 0.375 * w * L);
  check('2 スパン 不静定次数 1', s.degree, 1);
}
// 3 スパン連続: 中間支点 M = 0.1wL²、R 端 0.4wL・中 1.1wL
{
  const s = solve(
    { L: 3 * L, EI, supports: [0, 1, 2, 3].map((i) => ({ x: i * L, kind: i === 0 ? ('pin' as const) : ('roller' as const) })) },
    [{ kind: 'dist', a: 0, b: 3 * L, w1: w, w2: w }],
  );
  near('3 スパン 中間支点 M', valueAt(s, L).M, -0.1 * w * L * L);
  near('3 スパン R 端', s.reactions[0].R, 0.4 * w * L);
  near('3 スパン R 中', s.reactions[1].R, 1.1 * w * L);
}
// 三角荷重(0 → w)単純梁: M max = wL²/(9√3) at x = L/√3、R = wL/6・wL/3
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }] }, [{ kind: 'dist', a: 0, b: L, w1: 0, w2: w }]);
  const ex = extremesIn(s);
  near('三角 M max', ex.Mpos.value, (w * L * L) / (9 * Math.sqrt(3)));
  near('三角 位置', ex.Mpos.x, L / Math.sqrt(3));
  near('三角 RA', s.reactions[0].R, (w * L) / 6);
  // δmax = 0.00652 wL⁴/EI(x = 0.5193L)
  near('三角 δmax', ex.vDown.value, (0.00652 * w * L ** 4) / EI, 2e-3);
}
// 部分等分布(a = 1000 〜 b = 4000)単純梁: 反力はつり合い
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }] }, [{ kind: 'dist', a: 1000, b: 4000, w1: w, w2: w }]);
  const W = w * 3000;
  near('部分 UDL RB', s.reactions[1].R, (W * 2500) / L);
  near('部分 UDL RA', s.reactions[0].R, W - (W * 2500) / L);
}
// 跳ね出し付き単純梁(支点 0 と 4000、全長 5500、等分布 + 先端集中): 反力はつり合い
{
  const Lt = 5500;
  const s = solve({ L: Lt, EI, supports: [{ x: 0, kind: 'pin' }, { x: 4000, kind: 'roller' }] }, [
    { kind: 'dist', a: 0, b: Lt, w1: w, w2: w },
    { kind: 'point', x: Lt, P },
  ]);
  const RB = (w * Lt * (Lt / 2) + P * Lt) / 4000;
  near('跳ね出し RB', s.reactions[1].R, RB);
  near('跳ね出し RA', s.reactions[0].R, w * Lt + P - RB);
  near('跳ね出し 支点上 M', valueAt(s, 4000).M, -(w * 1500 * 1500) / 2 - P * 1500);
}
// 集中モーメント(単純梁の中央に M0 時計回り): R = ∓M0/L、M は中央で M0 飛ぶ
{
  const M0 = 30e6;
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }] }, [{ kind: 'moment', x: L / 2, M: M0 }]);
  near('集中モーメント RA', s.reactions[0].R, -M0 / L);
  near('集中モーメント M 左', valueAt(s, L / 2, 'L').M, -M0 / 2);
  near('集中モーメント M 右', valueAt(s, L / 2, 'R').M, M0 / 2);
}
// 中間ヒンジ(ゲルバー梁): 固定 0、ヒンジ 4000、ローラー 6000。ヒンジで M = 0
{
  const s = solve({ L, EI, supports: [{ x: 0, kind: 'fixed' }, { x: L, kind: 'roller' }], hinges: [4000] }, [{ kind: 'dist', a: 0, b: L, w1: w, w2: w }]);
  near('ヒンジで M = 0', valueAt(s, 4000).M, 0, 0, 1e-3);
  near('ヒンジ R 右 = w×2000/2', s.reactions[1].R, w * 1000);
  check('ヒンジ 静定', s.degree, 0);
}
// 重ね合わせ: (等分布) + (集中) = (両方)。EI を 2 倍にするとたわみは半分
{
  const m: BeamModel = { L, EI, supports: [{ x: 0, kind: 'fixed' }, { x: L, kind: 'roller' }] };
  const la: BeamLoad[] = [{ kind: 'dist', a: 0, b: L, w1: w, w2: w }];
  const lb: BeamLoad[] = [{ kind: 'point', x: 2000, P }];
  const nodes = [0, 2000, L];
  const a = solveBeam(m, la, nodes);
  const b = solveBeam(m, lb, nodes);
  const ab = solveBeam(m, [...la, ...lb], nodes);
  if (a.ok && b.ok && ab.ok) {
    const c = combine([{ sol: a.sol, f: 1 }, { sol: b.sol, f: 1 }]);
    near('重ね合わせ M', extremesIn(c).Mneg.value, extremesIn(ab.sol).Mneg.value, 1e-9);
    near('重ね合わせ δ', extremesIn(c).vDown.value, extremesIn(ab.sol).vDown.value, 1e-9);
    const c2 = combine([{ sol: ab.sol, f: 1 }], 2 * EI);
    near('EI 2 倍で δ 半分', extremesIn(c2).vDown.value, extremesIn(ab.sol).vDown.value / 2, 1e-9);
  } else {
    bad++;
    console.log('NG 重ね合わせが解けない');
  }
}
// 不安定の判定
{
  const r1 = solveBeam({ L, EI, supports: [{ x: 0, kind: 'pin' }] }, [{ kind: 'point', x: L, P }]);
  check('ピン 1 つだけ → 不安定', r1.ok, false);
  const r2 = solveBeam({ L, EI, supports: [{ x: 0, kind: 'free' }, { x: L, kind: 'free' }] }, [{ kind: 'point', x: L, P }]);
  check('支点なし → 不安定', r2.ok, false);
  const r3 = solveBeam({ L, EI, supports: [{ x: 0, kind: 'pin' }, { x: L, kind: 'roller' }], hinges: [3000] }, [{ kind: 'point', x: 1000, P }]);
  check('単純梁の中にヒンジ → 不安定', r3.ok, false);
  const r4 = solveBeam({ L, EI, supports: [{ x: 0, kind: 'fixed' }], hinges: [3000] }, [{ kind: 'point', x: L, P }]);
  check('片持ちの途中にヒンジ → 不安定', r4.ok, false);
  // 数は足りているが、ヒンジ 2 つの間に支点がない(数え方では見抜けない → 剛性マトリクスの特異で見る)
  const r5 = solveBeam(
    { L, EI, supports: [{ x: 0, kind: 'fixed' }, { x: 1000, kind: 'roller' }, { x: 2000, kind: 'roller' }], hinges: [3000, 4000] },
    [{ kind: 'point', x: L, P }],
  );
  check('ヒンジ 2 つの間に支点なし → 不安定', r5.ok, false);
  if (!r5.ok) console.log('    理由:', r5.reason);
  if (!r1.ok) console.log('    理由:', r1.reason);
  if (!r3.ok) console.log('    理由:', r3.reason);
}


console.log('— 材料・検定(beamDesign)');
import {
  PRESETS,
  WOOD_SPECIES,
  allowables,
  glulamDepthFactor,
  checkBeam,
  evaluate,
  hSection,
  ltbAllowable,
  ltbCoefficients,
  makeCombos,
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
  type CaseLoad,
  type DesignOptions,
  type Material,
} from '../src/lib/beamDesign.ts';
import { H_BEAM_CATALOG } from '../src/lib/hBeamCatalog.ts';

// 木材の許容応力度: べいまつ 長期 1.1×28.2/3、短期(積雪時)2×28.2/3×0.8、多雪の長期(積雪時)×1.3
{
  const bm = WOOD_SPECIES.find((s) => s.id === 'beimatsu')!;
  const mat: Material = { kind: 'wood', name: 'べいまつ', Fb: bm.Fb, Fs: bm.Fs, Fcv: bm.Fcv, E: bm.E, glulam: false };
  const [long, longSnow, short] = makeCombos(true, true);
  near('べいまつ 長期 fb', allowables(mat, long, true).fb, (1.1 * 28.2) / 3, 1e-9);
  near('べいまつ 長期 fs', allowables(mat, long, true).fs, (1.1 * 2.4) / 3, 1e-9);
  near('べいまつ 長期(積雪時)fb ×1.3', allowables(mat, longSnow, true).fb, ((1.1 * 28.2) / 3) * 1.3, 1e-9);
  near('べいまつ 短期(積雪時)fb ×0.8', allowables(mat, short, true).fb, ((2 * 28.2) / 3) * 0.8, 1e-9);
  near('べいまつ 長期 fcv = 1.5×9.0/3', allowables(mat, long, true).fcv, 4.5, 1e-9);
  check('一般地域の組み合わせ', makeCombos(false, true).map((c) => c.formula), ['G + P', 'G + P + S']);
  check('多雪区域の組み合わせ', makeCombos(true, true).map((c) => c.formula), ['G + P', 'G + P + 0.7S', 'G + P + S']);
  const st: Material = { kind: 'steel', name: 'SN400', F: 235, E: 205000, G: 79000 };
  near('鋼材 長期 ft = F/1.5', allowables(st, long, false).fb, 235 / 1.5, 1e-9);
  near('鋼材 短期 fs = F/√3', allowables(st, short, false).fs, 235 / Math.sqrt(3), 1e-9);
  near('積雪 30cm × 20 N/m²/cm、勾配 0°', snowLoad(30, 20, 0), 0.6, 1e-9);
}

// 横座屈の C・pλb
{
  const a = ltbCoefficients(100, 100, 100, false);
  near('単曲率 等モーメント C = 1', a.C, 1, 1e-9);
  near('単曲率 等モーメント pλb = 0.3', a.pLb, 0.3, 1e-9);
  near('複曲率 等モーメント C = 2.3(上限)', ltbCoefficients(100, -100, 100, false).C, 2.3, 1e-9);
  const b = ltbCoefficients(100, 0, 100, false);
  near('片端 0 C = 1.75', b.C, 1.75, 1e-9);
  near('片端 0 pλb = 0.6', b.pLb, 0.6, 1e-9);
  near('区間の中で最大 → C = 1', ltbCoefficients(-50, -50, 120, false).C, 1, 1e-9);
  near('片持ち → C = 1', ltbCoefficients(-100, 0, 100, true).C, 1, 1e-9);
}

// 横座屈の fb: H-400×200×8×13(カタログ)、SN400
{
  const e = H_BEAM_CATALOG.find((x) => x.label === 'H-400×200×8×13')!;
  const s = hSection(e)!;
  const p = { F: 235, E: 205000, G: 79000, Iy: s.Iy!, Iw: s.Iw!, J: s.J!, Zx: s.Zx, C: 1, pLb: 0.3 };
  // 式どおりの λb
  for (const lb of [500, 3000, 6000, 12000]) {
    const r = ltbAllowable({ ...p, lb });
    const Me = Math.sqrt((Math.PI ** 4 * 205000 * s.Iy! * 205000 * s.Iw!) / lb ** 4 + (Math.PI ** 2 * 205000 * s.Iy! * 79000 * s.J!) / lb ** 2);
    near(`lb ${lb}: λb = √(My/Me)`, r.lambdaB, Math.sqrt((235 * s.Zx) / Me), 1e-9);
    const eL = 1 / Math.sqrt(0.6);
    const nu = 1.5 + (2 / 3) * (r.lambdaB / eL) ** 2;
    const want = r.lambdaB <= 0.3 ? 235 / nu : r.lambdaB <= eL ? ((1 - (0.4 * (r.lambdaB - 0.3)) / (eL - 0.3)) * 235) / nu : 235 / (2.17 * r.lambdaB ** 2);
    const branch = r.lambdaB <= 0.3 ? 1 : r.lambdaB <= eL ? 2 : 3;
    near(`lb ${lb}: fb(式の枝 ${branch})`, r.fb, want, 1e-9);
    check(`lb ${lb}: 枝`, r.branch, branch);
  }
  const short = ltbAllowable({ ...p, lb: 50 });
  check('lb → 小: 枝 1', short.branch, 1);
  near('lb → 小: fb ≒ F/1.5', short.fb, 235 / 1.5, 2e-3);
  near('lb → 小: ν = 1.5 + (2/3)(λb/eλb)²', short.nu, 1.5 + (2 / 3) * (short.lambdaB * Math.sqrt(0.6)) ** 2, 1e-12);
  check('J・Iw がある', s.J! > 0 && s.Iw! > 0, true);
}

// 既定の画面: 木造 単純梁 3,640、べいまつ 105×240、床 (G 1.0 + P 1.8) kN/m² × 1.82 m
const opt: DesignOptions = { heavySnow: false, snowAdj: true, selfWeight: true, creep: 2, cantFactor: 2, target300: false, targetCreep: true, capMm: null, lb: null, slab: false, bearing: [105, 105] };
const bm = WOOD_SPECIES.find((s) => s.id === 'beimatsu')!;
const wmat: Material = { kind: 'wood', name: 'べいまつ', Fb: bm.Fb, Fs: bm.Fs, Fcv: bm.Fcv, E: bm.E, glulam: false };
const geo = PRESETS.find((p) => p.id === 'simple')!.make(3640);
const loads: CaseLoad[] = [
  { case: 'G', load: { kind: 'dist', a: 0, b: 3640, w1: 1.0 * 1.82, w2: 1.0 * 1.82 } },
  { case: 'P', load: { kind: 'dist', a: 0, b: 3640, w1: 1.8 * 1.82, w2: 1.8 * 1.82 } },
];
{
  const sec = woodSection(105, 240, bm.rho);
  const c = checkBeam(geo, loads, wmat, sec, opt);
  if (!c.ok) throw new Error(c.reason);
  const wsw = (105 * 240 * 0.53e-3 * 9.80665) / 1000;
  const w = 2.8 * 1.82 + wsw;
  const bend = c.r.rows.find((r) => r.kind === 'bend')!;
  near('既定 σb = (wL²/8)/Z', bend.value, (w * 3640 ** 2) / 8 / ((105 * 240 ** 2) / 6));
  const defl = c.r.rows.find((r) => r.kind === 'defl')!;
  near('既定 δ × 2', defl.value, ((2 * 5 * w * 3640 ** 4) / (384 * 10000 * (105 * 240 ** 3))) * 12);
  near('既定 L/250', defl.limit, 3640 / 250, 1e-9);
  const brg = c.r.rows.find((r) => r.kind === 'bearing')!;
  near('既定 めり込み R/(b·105)', brg.value, (w * 3640) / 2 / (105 * 105));
  near('既定 の決まる検討はたわみ(L/250 を超える 1.36 前後)', c.r.worst!.ratio, defl.ratio, 1e-12);
  console.log(`    既定の決まる検討: ${c.r.worst!.label} ${c.r.worst!.ratio.toFixed(3)}`);

  // 最大スパン: その倍率で順算すると比 1
  const ms = maxSpanFactor(geo, loads, wmat, sec, opt);
  if (ms.ok) {
    const again = checkBeam(scaleGeometry(geo, ms.value), scaleLoads(loads, ms.value), wmat, sec, opt);
    near('最大スパンで比 1', again.ok ? again.r.worst!.ratio : NaN, 1, 1e-6);
    console.log(`    最大スパン ${(3640 * ms.value).toFixed(0)} mm(${ms.by})`);
  } else {
    bad++;
    console.log('NG 最大スパン', ms.reason);
  }
  // 耐えられる荷重
  const ml = maxLoadFactor(c.pre, wmat, sec, opt, 'P');
  if (ml.ok) {
    near('耐えられる荷重で比 1', evaluate(c.pre, wmat, sec, { ...opt, factors: { P: ml.value } }).worst!.ratio, 1, 1e-6);
    console.log(`    積載の倍率 ${ml.value.toFixed(3)} → ${(1.8 * ml.value).toFixed(2)} kN/m²(${ml.by})`);
  } else {
    bad++;
    console.log('NG 耐えられる荷重', ml.reason);
  }
  // 必要な断面: 足りるものの最初は面積最小、全部比 1 以下
  const cand = searchWood(c.pre, wmat, opt, bm.rho).filter((x) => x.ratio <= 1);
  check('木材の候補がある', cand.length > 0, true);
  const all = searchWood(c.pre, wmat, opt, bm.rho);
  check('最小の候補より小さい断面は全部 NG', all.filter((x) => x.sec.A < cand[0].sec.A).every((x) => x.ratio > 1), true);
  console.log(`    いちばん小さい木材 ${cand[0].sec.name}(比 ${cand[0].ratio.toFixed(3)})`);
}

// 鋼材: 単純梁 6,000、SN400、等分布 G 10 + P 10 kN/m、横補剛なし → 横座屈が出る
{
  const st: Material = { kind: 'steel', name: 'SN400', F: 235, E: 205000, G: 79000 };
  const g = PRESETS.find((p) => p.id === 'simple')!.make(6000);
  const ls: CaseLoad[] = [
    { case: 'G', load: { kind: 'dist', a: 0, b: 6000, w1: 10, w2: 10 } },
    { case: 'P', load: { kind: 'dist', a: 0, b: 6000, w1: 10, w2: 10 } },
  ];
  const o: DesignOptions = { ...opt, creep: 1, bearing: [] };
  const p = prepare(g, ls);
  if (!p.ok) throw new Error(p.reason);
  const sec = hSection(H_BEAM_CATALOG.find((x) => x.label === 'H-400×200×8×13')!)!;
  const r = evaluate(p.pre, st, sec, o);
  const ltb = r.rows.find((x) => x.kind === 'ltb');
  check('横座屈の行がある', !!ltb, true);
  near('横座屈 C = 1(中で最大)', r.ltb[0].C, 1, 1e-9);
  const rs = evaluate(p.pre, st, sec, { ...o, slab: true });
  check('スラブ拘束で横座屈なし', rs.rows.some((x) => x.kind === 'ltb'), false);
  const picks = searchSteel(p.pre, st, o, ['HN']).filter((x) => x.ratio <= 1);
  check('H 細幅の候補がある', picks.length > 0, true);
  console.log(`    いちばん軽い HN ${picks[0].sec.name} ${picks[0].sec.kgm} kg/m(比 ${picks[0].ratio.toFixed(3)})`);
  const box = specSection({ kind: 'box', B: 150, H: 150, t: 6 }, 'stkr-sq')!;
  check('角形鋼管は横座屈を見ない', evaluate(p.pre, st, box, o).rows.some((x) => x.kind === 'ltb'), false);
  near('角形鋼管 Aw = 2(H−2t)t', box.Aw, 2 * (150 - 12) * 6, 1e-9);
  const ch = specSection({ kind: 'channel', H: 200, B: 80, tw: 7.5, tf: 11, r: 12 }, 'channel')!;
  check('溝形は Iw を持つ', (ch.Iw ?? 0) > 0, true);
}

// 片持ち: L = 2 × 跳ね出しの長さで比べる
{
  const g = PRESETS.find((p) => p.id === 'cantilever')!.make(1500);
  const c = checkBeam(g, [{ case: 'G', load: { kind: 'point', x: 1500, P: 1000 } }], wmat, woodSection(105, 240, bm.rho), { ...opt, selfWeight: false, bearing: [null] });
  if (!c.ok) throw new Error(c.reason);
  const d = c.r.rows.find((r) => r.kind === 'defl')!;
  near('片持ち L/250 = 2×1500/250', d.limit, 12, 1e-9);
  near('片持ち δ = PL³/3EI', d.value / 2, (1000 * 1500 ** 3) / (3 * 10000 * ((105 * 240 ** 3) / 12)));
}

// 多雪区域: 長期(積雪時)が加わる
{
  const ls: CaseLoad[] = [...loads, { case: 'S', load: { kind: 'dist', a: 0, b: 3640, w1: 3, w2: 3 } }];
  const c = checkBeam(geo, ls, wmat, woodSection(120, 300, bm.rho), { ...opt, heavySnow: true });
  if (!c.ok) throw new Error(c.reason);
  check('多雪区域の組み合わせ 3 つ', c.r.combos.map((x) => x.combo.id), ['long', 'longSnow', 'short']);
  const R = c.r.reactions[0];
  near('反力 長期(積雪時)= G + P + 0.7S', R.byCombo[1].R, R.byCase.G.R + R.byCase.P.R + 0.7 * R.byCase.S.R, 1e-9);
}

// 2026-12-06 照合した値
{
  const E = (id: string) => WOOD_SPECIES.find((w) => w.id === id)!.E;
  near('E からまつ 8.0(木質構造設計規準 2006 p.339)', E('karamatsu'), 8000, 1e-9);
  near('E あかまつ 8.0', E('akamatsu'), 8000, 1e-9);
  near('E ひば 9.0', E('hiba'), 9000, 1e-9);
  near('E つが 8.0', E('tsuga'), 8000, 1e-9);
  near('E かし 10.0', E('kashi'), 10000, 1e-9);
  near('E けやき 8.0', E('keyaki'), 8000, 1e-9);
  near('集成材 せい 300 → 1.00', glulamDepthFactor(300), 1.0, 1e-9);
  near('集成材 せい 360 → 0.96', glulamDepthFactor(360), 0.96, 1e-9);
  near('集成材 せい 105 → 1.08', glulamDepthFactor(105), 1.08, 1e-9);
  near('集成材 せい 2000 → 0.80', glulamDepthFactor(2000), 0.8, 1e-9);
  const gl: Material = { kind: 'wood', name: 'E105-F300', Fb: 30, Fs: 3.6, Fcv: 6, E: 10500, glulam: true };
  const long = makeCombos(false, false)[0];
  near('集成材 せい 450 の長期 fb = 1.1×30×0.96/3', allowables(gl, long, true, 450).fb, (1.1 * 30 * 0.96) / 3, 1e-9);
  near('製材は梁せいで補正しない', allowables({ ...gl, glulam: false }, long, true, 450).fb, (1.1 * 30) / 3, 1e-9);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
