// 断面性能エンジン(src/lib/sectionGeom.ts)のテスト。  node scripts/test-section-geom.ts
// 答えは、閉じた式と、H 形鋼のカタログ(src/lib/hBeamCatalog.ts の値 = メーカーのカタログ)。
import { computeSection, rectGeom, circleGeom, pipeGeom, hGeom, boxGeom, angleGeom, channelGeom, teeGeom, compositeGeom, lipChannelGeom } from '../src/lib/sectionGeom.ts';
import { H_BEAM_CATALOG } from '../src/lib/hBeamCatalog.ts';

let bad = 0;
const near = (label: string, got: number, want: number, tolRel: number) => {
  const ok = Math.abs(got - want) <= Math.abs(want) * tolRel + 1e-9;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${got.toPrecision(6)} (want ${want} ±${(tolRel * 100).toFixed(2)}%)`);
};

// 長方形 100×200: A 20000、Ix = bh³/12、Zx = bh²/6、Zp = bh²/4
{
  const p = computeSection(rectGeom(100, 200))!;
  near('rect A', p.A, 20000, 1e-9);
  near('rect Ix', p.Ix, (100 * 200 ** 3) / 12, 1e-9);
  near('rect Iy', p.Iy, (200 * 100 ** 3) / 12, 1e-9);
  near('rect Zx', p.Zx, (100 * 200 ** 2) / 6, 1e-9);
  near('rect Zpx', p.Zpx, (100 * 200 ** 2) / 4, 1e-6);
  near('rect Zpy', p.Zpy, (200 * 100 ** 2) / 4, 1e-6);
  near('rect Ixy', p.Ixy + 1, 1, 1e-9);
}
// 円 d=100: I = πd⁴/64、Z = πd³/32、Zp = d³/6
{
  const p = computeSection(circleGeom(100))!;
  near('circle I', p.Ix, (Math.PI * 100 ** 4) / 64, 1e-9);
  near('circle Z', p.Zx, (Math.PI * 100 ** 3) / 32, 1e-9);
  near('circle Zp', p.Zpx, 100 ** 3 / 6, 1e-6);
}
// 鋼管 48.6×2.3(JIS G 3444): I 8.99 cm⁴・Z 3.70 cm³、Zp = (D³ − d³)/6
{
  const p = computeSection(pipeGeom(48.6, 2.3)!)!;
  near('pipe48.6 I', p.Ix, 89900, 0.01);
  near('pipe48.6 Z', p.Zx, 3700, 0.01);
  near('pipe48.6 Zp', p.Zpx, (48.6 ** 3 - 44 ** 3) / 6, 1e-6);
}
// 角形鋼管(JIS G 3466): □-50×50×2.3 A 4.252 cm²・I 15.9 cm⁴・Z 6.34 cm³ / □-100×100×3.2 A 12.13・I 187・Z 37.5 (角の丸みは外 2t・内 t とみなす)
{
  for (const [B, t, A, I, Z] of [[50, 2.3, 425.2, 159000, 6340], [100, 3.2, 1213, 1870000, 37500]] as const) {
    const p = computeSection(boxGeom(B, B, t, 2 * t, t)!)!;
    near(`□${B}×${t} A`, p.A, A, 0.015);
    near(`□${B}×${t} I`, p.Ix, I, 0.015);
    near(`□${B}×${t} Z`, p.Zx, Z, 0.015);
  }
}
// H 形鋼: カタログの全数で、寸法から計算した A・Ix・Iy・Zx・Zpx がカタログの値と 1.5% 以内
{
  let worst = { k: '', e: 0 };
  let n = 0;
  for (const e of H_BEAM_CATALOG) {
    const p = computeSection(hGeom(e.H, e.B, e.tw, e.tf, e.r ?? 0)!)!;
    const pairs: [string, number, number | undefined][] = [
      ['A', p.A / 100, e.A_cm2],
      ['Ix', p.Ix / 1e4, e.Ix_cm4],
      ['Iy', p.Iy / 1e4, e.Iy_cm4],
      ['Zx', p.Zx / 1e3, e.Zx_cm3],
      ['Zpx', p.Zpx / 1e3, e.Zpx_cm3],
    ];
    for (const [k, got, want] of pairs) {
      if (!want) continue;
      n++;
      const err = Math.abs(got - want) / want;
      if (err > worst.e) worst = { k: `${e.label} ${k} ${got.toFixed(3)} vs ${want}`, e: err };
      if (err > 0.015) { bad++; console.log(`NG  ${e.label} ${k} -> ${got.toFixed(3)} (catalog ${want})`); }
    }
  }
  console.log(`ok  H 形鋼 ${H_BEAM_CATALOG.length} 断面・${n} 値。最大の差 ${(worst.e * 100).toFixed(2)}%(${worst.k})`);
}
// 山形鋼 L-75×75×9(r1 8.5・r2 6): A 12.69 cm²、Ix 64.4 cm⁴、重心 cy 2.17 cm / L-50×50×6(r1 6.5・r2 4.5): A 5.644、Ix 12.6、cy 1.44
{
  const p = computeSection(angleGeom(75, 75, 9, 8.5, 6)!)!;
  near('L75×9 A', p.A, 1269, 0.01);
  near('L75×9 Ix', p.Ix, 644000, 0.015);
  near('L75×9 cy', p.cy, 21.7, 0.015);
  // 等辺山形の主軸: θ = 45°、Iu = Ix + |Ixy|
  near('L75×9 θ', Math.abs(p.thetaDeg), 45, 1e-6);
  const q = computeSection(angleGeom(50, 50, 6, 6.5, 4.5)!)!;
  near('L50×6 A', q.A, 564.4, 0.01);
  near('L50×6 Ix', q.Ix, 126000, 0.015);
}
// T 形(フィレットなし): B 200・H 100・tw 10・tf 20 → 手計算 A 4800、cy 66.67(下端から)、Ix 4,106,667
{
  const p = computeSection(teeGeom(200, 100, 10, 20)!)!;
  near('T A', p.A, 4800, 1e-9);
  near('T cy', p.cy, (4000 * 90 + 800 * 40) / 4800, 1e-9);
  const cy = (4000 * 90 + 800 * 40) / 4800;
  const Ix = (200 * 20 ** 3) / 12 + 4000 * (90 - cy) ** 2 + (10 * 80 ** 3) / 12 + 800 * (40 - cy) ** 2;
  near('T Ix', p.Ix, Ix, 1e-9);
  near('T ZxBot', p.ZxBot, Ix / cy, 1e-9);
}
// 組み合わせ: 2 本の長方形を離して置く = 平行軸の定理
{
  const p = computeSection(compositeGeom([{ x: -50, y: 100, w: 100, h: 20, sign: 1 }, { x: -50, y: -120, w: 100, h: 20, sign: 1 }]))!;
  near('2 plates Ix', p.Ix, 2 * ((100 * 20 ** 3) / 12 + 2000 * 110 ** 2), 1e-9);
  // 引く図形: 200×200 から 180×180 を引いた箱 = boxGeom(角なし)
  const q = computeSection(compositeGeom([{ x: -100, y: -100, w: 200, h: 200, sign: 1 }, { x: -90, y: -90, w: 180, h: 180, sign: -1 }]))!;
  const r = computeSection(boxGeom(200, 200, 10)!)!;
  near('hole = box Ix', q.Ix, r.Ix, 1e-9);
  near('hole = box Zp', q.Zpx, r.Zpx, 1e-6);
}
// 溝形鋼 [-150×75×6.5×10(r1 10): A 23.71 cm²、Ix 861 cm⁴(JIS はフランジにこう配があり、平行に置くと少しずれる)
{
  const p = computeSection(channelGeom(150, 75, 6.5, 10, 10)!)!;
  near('[150 A', p.A, 2371, 0.04);
  near('[150 Ix', p.Ix, 8610000, 0.04);
}
// 軽量リップ溝形鋼 C-100×50×20×2.3(JIS G 3350): A 5.172 cm²、Ix 80.7 cm⁴、Zx 16.1 cm³
{
  const p = computeSection(lipChannelGeom(100, 50, 20, 2.3)!)!;
  near('C100 A', p.A, 517.2, 0.02);
  near('C100 Ix', p.Ix, 807000, 0.02);
  near('C100 Zx', p.Zx, 16100, 0.02);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
