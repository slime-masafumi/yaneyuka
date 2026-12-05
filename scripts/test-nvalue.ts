// N値計算(src/lib/nvalue.ts)のテスト。  node scripts/test-nvalue.ts
import {
  pickJoint,
  jointMargin,
  nValue,
  wallValue,
  braceCorrection,
  pairCorrection,
  segBraceAt,
  computeSingle,
  defaultSingle,
  computeLine,
  validateLine,
  validateSingle,
  insertColumn,
  removeColumn,
  appendColumn,
  makeTemplate,
  rowsToCsv,
  sanitizeLine,
  emptySide,
  JOINT_SPECS,
  type Line,
  type SegSpec,
  type Storey,
} from '../src/lib/nvalue.ts';

let bad = 0;
const near = (label: string, got: number, want: number, tol = 1e-9) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${got.toFixed(4)}${ok ? '' : ` (want ${want})`}`);
};
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} -> ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
const sym = (n: number) => pickJoint(n)?.spec.sym ?? 'なし';

// ---- 仕様の選び方(日本木造住宅産業協会の計算例)
check('N=3.0 → (ち)', sym(3.0), '(ち)');
check('N=1.9 → (と)', sym(1.9), '(と)');
check('N=1.65 → (へ)', sym(1.65), '(へ)');
check('N=0.9 → (は)', sym(0.9), '(は)');
check('N=−0.35 → (い)', sym(-0.35), '(い)');
// 上限ちょうどはその仕様
const want = ['(い)', '(ろ)', '(は)', '(に)', '(ほ)', '(へ)', '(と)', '(ち)', '(り)', '(ぬ)'];
JOINT_SPECS.forEach((h, i) => check(`上限ちょうど N=${h.max} → ${want[i]}`, sym(h.max), want[i]));
JOINT_SPECS.slice(0, -1).forEach((h, i) => check(`上限 + 0.01 N=${(h.max + 0.01).toFixed(2)} → ${want[i + 1]}`, sym(h.max + 0.01), want[i + 1]));
check('N=5.61 → 仕様なし', sym(5.61), 'なし');
check('N=0.01 → (ろ)', sym(0.01), '(ろ)');
// 余裕
{
  const m = jointMargin(1.5);
  near('N=1.5 (ほ) の上限まで', m.up ?? NaN, 0.1);
  check('N=1.5 の次の仕様', m.next?.sym, '(へ)');
  near('N=1.5 (に) まで下げる量', m.down ?? NaN, 0.1);
  check('N=5.6 の次はなし', jointMargin(5.6).next, null);
  check('N=6.0 は仕様外', jointMargin(6.0).up, null);
}

// ---- 式
{
  // 平屋 出隅、2.5 と 0、筋かいなし → 2.5 × 0.8 − 0.4 = 1.6 → (ほ)
  const r = nValue({ kind: 'top', corner: true, A1: 2.5 });
  near('平屋 出隅 2.5 vs 0', r.N, 1.6);
  check('→ (ほ)', r.joint?.spec.sym, '(ほ)');
  near('引張力 1.6 × 5.3', r.tension, 1.6 * 5.3);
  check('式の表示', r.formula, 'N = 2.50 × 0.8 − 0.4 = 1.60');
  // 1階 その他 A1 = 2.0・A2 = 2.0 → 2.0×0.5 + 2.0×0.5 − 1.6 = 0.4 → (ろ)
  const r2 = nValue({ kind: 'first', corner: false, A1: 2.0, A2: 2.0 });
  near('1階 その他 A1=2 A2=2', r2.N, 0.4);
  check('→ (ろ)', r2.joint?.spec.sym, '(ろ)');
  // 1階 出隅 L = 1.0、2階 その他 L = 0.6
  near('1階 出隅 L', nValue({ kind: 'first', corner: true, A1: 0 }).L, 1.0);
  near('2階 その他 L', nValue({ kind: 'top', corner: false, A1: 0 }).L, 0.6);
  // マイナスは引張力 0
  const r3 = nValue({ kind: 'top', corner: false, A1: 0.5 });
  near('N = 0.5×0.5 − 0.6', r3.N, -0.35);
  near('N がマイナスの引張力', r3.tension, 0);
  check('マイナスの式', nValue({ kind: 'first', corner: false, A1: -0.5, A2: 1 }).formula, 'N = (−0.50) × 0.5 + 1.00 × 0.5 − 1.6 = −1.35');
  // top のとき A2 は使わない
  near('top は A2 を無視', nValue({ kind: 'top', corner: true, A1: 1, A2: 5 }).N, 0.4);
}

// ---- 筋かいの補正値
check('45×90 柱頭', braceCorrection('b45', 'single', 'top'), 0.5);
check('45×90 柱脚', braceCorrection('b45', 'single', 'foot'), -0.5);
check('30×90 柱頭', braceCorrection('b30', 'single', 'top'), 0.5);
check('90×90 柱頭', braceCorrection('b90', 'single', 'top'), 2);
check('90×90 柱脚', braceCorrection('b90', 'single', 'foot'), -2);
check('15×90 柱頭', braceCorrection('b15', 'single', 'top'), 0);
check('φ9 柱脚', braceCorrection('phi9', 'single', 'foot'), 0);
check('45×90 たすき', braceCorrection('b45', 'cross', 'top'), 0);
// 表3-14(国交省 確認申請・審査マニュアル)
{
  const S = (kind: 'b15' | 'phi9' | 'b30' | 'b45' | 'b90', at: 'top' | 'foot', mode: 'single' | 'cross' = 'single') => ({ kind, mode, at });
  near('片側だけ 90 柱脚', pairCorrection(S('b90', 'foot'), null).value, -2);
  near('柱頭 + 柱頭 30/45 = 1.0', pairCorrection(S('b30', 'top'), S('b45', 'top')).value, 1.0);
  near('柱頭 + 柱頭 90/90 = 4.0', pairCorrection(S('b90', 'top'), S('b90', 'top')).value, 4.0);
  near('柱頭 + 柱頭 15/90 = 2.0', pairCorrection(S('b15', 'top'), S('b90', 'top')).value, 2.0);
  near('柱脚 + 柱脚 = 0', pairCorrection(S('b90', 'foot'), S('b90', 'foot')).value, 0);
  near('柱頭 30 + 柱脚 30 = 0.5', pairCorrection(S('b30', 'top'), S('b30', 'foot')).value, 0.5);
  near('柱頭 30 + 柱脚 45 = 0', pairCorrection(S('b30', 'top'), S('b45', 'foot')).value, 0);
  near('柱脚 45 + 柱脚 30 = 0', pairCorrection(S('b45', 'foot'), S('b30', 'foot')).value, 0);
  near('柱頭 45 + 柱脚 30 = 0.5(順不同)', pairCorrection(S('b30', 'foot'), S('b45', 'top')).value, 0.5);
  near('柱頭 90 + 柱脚 30 = 1.5', pairCorrection(S('b90', 'top'), S('b30', 'foot')).value, 1.5);
  near('柱頭 90 + 柱脚 90 = 2.0', pairCorrection(S('b90', 'top'), S('b90', 'foot')).value, 2.0);
  near('柱頭 15 + 柱脚 30 = −0.5', pairCorrection(S('b15', 'top'), S('b30', 'foot')).value, -0.5);
  near('柱頭 15 + 柱脚 90 = 2.0(印字どおり・安全側)', pairCorrection(S('phi9', 'top'), S('b90', 'foot')).value, 2.0);
  near('片筋かい柱頭 90 + たすき = 2.0', pairCorrection(S('b90', 'top'), S('b45', 'top', 'cross')).value, 2.0);
  near('片筋かい柱脚 45 + たすき = 0', pairCorrection(S('b45', 'foot'), S('b30', 'top', 'cross')).value, 0);
  near('たすき + たすき = 0', pairCorrection(S('b45', 'top', 'cross'), S('b90', 'top', 'cross')).value, 0);
}
check('左下→右上: 左の柱は柱脚', segBraceAt('up', 'left'), 'foot');
check('左下→右上: 右の柱は柱頭', segBraceAt('up', 'right'), 'top');
check('左上→右下: 左の柱は柱頭', segBraceAt('down', 'left'), 'top');
check('左上→右下: 右の柱は柱脚', segBraceAt('down', 'right'), 'foot');

// ---- 1 本ずつ: 片側に 45×90 が柱頭で付くと A1 が +0.5
{
  const s = defaultSingle(); // 平屋 出隅、片側 合板 2.5
  const base = computeSingle(s);
  near('合板 2.5 だけの A1', base.a1.A, 2.5);
  const withBrace = computeSingle({ ...s, s2: { ...emptySide(), brace: 'b45', braceMode: 'single', at: 'top' } });
  // 左 2.5、右 筋かい 2.0 → 差 0.5、補正 +0.5 → A1 = 1.0
  near('合板 2.5 | 筋45 片 柱頭 の A1', withBrace.a1.A, 1.0);
  near('補正値 +0.5', withBrace.a1.corr, 0.5);
  const s3 = { ...s, s1: { ...s.s1, brace: 'b45' as const, braceMode: 'single' as const, at: 'top' as const } };
  // 左 合板 2.5 + 筋45 2.0 = 4.5、右 0 → 差 4.5 + 0.5 = 5.0
  near('合板 + 筋45 柱頭 の A1', computeSingle(s3).a1.A, 5.0);
  // 手入力の補正値
  near('補正値の手入力 0', computeSingle({ ...s3, corr1: 0 }).a1.A, 4.5);
  // 1階: 2階の柱の値が A2 に入る
  const f = computeSingle({ ...s, kind: 'first', corner: false, s1: { ...s.s1 }, u1: { ...emptySide(), layers: [{ preset: 'plywood', custom: 0 }, { preset: 'none', custom: 0 }] } });
  near('1階 その他 2.5 / 2.5', f.res.N, 2.5 * 0.5 + 2.5 * 0.5 - 1.6);
  // 平屋なのに2階の入力がある
  check('平屋で2階の入力 → 知らせる', validateSingle({ ...s, u1: { ...s.s1 } }).some((m) => m.text.includes('2階の柱の入力は計算に使っていません')), true);
  check('マイナスの壁倍率 → エラー', validateSingle({ ...s, s1: { ...s.s1, layers: [{ preset: 'custom', custom: -1 }, { preset: 'none', custom: 0 }] } }).some((m) => m.level === 'error'), true);
}

// ---- 壁倍率の合計(N値計算では頭打ちにしない。上限を入れたときだけ頭打ち)
{
  const w = { layers: [{ preset: 'plywood', custom: 0 }, { preset: 'none', custom: 0 }], brace: 'b45' as const, braceMode: 'cross' as const };
  const v = wallValue(w); // 2.5 + 4.0 = 6.5(実際の和)
  near('合板 + 筋45 たすき の和', v.raw, 6.5);
  near('既定は頭打ちにしない', v.used, 6.5);
  check('頭打ちの印なし', v.capped, false);
  near('上限 5 を入れると 5.0', wallValue(w, { on: true, value: 5 }).used, 5.0);
  near('上限 7 では 6.5 のまま', wallValue(w, { on: true, value: 7 }).used, 6.5);
  near('合板 + 筋45 片 = 4.5(頭打ちなし)', wallValue({ ...w, braceMode: 'single' }).used, 4.5);
  near('90×90 たすき 5.0', wallValue({ layers: [], brace: 'b90', braceMode: 'cross' }).used, 5.0);
  near('構造用せっこうボード A種 + GB', wallValue({ layers: [{ preset: 'sgbA', custom: 0 }, { preset: 'gb', custom: 0 }], brace: 'none', braceMode: 'single' }).used, 2.6);
}

// ---- 通りでまとめて: 柱 3 本、柱1–柱2 に 45×90 片(左下→右上)
{
  const seg = (b: SegSpec['brace'], lean: SegSpec['lean']): SegSpec => ({ layers: [{ preset: 'none', custom: 0 }, { preset: 'none', custom: 0 }], brace: b, braceMode: 'single', lean });
  const st: Storey = {
    cols: [
      { id: 'a', x: 0, corner: true, corr: null },
      { id: 'b', x: 1820, corner: false, corr: null },
      { id: 'c', x: 3640, corner: true, corr: null },
    ],
    segs: [seg('b45', 'up'), seg('none', 'up')],
  };
  const line: Line = { name: 'X1', twoStorey: false, f1: st, f2: st };
  const { f1, f2 } = computeLine(line);
  check('平屋は2階の行なし', f2.length, 0);
  near('柱1 の補正値(柱脚)', f1[0].a.corr, -0.5);
  near('柱2 の補正値(柱頭)', f1[1].a.corr, 0.5);
  near('柱3 の補正値', f1[2].a.corr, 0);
  near('柱1 A1 = 2.0 − 0.5', f1[0].res.A1, 1.5);
  near('柱2 A1 = 2.0 + 0.5', f1[1].res.A1, 2.5);
  near('柱1 N = 1.5×0.8 − 0.4', f1[0].res.N, 0.8);
  near('柱2 N = 2.5×0.5 − 0.6', f1[1].res.N, 0.65);
  check('柱2 → (ろ)', f1[1].res.joint?.spec.sym, '(ろ)');
  // 向きを逆にすると符号が入れ替わる
  const rev = computeLine({ ...line, f1: { ...st, segs: [seg('b45', 'down'), seg('none', 'up')] } }).f1;
  near('逆向き 柱1 +0.5', rev[0].a.corr, 0.5);
  near('逆向き 柱2 −0.5', rev[1].a.corr, -0.5);
  // 両側に片筋かい(柱2 の左は柱頭、右の区間 左上→右下 は柱2 の柱頭)→ 和 +1.0
  const both = computeLine({ ...line, f1: { ...st, segs: [seg('b45', 'up'), seg('b45', 'down')] } }).f1;
  near('両側 柱頭 + 柱頭 = +1.0', both[1].a.corr, 1.0);
  near('両側 差 0 + 1.0', both[1].res.A1, 1.0);
  check('両側の筋かい → 要確認は出さない', validateLine({ ...line, f1: { ...st, segs: [seg('b45', 'up'), seg('b45', 'down')] } }).some((m) => m.text.includes('要確認')), false);
  // 両側 柱脚 + 柱脚(左の区間 左上→右下・右の区間 左下→右上)→ 0(和の −1.0 ではない)
  const feet = computeLine({ ...line, f1: { ...st, segs: [seg('b45', 'down'), seg('b45', 'up')] } }).f1;
  near('両側 柱脚 + 柱脚 = 0', feet[1].a.corr, 0);
  // 同じ向き(左下→右上が 2 枚)→ 柱2 は左の区間で柱頭・右の区間で柱脚 → 表の欄 45/45 = 0.5
  const same = computeLine({ ...line, f1: { ...st, segs: [seg('b45', 'up'), seg('b45', 'up')] } }).f1;
  near('柱頭 45 + 柱脚 45 = 0.5', same[1].a.corr, 0.5);
  // 手入力
  const man = computeLine({ ...line, f1: { ...st, cols: st.cols.map((c, i) => (i === 0 ? { ...c, corr: 0 } : c)) } }).f1;
  near('手入力の補正値 0', man[0].a.corr, 0);
  check('手入力の印', man[0].a.manual, true);
}

// ---- 2 階建ての通り: 1階の柱の A2 は同じ位置の2階の柱から
{
  const line = makeTemplate('example');
  const { f1, f2 } = computeLine(line);
  check('例の柱の数 1階 / 2階', [f1.length, f2.length], [6, 6]);
  // 1階 柱1(出隅): 右 合板 2.5 + 筋45 片 = 4.5、柱脚 −0.5 → A1 4.0。2階 柱1: 2.5 → A2 2.5
  near('例 1階 柱1 A1', f1[0].res.A1, 4.0);
  near('例 1階 柱1 A2', f1[0].res.A2, 2.5);
  near('例 1階 柱1 N = 4.0×0.8 + 2.5×0.8 − 1.0', f1[0].res.N, 4.2);
  check('例 1階 柱1 → (り)', f1[0].res.joint?.spec.sym, '(り)');
  near('例 2階 柱1 N = 2.5×0.8 − 0.4', f2[0].res.N, 1.6);
  // 1階 柱2(その他): 左 4.5(柱頭 +0.5)、右 0 → A1 5.0。2階 柱2: 2.5 → N = 2.5 + 1.25 − 1.6
  near('例 1階 柱2 N', f1[1].res.N, 2.15);
  check('例 1階 柱2 → (と)', f1[1].res.joint?.spec.sym, '(と)');
  check('例 は検証エラーなし', validateLine(line).filter((m) => m.level === 'error').length, 0);
  // 2階の柱が無い位置の1階の柱は A2 = 0
  const noUp: Line = { ...line, f2: removeColumn(line.f2, 1) };
  const r = computeLine(noUp).f1;
  check('2階の柱を外すと aboveId なし', r[1].aboveId, null);
  near('そのとき A2 = 0', r[1].res.A2, 0);
  // 平屋にすると1階は平屋の式
  const flat = computeLine({ ...line, twoStorey: false }).f1;
  near('平屋にした 柱1 N = 4.0×0.8 − 0.4', flat[0].res.N, 2.8);
  check('平屋で2階の入力 → 知らせる', validateLine({ ...line, twoStorey: false }).some((m) => m.text.includes('計算に使っていません')), true);
}

// ---- 柱の追加・削除
{
  const st = makeTemplate('m4-1').f1;
  const ins = insertColumn(st, 1365);
  check('間に足す: 柱 6 本・区間 5', [ins.cols.length, ins.segs.length], [6, 5]);
  check('足した柱の位置', ins.cols[2].x, 1365);
  check('分けた区間は同じ壁', [ins.segs[1].layers[0].preset, ins.segs[2].layers[0].preset], ['plywood', 'plywood']);
  check('同じ位置には足さない', insertColumn(st, 910).cols.length, 5);
  const rm = removeColumn(st, 2);
  check('間を外す: 柱 4・区間 3', [rm.cols.length, rm.segs.length], [4, 3]);
  const rm0 = removeColumn(st, 0);
  check('左端を外すと新しい左端が出隅', rm0.cols[0].corner, true);
  check('2 本は残す', removeColumn(removeColumn(removeColumn(rm0, 0), 0), 0).cols.length, 2);
  const ap = appendColumn(st, 910);
  check('右端に足す', [ap.cols.length, ap.cols[5].x, ap.cols[5].corner, ap.cols[4].corner], [6, 4550, true, false]);
  const bad1: Storey = { ...st, cols: st.cols.map((c, i) => (i === 2 ? { ...c, x: 100 } : c)) };
  check('位置が逆順 → エラー', validateLine({ name: 'X', twoStorey: false, f1: bad1, f2: st }).some((m) => m.level === 'error'), true);
}

// ---- CSV と保存データ
{
  const line = makeTemplate('example');
  const { f1, f2 } = computeLine(line);
  const csv = rowsToCsv(line.name, [...f2, ...f1]);
  check('CSV は BOM 付き', csv.charCodeAt(0), 0xfeff);
  check('CSV の行数(見出し + 12)', csv.trim().split('\r\n').length, 13);
  check('CSV の 1 行目', csv.slice(1).split('\r\n')[0].split(',').slice(0, 3), ['通り', '階', '柱']);
  const back = sanitizeLine(JSON.parse(JSON.stringify(line)));
  check('保存データを戻すと同じ N値', back ? computeLine(back).f1.map((r) => r.res.N.toFixed(2)) : null, f1.map((r) => r.res.N.toFixed(2)));
  check('壊れたデータは null', sanitizeLine({ f1: 1 }), null);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
