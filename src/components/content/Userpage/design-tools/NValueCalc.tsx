'use client';
/**
 * 構造 › N値計算。木造軸組の柱頭・柱脚の接合部の仕様(告示1460号 表三 (い)〜(ぬ))を N値計算法で選ぶ。
 * 「1 本ずつ」と、通り 1 本ぶんの柱をまとめて出す「通りでまとめて」の 2 つ。計算は src/lib/nvalue.ts。2026-12-06
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ResultRow } from '@/components/ui/Sheet';
import DtResult from './DtResult';
import {
  BRACE_TYPES,
  DEFAULT_CAP,
  HOLDDOWN_FROM,
  JOINT_SPECS,
  LINE_TEMPLATES,
  TENSION_PER_N,
  WALL_CAP,
  WALL_PRESETS,
  appendColumn,
  computeLine,
  computeSingle,
  defaultSingle,
  f2,
  fsign,
  insertColumn,
  makeTemplate,
  newId,
  removeColumn,
  rowsToCsv,
  sanitizeLine,
  sanitizeSingle,
  segBraceAt,
  validateLine,
  validateSingle,
  wallValue,
  type BraceAt,
  type BraceKind,
  type CapOpt,
  type Layer,
  type Lean,
  type Line,
  type LineCol,
  type LineRow,
  type Msg,
  type NResult,
  type SegSpec,
  type SideSpec,
  type Single,
  type Storey,
  type WallSpec,
} from '@/lib/nvalue';

const field = 'w-full text-[12px] px-2 py-1.5';
const small = 'text-[12px] px-1 py-0.5';
const label = 'block text-[11px] font-bold text-gray-700 mb-1';
const sub = 'block text-[10px] text-gray-500 mb-1';
const box = 'bg-gray-50 p-3 border border-[#3b3b3b] space-y-2';
const btn = 'text-[11px] px-2 py-1 border border-gray-300 bg-white text-gray-600 hover:border-[#2f6f5e] hover:text-[#2f6f5e]';
const NG = '#b4402f';
const OK = '#2f6f5e';

const STORE_KEY = 'yy-nvalue:v1';

type Mode = 'single' | 'line';
type Unit = 'mm' | 'module';
const MODES: { id: Mode; label: string; desc: string }[] = [
  { id: 'single', label: '1 本ずつ', desc: '柱 1 本の左右の壁と筋かいを選んで、N値と接合部の仕様を出す' },
  { id: 'line', label: '通りでまとめて', desc: '通り 1 本の柱の位置と壁を入れて、1階・2階のすべての柱の N値を一度に出す' },
];

const fmtMm = (x: number) => (Number.isFinite(x) ? Math.round(x).toLocaleString('ja-JP') : '—');

// ---------------------------------------------------------------- 入力の部品

/** 数字の入力。途中の「1.」や空欄でも打ちやすいように、文字のまま持って数字になったら返す */
function NumField({ value, set, step = '0.1', cls = field, aria, min }: { value: number; set: (v: number) => void; step?: string; cls?: string; aria?: string; min?: number }) {
  const [t, setT] = useState(String(value));
  const [prev, setPrev] = useState(value);
  // 外から値が変わったとき(テンプレート・単位の切り替え)だけ文字を合わせる
  if (prev !== value) {
    setPrev(value);
    if (Number(t) !== value) setT(String(value));
  }
  return (
    <input
      type="number"
      step={step}
      min={min}
      value={t}
      aria-label={aria}
      onChange={(e) => {
        setT(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(n)) set(n);
      }}
      className={cls}
    />
  );
}

/** 空欄 = 自動(null)にできる数字の入力 */
function OptNum({ value, set, placeholder, aria, cls = small }: { value: number | null; set: (v: number | null) => void; placeholder: string; aria: string; cls?: string }) {
  const [t, setT] = useState(value === null ? '' : String(value));
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    if (value === null ? t.trim() !== '' : Number(t) !== value) setT(value === null ? '' : String(value));
  }
  return (
    <input
      type="number"
      step="0.5"
      value={t}
      placeholder={placeholder}
      aria-label={aria}
      onChange={(e) => {
        setT(e.target.value);
        if (e.target.value.trim() === '') return set(null);
        const n = Number(e.target.value);
        if (Number.isFinite(n)) set(n);
      }}
      className={cls}
    />
  );
}

function LayerPicker({ l, set, name }: { l: Layer; set: (l: Layer) => void; name: string }) {
  return (
    <div className="space-y-1">
      <select value={l.preset} onChange={(e) => set({ ...l, preset: e.target.value })} className={field} aria-label={name}>
        {WALL_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      {l.preset === 'custom' && (
        <div className="flex items-center gap-1">
          <NumField value={l.custom} set={(v) => set({ ...l, custom: v })} cls={`${small} w-20`} aria={`${name}の壁倍率`} step="0.1" />
          <span className="text-[10px] text-[#b4402f]">倍(要確認: 大臣認定・告示の値を入れる)</span>
        </div>
      )}
    </div>
  );
}

/** 壁(面材 2 層 + 筋かい)。筋かいの付き方の選び方は dir で差し込む */
function WallFields({ w, up, dir, cap }: { w: WallSpec; up: (p: Partial<WallSpec>) => void; dir: React.ReactNode; cap: CapOpt }) {
  const v = wallValue(w, cap);
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1">
        {w.layers.map((l, i) => (
          <LayerPicker key={i} l={l} name={`面材・塗り壁 ${i + 1}`} set={(nl) => up({ layers: w.layers.map((x, j) => (j === i ? nl : x)) })} />
        ))}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-1">
        <select value={w.brace} onChange={(e) => up({ brace: e.target.value as BraceKind })} className={field} aria-label="筋かい">
          {BRACE_TYPES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
              {b.id !== 'none' ? `(片 ${b.single.toFixed(1)} / たすき ${b.cross.toFixed(1)})` : ''}
            </option>
          ))}
        </select>
        <select value={w.braceMode} onChange={(e) => up({ braceMode: e.target.value as WallSpec['braceMode'] })} className={field} disabled={w.brace === 'none'} aria-label="片筋かい・たすき掛け">
          <option value="single">片</option>
          <option value="cross">たすき</option>
        </select>
      </div>
      {w.brace !== 'none' && w.braceMode === 'single' && dir}
      <p className="text-[10px] text-gray-500 font-mono">
        壁倍率 {v.text}
        {v.negative && <span className="text-[#b4402f]"> · マイナスは 0 で計算</span>}
      </p>
    </div>
  );
}

function SideEditor({ title, s, set, cap }: { title: string; s: SideSpec; set: (s: SideSpec) => void; cap: CapOpt }) {
  const up = (p: Partial<SideSpec>) => set({ ...s, ...p });
  return (
    <div className="space-y-1">
      <span className={sub}>{title}</span>
      <WallFields
        w={s}
        up={up}
        cap={cap}
        dir={
          <div className="grid grid-cols-2 gap-1">
            {(['top', 'foot'] as BraceAt[]).map((a) => (
              <button key={a} type="button" onClick={() => up({ at: a })} className={`text-[11px] px-2 py-1 border bg-white ${s.at === a ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold' : 'border-gray-300 text-gray-600'}`} aria-pressed={s.at === a}>
                {a === 'top' ? 'この柱の柱頭側に付く' : 'この柱の柱脚側に付く'}
              </button>
            ))}
          </div>
        }
      />
    </div>
  );
}

function LeanPicker({ lean, set }: { lean: Lean; set: (l: Lean) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {(['up', 'down'] as Lean[]).map((l) => (
        <button key={l} type="button" onClick={() => set(l)} className={`text-[11px] px-2 py-1 border bg-white ${lean === l ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold' : 'border-gray-300 text-gray-600'}`} aria-pressed={lean === l}>
          {l === 'up' ? '左下 → 右上 ／' : '左上 → 右下 ＼'}
        </button>
      ))}
    </div>
  );
}

function Msgs({ list }: { list: Msg[] }) {
  if (!list.length) return null;
  return (
    <ul className="text-[10px] space-y-0.5 border-l border-[#b4402f] pl-2">
      {list.map((m, i) => (
        <li key={i} className={m.level === 'error' ? 'text-[#b4402f]' : 'text-gray-500'}>
          {m.level === 'error' ? '入力を確かめてください: ' : '※ '}
          {m.text}
        </li>
      ))}
    </ul>
  );
}

function CapBox({ cap, set }: { cap: CapOpt; set: (c: CapOpt) => void }) {
  return (
    <details className={box}>
      <summary className="text-[11px] font-bold text-gray-700 cursor-pointer">壁倍率の合計の上限({cap.on ? `${f2(cap.value, 1)} で頭打ち` : '頭打ちにしない'})</summary>
      <label className="flex items-center gap-1 text-[11px]">
        <input type="checkbox" checked={cap.on} onChange={(e) => set({ ...cap, on: e.target.checked })} /> 面材と筋かいを足した値を上限で頭打ちにする
      </label>
      {cap.on && (
        <div className="flex items-center gap-1">
          <NumField value={cap.value} set={(v) => set({ ...cap, value: v })} cls={`${small} w-20`} aria="壁倍率の上限" step="0.5" min={0} />
          <span className="text-[10px] text-gray-500">倍(壁量計算の上限 {WALL_CAP.toFixed(1)}・令46条 2025 年改正)</span>
        </div>
      )}
      <p className="text-[10px] text-gray-500">N値計算では、面材と筋かいを併用した壁は倍率を足した実際の和を使い、頭打ちにしません(既定)。壁量計算の壁倍率の上限は 2025 年 4 月施行の改正で 5 倍から 7 倍になりました。審査機関の指示で頭打ちにするときだけ入れてください。</p>
    </details>
  );
}

// ---------------------------------------------------------------- 表と注記(共通)

function JointTable({ n, counts }: { n?: number; counts?: number[] }) {
  const cur = n === undefined ? -2 : JOINT_SPECS.findIndex((h) => n <= h.max + 1e-9);
  return (
    <table className="w-full text-[11px] border-collapse">
      <thead>
        <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
          <th className="text-left py-1 font-normal w-[38px]">記号</th>
          <th className="text-left py-1 font-normal">接合部の仕様(告示1460号 表三)</th>
          <th className="text-right py-1 font-normal whitespace-nowrap">N値の上限</th>
          <th className="text-right py-1 font-normal whitespace-nowrap">引張力の目安</th>
          {counts && <th className="text-right py-1 font-normal whitespace-nowrap w-[48px]">本数</th>}
        </tr>
      </thead>
      <tbody>
        {JOINT_SPECS.map((h, i) => (
          <tr key={h.sym} className={`border-b border-gray-200 ${cur === i ? 'font-bold text-[#2f6f5e]' : counts && !counts[i] ? 'text-gray-400' : ''}`}>
            <td className="py-1">{h.sym}</td>
            <td className="py-1">{h.spec}</td>
            <td className="py-1 text-right font-mono whitespace-nowrap">{i === 0 ? 'N ≦ 0.0' : `≦ ${h.max.toFixed(Math.round(h.max * 100) % 10 ? 2 : 1)}`}</td>
            <td className="py-1 text-right font-mono whitespace-nowrap">{i === 0 ? '—' : `${(h.max * TENSION_PER_N).toFixed(1)} kN`}</td>
            {counts && <td className="py-1 text-right font-mono">{counts[i] || ''}</td>}
          </tr>
        ))}
        <tr className={`border-b border-gray-200 ${cur === -1 ? 'font-bold' : ''}`} style={{ color: cur === -1 || (counts && counts[JOINT_SPECS.length]) ? NG : undefined }}>
          <td className="py-1">—</td>
          <td className="py-1">告示の仕様にない → 構造計算(許容応力度計算など)で引抜き力を求めて金物を決める</td>
          <td className="py-1 text-right font-mono whitespace-nowrap">N &gt; 5.6</td>
          <td className="py-1 text-right font-mono whitespace-nowrap">29.7 kN 超</td>
          {counts && <td className="py-1 text-right font-mono">{counts[JOINT_SPECS.length] || ''}</td>}
        </tr>
      </tbody>
    </table>
  );
}

function Notes() {
  return (
    <div className="text-[10px] text-gray-500 space-y-1 border-t border-[#3b3b3b] pt-2">
      <p>
        <b>考え方</b> 耐力壁が水平力を受けると、壁の端の柱に引抜き力がかかります。N値はその引抜き力を「壁倍率 1 の壁(1.96 kN/m)の高さ 2.7 m ぶん = 5.3 kN」を 1 として表した数です。平屋の柱・2階建ての2階の柱は N = A1 × B1 − L、2階建ての1階の柱は上の2階の柱の分も足して N = A1 × B1 + A2 × B2 − L。A1 = その柱の両側の軸組の壁倍率の差 + 筋かいの補正値、A2 = その柱に連続する2階の柱の同じ値。B は出隅 0.8・その他 0.5(周りの部材の押さえ効果)、L は出隅 0.4・その他 0.6(平屋・2階)、出隅 1.0・その他 1.6(2階建ての1階)で、鉛直荷重の押さえ効果です。出た N値で表三の仕様を選び、その柱の柱頭と柱脚の両方に同じ仕様を使います。
      </p>
      <p>
        <b>筋かいの補正値</b> 片筋かいは、圧縮側で柱を押し上げる・押し下げる分を足し引きします。30×90・45×90 は柱頭側に付けば +0.5・柱脚側なら −0.5、90×90 は ±2.0、15×90・鉄筋 φ9・たすき掛けは 0。左下 → 右上の片筋かいは、左の柱の柱脚・右の柱の柱頭に付きます。柱の両側に筋かいがあるときは、国土交通省の確認申請・審査マニュアル 表3-14 によります: 両側とも柱頭側は和、両側とも柱脚側は 0、一方が柱頭側・他方が柱脚側は専用の欄(30×90 どうし 0.5、90×90 どうし 2.0 など。和にはならない)、片筋かいとたすき掛けは片筋かいが柱頭側ならその値・柱脚側なら 0。柱頭側 15×90 と柱脚側 90×90 の欄はマニュアルの印字が「2」なので、安全側の 2.0 を使っています。2階の柱が1階の柱と同じ位置に無いときは A2 = 0 です(ずれている場合は解説書の按分による)。
      </p>
      <p>
        <b>出典</b> 平成12年建設省告示第1460号 第二号ただし書(N値計算法)・表三(接合部の仕様)。筋かいの補正値は国土交通省「2階建ての木造一戸建て住宅(軸組構法)等の確認申請・審査マニュアル」第3章 表3-14(2026-12-06 照合)。N値の上限は(財)日本住宅・木材技術センター「木造住宅の接合部の設計」の N値計算法の表で、日本木造住宅産業協会の計算例(N = 3.0 → (ち)、1.9 → (と)、1.65 → (へ)、0.9 → (は)、−0.35 → (い))で照合しています。壁倍率は建築基準法施行令第46条 表1(土塗り壁・木ずり・筋かい)と昭和56年建設省告示第1100号(構造用合板・構造用せっこうボード・せっこうボード)の代表値で、どれも書き換えられます。釘の種類・間隔・受材の仕様で倍率は変わるので、図面の仕様で確かめてください。
      </p>
      <p>
        <b>注意</b> 金物は表三の仕様と同等以上の性能のもの(Zマーク同等認定品など)を選びます。2025 年 4 月施行の改正で、横架材の上端相互の垂直距離が 3.2 m を超える階は引抜き力の割増(H/2.7)が加わりました。このツールは 3.2 m 以下を前提にしています。存在壁量に算入した準耐力壁等のうち倍率 1.5 を超えるものは、N値計算の対象に入れます(確認申請・審査マニュアル)。
      </p>
      <p>
        <b>見ていないもの</b> N値計算法は木造軸組の平屋・2階建てまで。3 階建て・許容応力度計算をする建物は対象外です。壁量計算(令46条)・壁の釣り合いよい配置(四分割法・偏心率)・床と屋根の水平構面・横架材の継手と仕口・引き寄せ金物のアンカーボルトと基礎(立上りの寸法・定着)の検討は別にしてください。枠組壁工法(2×4)は対象外です。この結果は検討の目安で、確認申請の図書の代わりではありません。
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- 1 本ずつ: 略図

function braceStroke(kind: BraceKind) {
  return kind === 'b90' ? 2.6 : kind === 'b45' ? 1.8 : kind === 'b30' ? 1.3 : 0.9;
}

/** 壁の 1 枚(立面)。単筋かいは lean の向きに 1 本、たすきは 2 本 */
function Panel({ x, y, w, h, wall, lean, cap, hatch }: { x: number; y: number; w: number; h: number; wall: WallSpec; lean: Lean; cap: CapOpt; hatch: string }) {
  const v = wallValue(wall, cap);
  const has = v.used > 0;
  const bs = braceStroke(wall.brace);
  return (
    <g>
      {has && <rect x={x} y={y} width={w} height={h} fill={`url(#${hatch})`} />}
      {wall.brace !== 'none' && (wall.braceMode === 'cross' || lean === 'up') && <line x1={x} y1={y + h} x2={x + w} y2={y} stroke="#3b3b3b" strokeWidth={bs} strokeDasharray={wall.brace === 'phi9' ? '3 2' : undefined} />}
      {wall.brace !== 'none' && (wall.braceMode === 'cross' || lean === 'down') && <line x1={x} y1={y} x2={x + w} y2={y + h} stroke="#3b3b3b" strokeWidth={bs} strokeDasharray={wall.brace === 'phi9' ? '3 2' : undefined} />}
      {w > 24 && (
        <>
          <rect x={x + w / 2 - 16} y={y + 4} width={32} height={13} fill="#fafaf8" />
          <text x={x + w / 2} y={y + 14} fontSize={10} textAnchor="middle" fontFamily="monospace" fill={has ? '#2b2b2b' : '#9a9a95'} fontWeight={has ? 700 : 400}>
            {has ? f2(v.used, 1) : '0'}
          </text>
        </>
      )}
      {w > 60 && v.short && (
        <text x={x + w / 2} y={y + h - 5} fontSize={8} textAnchor="middle" fill="#6b6b66">
          {v.short}
        </text>
      )}
    </g>
  );
}

function SingleDiagram({ s, res, cap }: { s: Single; res: NResult; cap: CapOpt }) {
  const W = 360;
  const cx = W / 2;
  const pw = 120;
  const h = 78;
  const two = s.kind === 'first';
  const yTop = 22;
  const y1 = two ? yTop + h : yTop; // 1階(または検討する階)の上端
  const yB = y1 + h;
  // 左の壁ではこの柱は右端: 柱頭に付く = 左下 → 右上。右の壁では左端: 柱頭に付く = 左上 → 右下
  const leanL = (a: BraceAt): Lean => (a === 'top' ? 'up' : 'down');
  const leanR = (a: BraceAt): Lean => (a === 'top' ? 'down' : 'up');
  const color = !res.joint ? NG : res.joint.index >= HOLDDOWN_FROM ? OK : '#2b2b2b';
  return (
    <svg viewBox={`0 0 ${W} ${yB + 34}`} className="w-full max-w-[420px]" role="img" aria-label="検討する柱と両側の壁の立面の略図">
      <defs>
        <pattern id="nv-hatch-single" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={6} stroke="#d6d6d0" strokeWidth={1} />
        </pattern>
      </defs>
      {two && (
        <g>
          <Panel x={cx - pw} y={yTop} w={pw} h={h} wall={s.u1} lean={leanL(s.u1.at)} cap={cap} hatch="nv-hatch-single" />
          <Panel x={cx} y={yTop} w={pw} h={h} wall={s.u2} lean={leanR(s.u2.at)} cap={cap} hatch="nv-hatch-single" />
          <line x1={cx - pw - 10} y1={yTop} x2={cx + pw + 10} y2={yTop} stroke="#2b2b2b" strokeWidth={2} />
          <line x1={cx} y1={yTop} x2={cx} y2={y1} stroke="#8a8a85" strokeWidth={2} />
          <text x={8} y={yTop + h / 2} fontSize={10} fill="#8a8a85">2階</text>
        </g>
      )}
      <Panel x={cx - pw} y={y1} w={pw} h={h} wall={s.s1} lean={leanL(s.s1.at)} cap={cap} hatch="nv-hatch-single" />
      <Panel x={cx} y={y1} w={pw} h={h} wall={s.s2} lean={leanR(s.s2.at)} cap={cap} hatch="nv-hatch-single" />
      <line x1={cx - pw - 10} y1={y1} x2={cx + pw + 10} y2={y1} stroke="#2b2b2b" strokeWidth={2} />
      <line x1={cx - pw - 10} y1={yB} x2={cx + pw + 10} y2={yB} stroke="#2b2b2b" strokeWidth={3} />
      {[cx - pw, cx + pw].map((x) => (
        <line key={x} x1={x} y1={two ? yTop : y1} x2={x} y2={yB} stroke="#8a8a85" strokeWidth={1.5} />
      ))}
      <line x1={cx} y1={y1} x2={cx} y2={yB} stroke={color} strokeWidth={3} />
      <text x={8} y={y1 + h / 2} fontSize={10} fill="#8a8a85">{two ? '1階' : s.kind === 'top' ? '検討する階' : ''}</text>
      {Array.from({ length: 22 }, (_, i) => (
        <line key={i} x1={cx - pw - 6 + i * 12} y1={yB} x2={cx - pw - 12 + i * 12} y2={yB + 6} stroke="#8a8a85" strokeWidth={0.6} />
      ))}
      <text x={cx} y={yB + 20} fontSize={10} textAnchor="middle" fontFamily="monospace" fill={color} fontWeight={700}>
        N {f2(res.N)} {res.joint ? res.joint.spec.sym : '仕様外'}
      </text>
      <text x={cx - pw / 2} y={yB + 20} fontSize={9} textAnchor="middle" fill="#8a8a85">左側</text>
      <text x={cx + pw / 2} y={yB + 20} fontSize={9} textAnchor="middle" fill="#8a8a85">右側</text>
      <text x={W - 6} y={y1 + 12} fontSize={9} textAnchor="end" fill="#8a8a85">{s.corner ? '出隅の柱' : 'その他の柱'}</text>
    </svg>
  );
}

// ---------------------------------------------------------------- 通り: 立面

function LineElevation({ line, f1, f2rows, cap, unit, mod }: { line: Line; f1: LineRow[]; f2rows: LineRow[]; cap: CapOpt; unit: Unit; mod: number }) {
  const two = line.twoStorey;
  const xsAll = [...line.f1.cols.map((c) => c.x), ...(two ? line.f2.cols.map((c) => c.x) : [])].filter(Number.isFinite);
  if (xsAll.length < 2) return null;
  const minX = Math.min(...xsAll);
  const maxX = Math.max(...xsAll);
  const W = 720;
  const padL = 46;
  const padR = 26;
  const sx = (W - padL - padR) / Math.max(maxX - minX, 1);
  const X = (x: number) => padL + (x - minX) * sx;
  const H = 96;
  const topLab = 46;
  const y2t = topLab;
  const y1t = two ? topLab + H : topLab;
  const y1b = y1t + H;
  const totalH = y1b + 66;
  const colColor = (r: LineRow) => (!r.res.joint ? NG : r.res.joint.index >= HOLDDOWN_FROM ? OK : '#2b2b2b');

  const drawStorey = (st: Storey, rows: LineRow[], yt: number, fl: 1 | 2) => {
    const yb = yt + H;
    const xa = X(st.cols[0].x);
    const xb = X(st.cols[st.cols.length - 1].x);
    return (
      <g key={fl}>
        {st.segs.map((s, i) => {
          const a = st.cols[i];
          const b = st.cols[i + 1];
          if (!a || !b || !(b.x > a.x)) return null;
          return <Panel key={i} x={X(a.x)} y={yt} w={X(b.x) - X(a.x)} h={H} wall={s} lean={s.lean} cap={cap} hatch="nv-hatch-line" />;
        })}
        <line x1={xa - 8} y1={yt} x2={xb + 8} y2={yt} stroke="#2b2b2b" strokeWidth={2} />
        <line x1={xa - 8} y1={yb} x2={xb + 8} y2={yb} stroke="#2b2b2b" strokeWidth={fl === 1 ? 3 : 2} />
        {rows.map((r) => {
          const x = X(r.col.x);
          const c = colColor(r);
          const ly = fl === 2 ? yt - 18 : yb + 14;
          return (
            <g key={r.col.id}>
              <line x1={x} y1={yt} x2={x} y2={yb} stroke={c} strokeWidth={r.res.joint && r.res.joint.index < HOLDDOWN_FROM ? 2 : 3} />
              {fl === 2 && !r.belowId && <circle cx={x} cy={yb} r={3} fill="#fafaf8" stroke={NG} strokeWidth={1} />}
              <text x={x} y={ly} fontSize={10} textAnchor="middle" fontWeight={700} fill={c}>
                {r.res.joint ? r.res.joint.spec.sym : '仕様外'}
              </text>
              <text x={x} y={ly + 11} fontSize={9} textAnchor="middle" fontFamily="monospace" fill={c}>
                {f2(r.res.N)}
              </text>
            </g>
          );
        })}
        <text x={6} y={yt + H / 2 + 3} fontSize={10} fill="#8a8a85">
          {fl}階
        </text>
      </g>
    );
  };

  const dimXs = line.f1.cols.map((c) => c.x).filter(Number.isFinite);
  const dimY = y1b + 46;
  return (
    <svg viewBox={`0 0 ${W} ${totalH}`} className="w-full" role="img" aria-label={`${line.name}の軸組の立面と各柱の N値`}>
      <defs>
        <pattern id="nv-hatch-line" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={6} stroke="#d6d6d0" strokeWidth={1} />
        </pattern>
      </defs>
      <text x={padL} y={12} fontSize={10} fill="#3b3b3b" fontWeight={700}>
        {line.name}
      </text>
      <text x={W - padR} y={12} fontSize={9} textAnchor="end" fill="#8a8a85">
        記号 = 接合部の仕様 / 数字 = N値 · <tspan fill={OK}>緑 = 引き寄せ金物</tspan> · <tspan fill={NG}>赤 = 告示の仕様にない</tspan>
      </text>
      {two && drawStorey(line.f2, f2rows, y2t, 2)}
      {drawStorey(line.f1, f1, y1t, 1)}
      {Array.from({ length: Math.ceil((X(maxX) - X(minX) + 24) / 12) }, (_, i) => (
        <line key={i} x1={X(minX) - 8 + i * 12} y1={y1b} x2={X(minX) - 14 + i * 12} y2={y1b + 6} stroke="#8a8a85" strokeWidth={0.6} />
      ))}
      <line x1={X(minX)} y1={dimY} x2={X(maxX)} y2={dimY} stroke="#3b3b3b" strokeWidth={0.6} />
      {dimXs.map((x, i) => (
        <g key={i}>
          <line x1={X(x)} y1={dimY - 4} x2={X(x)} y2={dimY + 4} stroke="#3b3b3b" strokeWidth={0.6} />
          {i > 0 && dimXs[i] > dimXs[i - 1] && (
            <text x={(X(x) + X(dimXs[i - 1])) / 2} y={dimY - 3} fontSize={8} textAnchor="middle" fontFamily="monospace" fill="#3b3b3b">
              {unit === 'module' ? `${f2((x - dimXs[i - 1]) / mod, (x - dimXs[i - 1]) % mod ? 2 : 0)}P` : fmtMm(x - dimXs[i - 1])}
            </text>
          )}
        </g>
      ))}
      <text x={X(maxX)} y={dimY + 14} fontSize={8} textAnchor="end" fontFamily="monospace" fill="#8a8a85">
        全長 {fmtMm(maxX - minX)} mm
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------- 通り: 階の編集

function StoreyEditor({
  st,
  fl,
  line,
  rows,
  unit,
  mod,
  cap,
  setLine,
}: {
  st: Storey;
  fl: 1 | 2;
  line: Line;
  rows: LineRow[];
  unit: Unit;
  mod: number;
  cap: CapOpt;
  setLine: (f: (l: Line) => Line) => void;
}) {
  const [addAt, setAddAt] = useState('');
  const key = fl === 1 ? 'f1' : 'f2';
  const setSt = (f: (s: Storey) => Storey) => setLine((l) => ({ ...l, [key]: f(l[key]) }));
  const updCol = (i: number, p: Partial<LineCol>) => setSt((s) => ({ ...s, cols: s.cols.map((c, j) => (j === i ? { ...c, ...p } : c)) }));
  const updSeg = (i: number, p: Partial<SegSpec>) => setSt((s) => ({ ...s, segs: s.segs.map((g, j) => (j === i ? { ...g, ...p } : g)) }));
  const toPos = (x: number) => (unit === 'mm' ? x : Math.round((x / mod) * 1000) / 1000);
  const fromPos = (v: number) => (unit === 'mm' ? v : v * mod);
  const upIdx = (x: number) => line.f2.cols.findIndex((u) => Math.abs(u.x - x) < 1);
  const downOk = (x: number) => line.f1.cols.some((u) => Math.abs(u.x - x) < 1);

  return (
    <div className="space-y-1">
      {st.cols.map((c, i) => {
        const r = rows[i];
        const s = st.segs[i];
        const next = st.cols[i + 1];
        const up = upIdx(c.x);
        return (
          <React.Fragment key={c.id}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-white border border-gray-300 px-2 py-1">
              <span className="text-[11px] font-bold w-9">柱{i + 1}</span>
              <NumField value={toPos(c.x)} set={(v) => updCol(i, { x: fromPos(v) })} step={unit === 'mm' ? '10' : '0.5'} cls={`${small} w-[72px]`} aria={`${fl}階 柱${i + 1} の位置`} />
              <span className="text-[10px] text-gray-500">{unit === 'mm' ? 'mm' : 'P'}</span>
              <label className="flex items-center gap-0.5 text-[11px]">
                <input type="checkbox" checked={c.corner} onChange={(e) => updCol(i, { corner: e.target.checked })} /> 出隅
              </label>
              {fl === 1 ? (
                <label className={`flex items-center gap-0.5 text-[11px] ${line.twoStorey ? '' : 'text-gray-400'}`} title="この位置に2階の柱が載っているか">
                  <input
                    type="checkbox"
                    disabled={!line.twoStorey}
                    checked={line.twoStorey && up >= 0}
                    onChange={(e) =>
                      setLine((l) => {
                        const ui = l.f2.cols.findIndex((u) => Math.abs(u.x - c.x) < 1);
                        if (e.target.checked && ui < 0) return { ...l, f2: insertColumn(l.f2, c.x) };
                        if (!e.target.checked && ui >= 0) return { ...l, f2: removeColumn(l.f2, ui) };
                        return l;
                      })
                    }
                  />
                  2階柱
                </label>
              ) : (
                <span className="text-[10px]" style={{ color: downOk(c.x) ? '#6b6b66' : NG }}>
                  {downOk(c.x) ? '下に1階柱' : '下に柱なし'}
                </span>
              )}
              <button type="button" onClick={() => setSt((s) => removeColumn(s, i))} disabled={st.cols.length <= 2} className="ml-auto text-[11px] text-gray-400 hover:text-[#b4402f] disabled:opacity-30" aria-label={`${fl}階 柱${i + 1} を外す`}>
                外す
              </button>
              <span className="basis-full flex items-center gap-1 text-[10px] text-gray-500">
                <span title={r ? r.a.corrRule : undefined}>補正値 自動 {r ? fsign(r.a.corrAuto) : '—'}</span>
                <span className="ml-1">手入力</span>
                <OptNum value={c.corr} set={(v) => updCol(i, { corr: v })} placeholder="自動" aria={`${fl}階 柱${i + 1} の補正値`} cls={`${small} w-16`} />
                {r && (
                  <span className="ml-auto font-mono" style={{ color: !r.res.joint ? NG : undefined }}>
                    N {f2(r.res.N)} {r.res.joint ? r.res.joint.spec.sym : '仕様外'}
                  </span>
                )}
              </span>
            </div>
            {s && next && (
              <div className="ml-4 pl-2 border-l border-[#3b3b3b] py-1 space-y-1">
                <span className="block text-[10px] text-gray-500">
                  区間 柱{i + 1}–柱{i + 2} · {fmtMm(next.x - c.x)} mm
                  {s.brace !== 'none' && s.braceMode === 'single' && (
                    <span className="ml-1">
                      (柱{i + 1} の{segBraceAt(s.lean, 'left') === 'top' ? '柱頭' : '柱脚'}・柱{i + 2} の{segBraceAt(s.lean, 'right') === 'top' ? '柱頭' : '柱脚'}に付く)
                    </span>
                  )}
                </span>
                <WallFields w={s} up={(p) => updSeg(i, p)} cap={cap} dir={<LeanPicker lean={s.lean} set={(l) => updSeg(i, { lean: l })} />} />
              </div>
            )}
          </React.Fragment>
        );
      })}
      <div className="flex flex-wrap items-center gap-1 pt-1">
        <button type="button" className={btn} onClick={() => setSt((s) => appendColumn(s, mod))}>
          右端に柱を足す(+{fmtMm(mod)})
        </button>
        <input type="number" value={addAt} onChange={(e) => setAddAt(e.target.value)} placeholder={unit === 'mm' ? '位置 mm' : '位置 P'} className={`${small} w-20`} aria-label="足す柱の位置" />
        <button
          type="button"
          className={btn}
          onClick={() => {
            const v = Number(addAt);
            if (addAt.trim() === '' || !Number.isFinite(v)) return;
            setSt((s) => insertColumn(s, fromPos(v)));
            setAddAt('');
          }}
        >
          この位置に足す
        </button>
      </div>
      {fl === 2 && (
        <button
          type="button"
          className={btn}
          onClick={() => {
            if (!window.confirm('2階の柱と壁を、1階と同じ形で置き換えます。よろしいですか。')) return;
            setLine((l) => ({ ...l, f2: { cols: l.f1.cols.map((c) => ({ ...c, id: newId(), corr: null })), segs: l.f1.segs.map((g) => ({ ...g, layers: g.layers.map((x) => ({ ...x })) })) } }));
          }}
        >
          1階と同じ柱・壁で作り直す
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 本体

type Saved = { mode: Mode; single: Single; line: Line; cap: CapOpt; unit: Unit; mod: number };

export default function NValueCalc() {
  const [mode, setMode] = useState<Mode>('line');
  const [single, setSingle] = useState<Single>(defaultSingle);
  const [line, setLineRaw] = useState<Line>(() => makeTemplate('example'));
  const [cap, setCap] = useState<CapOpt>(DEFAULT_CAP);
  const [unit, setUnit] = useState<Unit>('mm');
  const [mod, setMod] = useState(910);
  const [editFl, setEditFl] = useState<1 | 2>(1);
  const [tpl, setTpl] = useState('example');
  const setLine = (f: (l: Line) => Line) => setLineRaw(f);

  // ---- 保存(読み込む前の既定値で上書きしない)
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<Saved>;
        if (d.mode === 'single' || d.mode === 'line') setMode(d.mode);
        const s = sanitizeSingle(d.single);
        if (s) setSingle(s);
        const l = sanitizeLine(d.line);
        if (l) setLineRaw(l);
        if (d.cap && typeof d.cap.on === 'boolean' && Number.isFinite(d.cap.value)) setCap({ on: d.cap.on, value: d.cap.value });
        if (d.unit === 'mm' || d.unit === 'module') setUnit(d.unit);
        if (typeof d.mod === 'number' && d.mod > 0) setMod(d.mod);
      }
    } catch {
      // 読めなければ既定値のまま
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      const d: Saved = { mode, single, line, cap, unit, mod };
      localStorage.setItem(STORE_KEY, JSON.stringify(d));
    } catch {
      // 保存できなくても計算は続ける
    }
  }, [mode, single, line, cap, unit, mod]);

  // ---- 計算
  const sr = useMemo(() => computeSingle(single, cap), [single, cap]);
  const sMsgs = useMemo(() => validateSingle(single, cap), [single, cap]);
  const lr = useMemo(() => computeLine(line, cap), [line, cap]);
  const lMsgs = useMemo(() => validateLine(line, cap), [line, cap]);
  const allRows = useMemo(() => [...lr.f2, ...lr.f1], [lr]);

  const exportCsv = () => {
    const blob = new Blob([rowsToCsv(line.name, allRows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `N値_${line.name.replace(/[\\/:*?"<>|\s]+/g, '_') || '通り'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="p-4 text-[12px] text-gray-700">
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 print:block">
        {/* ---------------- 入力 ---------------- */}
        <div className="space-y-3 print:hidden">
          <div className={box}>
            <span className={label}>計算のしかた</span>
            <div className="grid grid-cols-2 gap-1">
              {MODES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setMode(x.id)}
                  className={`text-left text-[11px] px-2 py-1.5 border ${mode === x.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold bg-white' : 'border-gray-300 text-gray-600 bg-white'}`}
                  aria-pressed={mode === x.id}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-gray-500">{MODES.find((x) => x.id === mode)?.desc}</p>
            <p className="text-[10px] text-gray-400">平成12年建設省告示第1460号 第二号ただし書の N値計算法。木造軸組の平屋・2階建てまで。</p>
          </div>

          {mode === 'single' ? (
            <>
              <div className={box}>
                <span className={label}>柱の条件</span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['top', '平屋の柱・2階建ての2階の柱'],
                      ['first', '2階建ての1階の柱'],
                    ] as const
                  ).map(([k, t]) => (
                    <button key={k} type="button" onClick={() => setSingle({ ...single, kind: k })} className={`text-left text-[11px] px-2 py-1.5 border bg-white ${single.kind === k ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold' : 'border-gray-300 text-gray-600'}`} aria-pressed={single.kind === k}>
                      {t}
                    </button>
                  ))}
                  {(
                    [
                      [true, '出隅の柱'],
                      [false, 'その他の柱'],
                    ] as const
                  ).map(([k, t]) => (
                    <button key={t} type="button" onClick={() => setSingle({ ...single, corner: k })} className={`text-left text-[11px] px-2 py-1.5 border bg-white ${single.corner === k ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold' : 'border-gray-300 text-gray-600'}`} aria-pressed={single.corner === k}>
                      {t}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-gray-400">出隅 = 建物の外周の角の柱。B = 出隅 0.8・その他 0.5、L = {single.kind === 'top' ? '出隅 0.4・その他 0.6' : '出隅 1.0・その他 1.6'}。</p>
              </div>

              <div className={box}>
                <span className={label}>{single.kind === 'first' ? '1階の柱の両側の壁' : 'この柱の両側の壁'}</span>
                <SideEditor title="左側の軸組" s={single.s1} set={(s1) => setSingle({ ...single, s1 })} cap={cap} />
                <SideEditor title="右側の軸組" s={single.s2} set={(s2) => setSingle({ ...single, s2 })} cap={cap} />
                <div className="flex items-center gap-1 text-[10px] text-gray-500 border-t border-gray-200 pt-2">
                  筋かいの補正値 自動 {fsign(sr.a1.corrAuto)}<span className="text-gray-400">({sr.a1.corrRule})</span>
                  <span className="ml-2">手入力</span>
                  <OptNum value={single.corr1} set={(v) => setSingle({ ...single, corr1: v })} placeholder="自動" aria="1階の柱の補正値の手入力" cls={`${small} w-16`} />
                </div>
              </div>

              {single.kind === 'first' && (
                <div className={box}>
                  <span className={label}>上に連続する2階の柱の両側の壁</span>
                  <SideEditor title="左側の軸組" s={single.u1} set={(u1) => setSingle({ ...single, u1 })} cap={cap} />
                  <SideEditor title="右側の軸組" s={single.u2} set={(u2) => setSingle({ ...single, u2 })} cap={cap} />
                  <div className="flex items-center gap-1 text-[10px] text-gray-500 border-t border-gray-200 pt-2">
                    筋かいの補正値 自動 {sr.a2 ? fsign(sr.a2.corrAuto) : '—'}{sr.a2 && <span className="text-gray-400">({sr.a2.corrRule})</span>}
                    <span className="ml-2">手入力</span>
                    <OptNum value={single.corr2} set={(v) => setSingle({ ...single, corr2: v })} placeholder="自動" aria="2階の柱の補正値の手入力" cls={`${small} w-16`} />
                  </div>
                  <p className="text-[10px] text-gray-400">2階の柱が真上に無いときは、壁をすべて「なし」にします(A2 = 0)。</p>
                </div>
              )}
            </>
          ) : (
            <>
              <div className={box}>
                <span className={label}>通り</span>
                <div className="grid grid-cols-[1fr_auto] gap-1">
                  <input value={line.name} onChange={(e) => setLine((l) => ({ ...l, name: e.target.value.slice(0, 40) }))} className={field} aria-label="通りの名前" placeholder="X1 通り" />
                  <label className="flex items-center gap-1 text-[11px] px-1">
                    <input type="checkbox" checked={line.twoStorey} onChange={(e) => setLine((l) => ({ ...l, twoStorey: e.target.checked }))} /> 2階建て
                  </label>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-1">
                  <select value={tpl} onChange={(e) => setTpl(e.target.value)} className={field} aria-label="テンプレート">
                    {LINE_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={btn}
                    onClick={() => {
                      if (!window.confirm('今の通りの入力を、選んだテンプレートで置き換えます。よろしいですか。')) return;
                      const t = makeTemplate(tpl, mod);
                      setLineRaw({ ...t, name: line.name || t.name });
                      setEditFl(1);
                    }}
                  >
                    この形にする
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className={sub}>位置の単位</span>
                    <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={field}>
                      <option value="mm">mm</option>
                      <option value="module">モジュール(P)</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className={sub}>1 モジュール(mm)</span>
                    <NumField value={mod} set={(v) => v > 0 && setMod(v)} step="1" aria="1 モジュールの長さ" />
                  </label>
                </div>
                <p className="text-[10px] text-gray-400">位置は通りの左端からの距離。左右は立面を外から見た向き。通りの両端は出隅にしてあります(T 字に取り付く端なら外す)。</p>
              </div>

              <div className={box}>
                <div className="grid grid-cols-2 gap-1">
                  {([1, 2] as const).map((fl) => (
                    <button
                      key={fl}
                      type="button"
                      disabled={fl === 2 && !line.twoStorey}
                      onClick={() => setEditFl(fl)}
                      className={`text-[11px] px-2 py-1.5 border bg-white disabled:opacity-40 ${editFl === fl && (fl === 1 || line.twoStorey) ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold' : 'border-gray-300 text-gray-600'}`}
                      aria-pressed={editFl === fl}
                    >
                      {fl}階の柱と壁({(fl === 1 ? line.f1 : line.f2).cols.length} 本)
                    </button>
                  ))}
                </div>
                {editFl === 2 && line.twoStorey ? (
                  <StoreyEditor st={line.f2} fl={2} line={line} rows={lr.f2} unit={unit} mod={mod} cap={cap} setLine={setLine} />
                ) : (
                  <StoreyEditor st={line.f1} fl={1} line={line} rows={lr.f1} unit={unit} mod={mod} cap={cap} setLine={setLine} />
                )}
              </div>
            </>
          )}

          <CapBox cap={cap} set={setCap} />
        </div>

        {/* ---------------- 結果 ---------------- */}
        <div className="space-y-3 min-w-0">
          {mode === 'single' ? (
            <SingleResult s={single} r={sr} msgs={sMsgs} cap={cap} />
          ) : (
            <LineResult line={line} f1={lr.f1} f2rows={lr.f2} all={allRows} msgs={lMsgs} cap={cap} unit={unit} mod={mod} onCsv={exportCsv} />
          )}
          <Notes />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 1 本ずつ: 結果

function SingleResult({ s, r, msgs, cap }: { s: Single; r: ReturnType<typeof computeSingle>; msgs: Msg[]; cap: CapOpt }) {
  const { res, a1, a2, margin } = r;
  const aText = (a: typeof a1) => `|${f2(a.left.used, 1)} − ${f2(a.right.used, 1)}| ${a.corr < 0 ? '−' : '+'} ${f2(Math.abs(a.corr))}${a.manual ? '(手入力)' : ''} = ${f2(a.A)}`;
  return (
    <>
      <SingleDiagram s={s} res={res} cap={cap} />
      <div className="max-w-[460px]">
        <DtResult
          label={`N値 ${f2(res.N)} · ${s.kind === 'top' ? '平屋・2階の柱' : '2階建ての1階の柱'} · ${s.corner ? '出隅' : 'その他'}`}
          value={res.joint ? res.joint.spec.sym : '仕様外'}
          sub={res.joint ? res.joint.spec.spec : 'N > 5.6 は告示の表三に仕様がありません。構造計算(許容応力度計算など)で引抜き力を求めて金物を決めます'}
          text
          ng={!res.joint}
        >
          <ResultRow k="式" v={res.formula} />
          <ResultRow k="A1 = 壁倍率の差 + 補正値" v={aText(a1)} />
          {a2 && <ResultRow k="A2(2階の柱)" v={aText(a2)} />}
          <ResultRow k={`B${s.kind === 'first' ? '1・B2' : '1'}(出隅 0.8 / その他 0.5)`} v={res.B.toFixed(1)} />
          <ResultRow k={`L(${s.kind === 'top' ? '平屋・2階 出隅 0.4 / その他 0.6' : '2階建ての1階 出隅 1.0 / その他 1.6'})`} v={res.L.toFixed(1)} />
          <ResultRow k={`引張力 N × ${TENSION_PER_N} kN`} v={res.N > 0 ? `${res.tension.toFixed(1)} kN` : '0(引抜きなし)'} />
          <ResultRow
            k="この仕様のまま増やせる N"
            v={margin.up === null ? '—' : margin.next ? `あと ${f2(margin.up)}(超えると ${margin.next.sym})` : `あと ${f2(margin.up)}(超えると告示の仕様にない)`}
          />
          {margin.prev && margin.down !== null && <ResultRow k="1 つ下の仕様まで" v={`${f2(margin.down)} 下がれば ${res.joint ? margin.prev.sym : '(ぬ)'}`} />}
          <ResultRow k="使う場所" v="この柱の柱頭と柱脚の両方" />
        </DtResult>
      </div>
      <Msgs list={msgs} />
      <section>
        <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
          <span className="yy-sec__no">—</span>
          <span className="yy-sec__title">接合部の仕様と N値の上限</span>
          <span className="yy-sec__right">告示1460号 表三</span>
        </h3>
        <JointTable n={res.N} />
        <p className="text-[10px] text-gray-400 mt-1">引張力の目安 = N値の上限 × {TENSION_PER_N} kN(1.96 kN/m × 2.7 m)。引き寄せ金物の 10・15・20・25・30 kN と見比べるための値です。</p>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- 通り: 結果

function LineResult({
  line,
  f1,
  f2rows,
  all,
  msgs,
  cap,
  unit,
  mod,
  onCsv,
}: {
  line: Line;
  f1: LineRow[];
  f2rows: LineRow[];
  all: LineRow[];
  msgs: Msg[];
  cap: CapOpt;
  unit: Unit;
  mod: number;
  onCsv: () => void;
}) {
  const worst = all.reduce<LineRow | null>((w, r) => (!w || r.res.N > w.res.N ? r : w), null);
  const counts = JOINT_SPECS.map((_, i) => all.filter((r) => r.res.joint?.index === i).length);
  counts.push(all.filter((r) => !r.res.joint).length);
  const over = counts[JOINT_SPECS.length];
  const hd = all.filter((r) => r.res.joint && r.res.joint.index >= HOLDDOWN_FROM).length;
  const pos = (x: number) => (unit === 'module' ? `${f2(x / mod, x % mod ? 2 : 0)}P` : fmtMm(x));

  return (
    <>
      <LineElevation line={line} f1={f1} f2rows={f2rows} cap={cap} unit={unit} mod={mod} />
      <div className="max-w-[460px]">
        {worst ? (
          <DtResult
            label={`いちばん大きい N値 · ${worst.floor}階 柱${worst.idx + 1}(${pos(worst.col.x)})`}
            value={worst.res.joint ? worst.res.joint.spec.sym : '仕様外'}
            unit={`N = ${f2(worst.res.N)}`}
            sub={worst.res.joint ? `${worst.res.joint.spec.spec} · 引張力 ${worst.res.tension.toFixed(1)} kN` : 'N > 5.6 は告示の表三に仕様がありません。構造計算で引抜き力を求めて金物を決めます'}
            text
            ng={over > 0}
          >
            <ResultRow k="柱の数" v={`${all.length} 本(柱頭・柱脚で ${all.length * 2} か所)`} />
            <ResultRow k="引き寄せ金物が要る柱((へ)以上)" v={`${hd} 本`} />
            {over > 0 && <ResultRow k="告示の仕様にない柱(N > 5.6)" v={`${over} 本`} />}
            {JOINT_SPECS.map((h, i) => (counts[i] ? <ResultRow key={h.sym} k={`${h.sym} ${h.spec}`} v={`${counts[i]} 本`} /> : null))}
          </DtResult>
        ) : (
          <DtResult label="入力を確かめてください" value="—" />
        )}
      </div>
      <Msgs list={msgs} />

      <section>
        <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
          <span className="yy-sec__no">—</span>
          <span className="yy-sec__title">柱ごとの N値({line.name})</span>
          <span className="yy-sec__right print:hidden">
            <button type="button" className={btn} onClick={onCsv}>
              CSV で書き出す
            </button>{' '}
            <button type="button" className={btn} onClick={() => window.print()}>
              印刷
            </button>
          </span>
        </h3>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full text-[11px] border-collapse" style={{ breakInside: 'avoid' }}>
            <thead>
              <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                <th className="text-left py-1 font-normal">柱</th>
                <th className="text-right py-1 font-normal">位置</th>
                <th className="text-right py-1 font-normal">左</th>
                <th className="text-right py-1 font-normal">右</th>
                <th className="text-right py-1 font-normal">差</th>
                <th className="text-right py-1 font-normal">補正</th>
                <th className="text-right py-1 font-normal">A1</th>
                <th className="text-right py-1 font-normal">A2</th>
                <th className="text-right py-1 font-normal">B</th>
                <th className="text-right py-1 font-normal">L</th>
                <th className="text-right py-1 font-normal">N値</th>
                <th className="text-left py-1 pl-2 font-normal">仕様</th>
                <th className="text-right py-1 font-normal whitespace-nowrap">引張力</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [2, f2rows],
                  [1, f1],
                ] as const
              ).map(([fl, rows]) =>
                rows.length === 0 ? null : (
                  <React.Fragment key={fl}>
                    <tr className="border-b border-gray-200">
                      <td colSpan={13} className="pt-2 pb-1 text-[10px] font-bold text-gray-600">
                        {fl}階 · {fl === 2 || !line.twoStorey ? 'N = A1 × B1 − L' : 'N = A1 × B1 + A2 × B2 − L'}
                      </td>
                    </tr>
                    {rows.map((r) => {
                      const ng = !r.res.joint;
                      const hdRow = r.res.joint && r.res.joint.index >= HOLDDOWN_FROM;
                      return (
                        <tr key={r.col.id} className="border-b border-gray-200 align-top" style={{ breakInside: 'avoid' }}>
                          <td className="py-1 pr-1 whitespace-nowrap">
                            柱{r.idx + 1}
                            {r.col.corner && <span className="text-[10px] text-gray-500"> 出隅</span>}
                            {fl === 2 && !r.belowId && <span className="text-[10px] text-[#b4402f]"> 下に柱なし</span>}
                            {fl === 1 && line.twoStorey && !r.aboveId && <span className="text-[10px] text-gray-400"> 上に柱なし</span>}
                            <span className="block text-[10px] text-gray-400 font-mono">{r.res.formula}</span>
                          </td>
                          <td className="py-1 text-right font-mono whitespace-nowrap">{pos(r.col.x)}</td>
                          <td className="py-1 text-right font-mono" title={r.a.left.text}>
                            {f2(r.a.left.used, 1)}
                            {r.a.left.capped && <span className="text-[#b4402f]">*</span>}
                          </td>
                          <td className="py-1 text-right font-mono" title={r.a.right.text}>
                            {f2(r.a.right.used, 1)}
                            {r.a.right.capped && <span className="text-[#b4402f]">*</span>}
                          </td>
                          <td className="py-1 text-right font-mono">{f2(r.a.diff, 1)}</td>
                          <td className="py-1 text-right font-mono whitespace-nowrap" title={`${r.a.corrRule}(左の区間だけなら ${fsign(r.a.corrLeft)} / 右の区間だけなら ${fsign(r.a.corrRight)})`}>
                            {fsign(r.a.corr)}
                            {r.a.manual && <span className="text-[10px] text-gray-500"> 手</span>}
                          </td>
                          <td className="py-1 text-right font-mono">{f2(r.res.A1)}</td>
                          <td className="py-1 text-right font-mono">{r.res.kind === 'first' ? f2(r.res.A2) : '—'}</td>
                          <td className="py-1 text-right font-mono">{r.res.B.toFixed(1)}</td>
                          <td className="py-1 text-right font-mono">{r.res.L.toFixed(1)}</td>
                          <td className="py-1 text-right font-mono font-bold" style={{ color: ng ? NG : hdRow ? OK : undefined }}>
                            {f2(r.res.N)}
                          </td>
                          <td className="py-1 pl-2" style={{ color: ng ? NG : undefined }}>
                            <span className={`font-bold ${hdRow ? 'text-[#2f6f5e]' : ''}`}>{r.res.joint ? r.res.joint.spec.sym : '仕様外'}</span>
                            <span className="block text-[10px] text-gray-500">{r.res.joint ? r.res.joint.spec.spec : '構造計算で金物を決める'}</span>
                          </td>
                          <td className="py-1 text-right font-mono whitespace-nowrap">{r.res.N > 0 ? `${r.res.tension.toFixed(1)} kN` : '0'}</td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ),
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-gray-400 mt-1">
          左・右 = 柱の左右の区間の壁倍率(* は上限 {f2(cap.value, 1)} で頭打ち)。補正 = 両側の区間の筋かいの補正値(国交省の審査マニュアル 表3-14。片側だけなら柱頭側 +・柱脚側 −、両側にあるときは表の欄。欄の名前は数字に指を置くと出る)。1階の A2 は同じ位置の2階の柱の A1。引張力 = N × {TENSION_PER_N} kN。数字にマウスを載せると内訳が出ます。
        </p>
      </section>

      <section style={{ breakInside: 'avoid' }}>
        <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
          <span className="yy-sec__no">—</span>
          <span className="yy-sec__title">接合部の仕様と本数</span>
          <span className="yy-sec__right">告示1460号 表三</span>
        </h3>
        <JointTable counts={counts} />
        <p className="text-[10px] text-gray-400 mt-1">本数は柱の数。1 本の柱の柱頭と柱脚に同じ仕様を使うので、金物の数はその 2 倍です(上下の柱をつなぐ金物で兼ねるときは解説書で確かめる)。</p>
      </section>
    </>
  );
}
