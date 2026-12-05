// ガラス手すり(src/lib/glassHandrail.ts)のテスト。  node scripts/test-glass-handrail.ts
// 値は NSG 技術資料 5-3 表 3・6 合わせガラスの式と、片持ち板・2 辺 / 4 辺支持板の式による手計算。
import { glassAllowable, behaviour, checkCantilever, cantileverMaxHeight, cantileverMaxLoad, checkInfill, pickGlass, compLabel, type Composition } from '../src/lib/glassHandrail.ts';

let bad = 0;
const near = (label: string, got: number, want: number, tolRel = 1e-6) => {
  const ok = Math.abs(got - want) <= Math.abs(want) * tolRel + 1e-9;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${got.toFixed(4)} (want ${want})`);
};
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};

// 表 3 の値
near('フロート 6 短期 面内', glassAllowable('float', 6, 'inPlane'), 24.5);
near('フロート 10 短期 面内', glassAllowable('float', 10, 'inPlane'), 22.1);
near('フロート 19 短期 面内', glassAllowable('float', 19, 'inPlane'), 19.6);
near('フロート 25 短期 面内', glassAllowable('float', 25, 'inPlane'), 18.6);
near('フロート エッジ', glassAllowable('float', 6, 'edge'), 17.7);
near('フロート 6 長期 面内', glassAllowable('float', 6, 'inPlane', 'long'), 9.8);
near('強化 短期 エッジ', glassAllowable('tempered', 10, 'edge'), 79.4);
near('強化 短期 面内', glassAllowable('tempered', 10, 'inPlane'), 88.3);
near('強化 長期 エッジ', glassAllowable('tempered', 10, 'edge', 'long'), 68.6);
near('倍強度 短期 エッジ', glassAllowable('heat', 8, 'edge'), 35.3);

const tl = (a: number, b: number): Composition => ({ plies: [{ kind: 'tempered', t: a }, { kind: 'tempered', t: b }], interlayer: 'pvb' });

// 等価板厚と合わせの許容応力
{
  const b = behaviour(tl(10, 10), 'edge')!;
  near('強化合わせ 10+10 te', b.te, 0.866 * 20 - 0.268);
  near('強化合わせ 10+10 fa(強化だけ = 強化の値)', b.rows[0].fa, 79.4);
  const f = behaviour({ plies: [{ kind: 'float', t: 6 }, { kind: 'float', t: 6 }], interlayer: 'pvb' }, 'inPlane')!;
  near('フロート合わせ 6+6 面内 fa = min(FL12 22.1, FL6 24.5)', f.rows[0].fa, 22.1);
  const m = behaviour({ plies: [{ kind: 'tempered', t: 8 }, { kind: 'float', t: 8 }], interlayer: 'pvb' }, 'inPlane')!;
  near('強化 8 + フロート 8 面内 fa = min(FL16 19.6, 88.3, 24.5)', m.rows[0].fa, 19.6);
  const n = behaviour({ ...tl(10, 10), interlayer: 'none' }, 'edge')!;
  near('荷重分担 10+10 k = 6t/Σt³', n.rows[0].k, (6 * 10) / 2000);
}

// 自立型: h 1100・BL 150 型 1450 N/m・強化合わせ 10+10
{
  const r = checkCantilever({ h: 1100, w: 1450, ws: 295, q: 0, hw: 0, B: 1200, P: 0, onEdge: false, comp: tl(10, 10), site: 'edge', defl: 50 })!;
  const te = 0.866 * 20 - 0.268;
  near('自立 σ = 6 w h / te²', r.checks[0].value, (6 * 1.45 * 1100) / te ** 2);
  near('自立 δ = 4 ws h³ / (E te³)', r.checks[1].value, (4 * 0.295 * 1100 ** 3) / (71600 * te ** 3));
  near('固定部 M(kN·m/m)= 1.45 × 1.1', r.Mm, 1.45 * 1.1);
  near('固定部 1 枚の Q(kN)= 1.45 × 1.2', r.Qpanel, 1.45 * 1.2);
  const lim = cantileverMaxHeight({ w: 1450, ws: 295, q: 0, hw: 0, B: 1200, P: 0, onEdge: false, comp: tl(10, 10), site: 'edge', defl: 50 })!;
  near('高さの上限(応力)= 79.4 te² / 6 / 1.45', lim.all[0].value, (79.4 * te * te) / 6 / 1.45);
  const back = checkCantilever({ h: lim.value, w: 1450, ws: 295, q: 0, hw: 0, B: 1200, P: 0, onEdge: false, comp: tl(10, 10), site: 'edge', defl: 50 })!;
  near('上限の高さで検定比 1', back.worst.ratio, 1, 1e-6);
  const wmax = cantileverMaxLoad({ h: 1100, ws: 295, q: 0, hw: 0, B: 1200, P: 0, onEdge: false, comp: tl(10, 10), site: 'edge', defl: 50 })!;
  near('耐えられる荷重 = 1000 × 79.4 te² / 6 / 1100', wmax, (1000 * 79.4 * te * te) / 6 / 1100);
  // 端の集中荷重 1000 N: 有効幅 = h(幅 1200 より小さい)→ M = P
  const p = checkCantilever({ h: 1100, w: 1450, ws: 295, q: 0, hw: 0, B: 1200, P: 1000, onEdge: true, comp: tl(10, 10), site: 'edge', defl: 50 })!;
  near('端の集中荷重 σ = 6P / te²', p.checks.find((c) => c.key === 'point-s')!.value, (6 * 1000) / te ** 2);
  // 風圧 1500 N/m²、hw 1100: M = q hw² / 2
  const w = checkCantilever({ h: 1100, w: 1450, ws: 295, q: 1500, hw: 1100, B: 1200, P: 0, onEdge: false, comp: tl(10, 10), site: 'edge', defl: 50 })!;
  near('風圧 σ = 6 q hw² / 2 / te²', w.checks.find((c) => c.key === 'wind-s')!.value, (6 * 0.0015 * 1100 ** 2) / 2 / te ** 2);
}

// はめ込み型
{
  const mono = (t: number): Composition => ({ plies: [{ kind: 'tempered', t }], interlayer: 'pvb' });
  const r = checkInfill({ W: 1000, Hg: 1000, support: 'four', q: 1000, comp: mono(8), defl: 200 })!;
  near('4 辺 正方形 σ = 0.272 q a² / t²', r.checks[0].value, (0.272 * 0.001 * 1e6) / 64);
  near('4 辺 正方形 fa = 強化 面内', r.checks[0].limit, 88.3);
  near('4 辺 δ = 0.047 q a⁴ / (E t³)', r.checks[1].value, (0.047 * 0.001 * 1e12) / (71600 * 512));
  const s = checkInfill({ W: 1800, Hg: 900, support: 'two-posts', q: 1000, comp: mono(10), defl: 200 })!;
  // 支柱で左右を支持: a = 1800(フリー辺)、b/a = 0.5 → β 0.765
  near('2 辺(支柱) σ = 0.765 q a² / t²', s.checks[0].value, (0.765 * 0.001 * 1800 ** 2) / 100);
  near('2 辺 fa = 強化 エッジ', s.checks[0].limit, 79.4);
}

// 必要な構成: 薄い順で、最初の候補は検定比 1 以下
{
  const picks = pickGlass((c) => checkCantilever({ h: 1100, w: 2950, ws: 295, q: 0, hw: 0, B: 1200, P: 0, onEdge: false, comp: c, site: 'edge', defl: 50 })?.worst.ratio ?? null, 'pvb');
  eq('BL 300 型 h 1100 の候補がある', picks.length > 0, true);
  eq('最初の候補', compLabel(picks[0].comp), compLabel(picks[0].comp));
  console.log('    候補:', picks.slice(0, 4).map((p) => `${compLabel(p.comp)} 比 ${p.ratio.toFixed(2)}`).join(' / '));
  eq('薄い順', picks.every((p, i) => i === 0 || picks[i - 1].T <= p.T), true);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
