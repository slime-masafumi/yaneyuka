// 採光計算(src/lib/daylight.ts)のテスト。  node scripts/test-daylight.ts
// 期待値は令 20 条 2 項・告示 1800 号・告示 303 号の文言から手で計算したもの。
import { coefficient, checkRoom, checkCombined, wallOpening, needArea, needShift, maxFloor, USES, ZONES, type WindowIn } from '../src/lib/daylight.ts';

let bad = 0;
const near = (label: string, got: number, want: number, tol = 1e-9) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${got.toFixed(4)} (want ${want.toFixed(4)})`);
};
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
const win = (p: Partial<WindowIn> & { parts: WindowIn['parts'] }): WindowIn => ({ area: 1, face: 'adj', ...p });

// 1) 式(令 20 条 2 項 1〜3 号)
near('住居系 d2 h4: 6×0.5−1.4', coefficient(win({ parts: [{ d: 2, h: 4 }] }), 'res').coef, 1.6);
near('工業系 d4.9 h10: 8×0.49−1', coefficient(win({ parts: [{ d: 4.9, h: 10 }] }), 'ind').coef, 2.92);
near('商業系 d1 h4: 10×0.25−1', coefficient(win({ parts: [{ d: 1, h: 4 }] }), 'com').coef, 1.5);
// 最も小さい d/h で決まる(上の階のひさしと屋上のパラペット)
{
  const c = coefficient(win({ parts: [{ d: 3, h: 2 }, { d: 2.5, h: 6 }] }), 'res');
  check('2 つの部分のうち d/h の小さいほう', c.gov, 1);
  near('その係数 6×2.5/6−1.4', c.coef, 6 * (2.5 / 6) - 1.4);
}

// 2) イ・ロ・ハ
{
  const c = coefficient(win({ parts: [{ d: 1, h: 5 }] }), 'res');
  check('ハ: 道に面しない・7m 未満・負 → 0', [c.rule, c.coef], ['ハ', 0]);
  const r = coefficient(win({ face: 'road', width: 0.2, parts: [{ d: 1, h: 5 }] }), 'res');
  check('イ: 道に面する・1 未満 → 1.0', [r.rule, r.coef], ['イ', 1]);
  const l = coefficient(win({ parts: [{ d: 7, h: 30 }] }), 'res');
  check('ロ: 道に面しない・7m 以上・1 未満 → 1.0', [l.rule, l.coef], ['ロ', 1]);
  const l2 = coefficient(win({ parts: [{ d: 6.99, h: 20 }] }), 'res');
  check('7m 未満で 0 以上 1 未満はそのまま', [l2.rule, l2.coef > 0 && l2.coef < 1], ['', true]);
  const i5 = coefficient(win({ parts: [{ d: 5, h: 50 }] }), 'ind');
  check('工業系の閾値 5m → ロ', [i5.rule, i5.coef], ['ロ', 1]);
  const c4 = coefficient(win({ parts: [{ d: 4, h: 50 }] }), 'com');
  check('商業系の閾値 4m → ロ', [c4.rule, c4.coef], ['ロ', 1]);
}

// 3) 道・公園の幅、天窓 3 倍、縁側 0.7、上限 3.0
{
  const r = coefficient(win({ face: 'road', width: 4, parts: [{ d: 1, h: 5 }] }), 'res');
  near('道の反対側まで d = 1 + 4、比 1.0 → 4.6 → 上限 3.0', r.coef, 3);
  check('上限に当たった', r.capped, true);
  const p = coefficient(win({ face: 'park', width: 4, parts: [{ d: 1, h: 5 }] }), 'res');
  near('公園は幅の 1/2: d = 3、6×0.6−1.4', p.coef, 2.2);
  near('天窓 1.5 × 3 → 上限 3.0', coefficient(win({ skylight: true, parts: [{ d: 1, h: 4 }] }), 'com').coef, 3);
  near('天窓 0.4 × 3 = 1.2', coefficient(win({ skylight: true, parts: [{ d: 1.5, h: 5 }] }), 'res').coef, 1.2);
  near('縁側 1.6 × 0.7', coefficient(win({ engawa: true, parts: [{ d: 2, h: 4 }] }), 'res').coef, 1.12);
  near('縁側: ロ の 1.0 にも 0.7 を掛ける', coefficient(win({ engawa: true, parts: [{ d: 8, h: 40 }] }), 'res').coef, 0.7);
}

// 4) 居室の判定(令 19 条 3 項の表)
{
  const house = { floor: 12, use: 'house', relax: false, windows: [win({ area: 1.8, parts: [{ d: 2, h: 4 }] })] };
  const r = checkRoom(house, 'res');
  near('住宅 必要 12/7', r.required, 12 / 7);
  near('有効 1.8 × 1.6', r.eff, 2.88);
  check('住宅 収まる', r.ok, true);
  near('床面積の上限 2.88 × 7', maxFloor(house, 'res'), 2.88 * 7, 1e-9);
  const small = { ...house, windows: [win({ area: 1.0, parts: [{ d: 1, h: 4 }] })] };
  const s = checkRoom(small, 'res');
  check('住宅 1.0 × 0.1 = 0.1 → 足りない', [s.ok, Number(s.eff.toFixed(3))], [false, 0.1]);
  const s2 = checkRoom({ ...small, relax: true }, 'res');
  near('50 ルクスの照明で 1/10: 必要 1.2', s2.required, 1.2);
  // 表の割合
  check('割合 1/5 の項', USES.filter((u) => Math.abs(u.ratio - 0.2) < 1e-9).map((u) => u.id), ['kinder', 'nursery', 'school', 'music']);
  check('割合 1/10 の項', USES.filter((u) => Math.abs(u.ratio - 0.1) < 1e-9).map((u) => u.id), ['other-school', 'lounge']);
  check('用途地域 14 区分', ZONES.length, 14);
}

// 5) 小中学校の教室の緩和(1800 号 第一 第二号 ロ: 50cm 以上の部分で 1/7)
{
  const room = { floor: 64, use: 'school', relax: true, windows: [win({ area: 10, below50: 2, parts: [{ d: 20, h: 6 }] })] };
  const r = checkRoom(room, 'res');
  near('係数は上限 3.0', r.wins[0].coef, 3);
  near('有効(全体)30', r.eff, 30);
  near('有効(50cm 以上)24', r.eff50 ?? NaN, 24);
  const tight = { ...room, windows: [win({ area: 3.4, below50: 0.8, parts: [{ d: 8, h: 40 }] })] }; // 係数 ロ 1.0
  const t = checkRoom(tight, 'res');
  check('全体 3.4 ≥ 64/7 = 9.14 ではない → 足りない', t.ok, false);
  const na = needArea(tight, 'res', 0)!;
  near('必要な窓面積 = 64/7 ÷ 1.0 + 50cm 未満 0.8', na.area, 64 / 7 + 0.8, 1e-9);
  check('その面積で足りる', checkRoom({ ...tight, windows: [{ ...tight.windows[0], area: na.area }] }, 'res').ok, true);
}

// 6) 逆算: 境界線からあと何 m 離せば足りるか
{
  const room = { floor: 7, use: 'house', relax: false, windows: [win({ area: 2, parts: [{ d: 1, h: 5 }] })] };
  const s = needShift(room, 'res', 0)!;
  // 必要 1.0 → 係数 0.5 → 比 (0.5+1.4)/6 = 0.31667 → d = 1.5833 → あと 0.5833(1cm 刻みで 0.59)
  near('あと 0.59 m', s.shift, 0.59, 1e-9);
  check('その距離で足りる', checkRoom({ ...room, windows: [win({ area: 2, parts: [{ d: 1 + s.shift, h: 5 }] })] }, 'res').ok, true);
  check('0.58 m では足りない', checkRoom({ ...room, windows: [win({ area: 2, parts: [{ d: 1.58, h: 5 }] })] }, 'res').ok, false);
  const big = { ...room, floor: 100 };
  check('係数 3.0 でも足りないなら null', needShift(big, 'res', 0), null);
  const na = needArea(room, 'res', 0);
  check('係数 0 の窓は面積で足せない', na, null);
}

// 7) 2 室を 1 室とみなす(法 28 条 4 項)・告示 303 号 第三号
{
  const a = { floor: 10, use: 'house', relax: false, windows: [win({ area: 2, parts: [{ d: 2, h: 4 }] })] }; // 3.2
  const b = { floor: 8, use: 'house', relax: false, windows: [] };
  const c = checkCombined(a, b, 'res');
  near('ふすまで 1 室: 必要 18/7', c.required, 18 / 7);
  check('1 室とみなして収まる', c.ok, true);
  const w = wallOpening(a, b, 1.5, 'com');
  check('303 号 三号: 窓のある室が 18/7 以上 → 壁の開口 1.5 を有効', [w.ok, w.add], [true, 1.5]);
  near('窓のある室の有効(商業系 10×0.5−1 = 4.0 → 上限 3.0 × 2)', w.hostEff, 6);
  const rb = checkRoom({ ...b, extra: w.add }, 'com');
  check('奥の室は 1.5 ≥ 8/7 で収まる', rb.ok, true);
  const w2 = wallOpening({ ...a, windows: [win({ area: 0.6, parts: [{ d: 2, h: 4 }] })] }, b, 1.5, 'com');
  check('窓のある室が足りないと加えない', [w2.ok, w2.add], [false, 0]);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
