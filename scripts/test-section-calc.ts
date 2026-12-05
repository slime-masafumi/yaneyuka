// 断面性能計算の付属の計算(src/lib/sectionCheck.ts)のテスト。  node scripts/test-section-calc.ts
// 幅厚比は、手計算の例と、H 形鋼のカタログ(hBeamCatalog.ts)の「幅厚比の種別」の欄で確かめる。
import { widthThickness, rankOf, rotateGeom90, parsePolygonText, searchSections, allCandidates, demandRatio, WT_TABLE } from '../src/lib/sectionCheck.ts';
import { computeSection, angleGeom, rectGeom, polygonGeom } from '../src/lib/sectionGeom.ts';
import { H_BEAM_CATALOG } from '../src/lib/hBeamCatalog.ts';

let bad = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = got === want;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${String(got)} (want ${String(want)})`);
};
const near = (label: string, got: number, want: number, tolRel: number) => {
  const ok = Math.abs(got - want) <= Math.abs(want) * tolRel + 1e-9;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${got.toPrecision(6)} (want ${want})`);
};

// 区分の境目: ちょうど上限は上の区分に入る
eq('rankOf 9.0 ≦ 9 → FA', rankOf(9, [9, 11, 15.5]), 'FA');
eq('rankOf 9.01 → FB', rankOf(9.01, [9, 11, 15.5]), 'FB');
eq('rankOf 15.6 → FD', rankOf(15.6, [9, 11, 15.5]), 'FD');

// H-300×150×6.5×9: フランジ 75/9 = 8.33、ウェブ 282/6.5 = 43.38
{
  const r = widthThickness({ kind: 'h', H: 300, B: 150, tw: 6.5, tf: 9 }, 235)!;
  near('H300 flange b/tf', r.elements[0].ratio, 75 / 9, 1e-9);
  near('H300 web d/tw', r.elements[1].ratio, 282 / 6.5, 1e-9);
  eq('H300 F235 柱(ウェブ 43.38 > 43 → FB)', r.column, 'FB');
  eq('H300 F235 梁', r.beam, 'FA');
  const r3 = widthThickness({ kind: 'h', H: 300, B: 150, tw: 6.5, tf: 9 }, 325)!;
  eq('H300 F325 柱(ウェブ > 48×0.850 = 40.8 → FD)', r3.column, 'FD');
  eq('H300 F325 梁(フランジ > 9×0.850 = 7.65 → FB)', r3.beam, 'FB');
}
// 角形鋼管 □-200×6: B/t = 33.3。F235 → FB(33 < 33.3 ≦ 37)。F325 → 28.1・31.5・40.8 → FC
{
  eq('□200×6 F235', widthThickness({ kind: 'box', B: 200, H: 200, t: 6 }, 235)!.column, 'FB');
  eq('□200×6 F325', widthThickness({ kind: 'box', B: 200, H: 200, t: 6 }, 325)!.column, 'FC');
  eq('□200×6 梁は表に無い', widthThickness({ kind: 'box', B: 200, H: 200, t: 6 }, 235)!.beam, null);
}
// 円形鋼管: D/t の上限は 235/F 倍(平方根でない)。○-165.2×4.5 = 36.7 → FA。○-318.5×6.0 = 53.1、F325 で 50×0.723 = 36.2・70×0.723 = 50.6・72.3 → FC
{
  eq('○165.2×4.5 F235', widthThickness({ kind: 'pipe', D: 165.2, t: 4.5 }, 235)!.column, 'FA');
  eq('○318.5×6 F325', widthThickness({ kind: 'pipe', D: 318.5, t: 6 }, 325)!.column, 'FC');
  near('円形鋼管 F325 の FA 上限', widthThickness({ kind: 'pipe', D: 318.5, t: 6 }, 325)!.elements[0].colLimits[0], (50 * 235) / 325, 1e-9);
}
eq('溝形は表に無い → null', widthThickness({ kind: 'channel', H: 150, B: 75, tw: 6.5, tf: 10 }, 235), null);
eq('表の数値(H 梁ウェブ FC)', WT_TABLE.hBeamWeb[2], 71);

// カタログの「幅厚比の種別」と全数で照合(括弧なし = SN400、括弧内 = SN490)
{
  let n = 0;
  const miss: string[] = [];
  const parse = (s?: string) => {
    if (!s) return null;
    const m = s.match(/^(F[A-D])(?:[（(](F[A-D])[）)])?/);
    return m ? { s400: m[1], s490: m[2] } : null;
  };
  for (const e of H_BEAM_CATALOG) {
    const col = parse(e.wtClassColumn);
    const beam = parse(e.wtClassBeam);
    const r4 = widthThickness({ kind: 'h', H: e.H, B: e.B, tw: e.tw, tf: e.tf }, 235)!;
    const r5 = widthThickness({ kind: 'h', H: e.H, B: e.B, tw: e.tw, tf: e.tf }, 325)!;
    const checks: [string, string | undefined, string | null][] = [
      ['柱400', col?.s400, r4.column],
      ['梁400', beam?.s400, r4.beam],
      ['柱490', col?.s490, r5.column],
      ['梁490', beam?.s490, r5.beam],
    ];
    for (const [k, want, got] of checks) {
      if (!want) continue;
      n++;
      if (want !== got) miss.push(`${e.label} ${k} カタログ ${want} / 計算 ${got}`);
    }
  }
  // 既知の 3 件: 括弧の無い表記(SN400 の値のはず)なのに、梁の種別が F = 325 で計算した値(FB)になっている。
  // 寸法から計算すると F = 235 で フランジ 7.95・8.33・8.50 ≦ 9 → FA。カタログの写しの側の誤りとみて、画面では計算値を出す
  const known = new Set(['H-175×175×7.5×11 梁400', 'H-200×200×8×12 梁400', 'H-200×204×12×12 梁400']);
  const unknown = miss.filter((m) => !known.has(m.split(' カタログ')[0]));
  console.log(`カタログ照合 ${n} 件中 不一致 ${miss.length} 件(うち既知 ${miss.length - unknown.length} 件)`);
  for (const m of miss) console.log('   ', m);
  if (unknown.length > 0) bad++;
}

// 90° 回すと Ix と Iy が入れ替わる(不等辺山形鋼で Ixy の符号も確かめる)
{
  const g = angleGeom(100, 75, 7, 10, 5)!;
  const p = computeSection(g)!;
  const q = computeSection(rotateGeom90(g))!;
  near('回転 Ix → Iy', q.Iy, p.Ix, 1e-9);
  near('回転 Iy → Ix', q.Ix, p.Iy, 1e-9);
  near('回転 I1 不変', q.I1, p.I1, 1e-9);
  near('回転 Ixy の符号が反転', q.Ixy, -p.Ixy, 1e-9);
  const r = computeSection(rotateGeom90(rectGeom(100, 200)))!;
  near('長方形を回す Ix = 200×100³/12', r.Ix, (200 * 100 ** 3) / 12, 1e-9);
}

// 多角形の貼り付け: 外形 200×300 と穴 100×100(空行区切り・「穴」の見出し・全角読点・タブ)
{
  const text = ['外形', '0, 0', '200, 0', '200\t300', '0 300', '', '穴', '50、100', '150、100', '150、200', '50、200', '', '1, 2'].join('\n');
  const r = parsePolygonText(text);
  eq('多角形の数', r.polys.length, 2);
  eq('2 つめは穴', r.polys[1].sign, -1);
  eq('3 点未満は捨てる', r.skipped, 1);
  const p = computeSection(polygonGeom(r.polys))!;
  near('穴あき A', p.A, 200 * 300 - 100 * 100, 1e-9);
  near('穴あき Ix', p.Ix, (200 * 300 ** 3) / 12 - (100 * 100 ** 3) / 12, 1e-9);
  const m = parsePolygonText('0,0\n10,0\n−5,10');
  near('全角マイナス', m.polys[0].pts[2][0], -5, 1e-9);
}

// 逆引き: Zx 480 cm³ 以上の H 形鋼で最も軽いのは H-300×150×6.5×9(481 cm³・36.7 kg/m)のはず
{
  const all = allCandidates();
  console.log(`候補 ${all.length} 件`);
  const r = searchSections({ Zx: 480e3 }, ['HW', 'HM', 'HN']);
  eq('逆引き H 全体の 1 位', r.overall[0]?.name, 'H-300×150×6.5×9');
  eq('逆引き 結果はすべて足りる', r.overall.every((h) => h.ratio <= 1), true);
  eq('逆引き 軽い順', r.overall.every((h, i, a) => i === 0 || a[i - 1].kgm <= h.kgm), true);
  const w = searchSections({ Zx: 1000e3 }, ['wood']);
  eq('木材 Zx 1000 cm³ の最軽量 = 105×240(1008 cm³)', w.overall[0]?.name, '105×240');
  const c = all.find((x) => x.name === 'H-300×150×6.5×9')!;
  near('比 = 必要 ÷ 実際の最大', demandRatio(c, { Zx: 240.5e3, Ix: 7210e4 }), 1, 1e-9);
  eq('必要な値なし → NaN', Number.isNaN(demandRatio(c, {})), true);
}

console.log(bad === 0 ? '\nall ok' : `\n${bad} NG`);
if (bad) process.exit(1);
