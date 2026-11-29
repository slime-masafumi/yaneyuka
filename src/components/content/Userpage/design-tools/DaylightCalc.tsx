'use client';
/**
 * 意匠設計 › 採光計算(建築基準法 28 条 1 項・令 19 条・令 20 条・告示 1800 号・告示 303 号)。
 * 居室ごとに窓の採光補正係数と有効採光面積を出し、必要な面積と比べる。逆から、窓の面積・境界線からの距離・床面積の上限も出す。
 * 計算は src/lib/daylight.ts。2026-11-29
 */
import React, { useMemo, useState } from 'react';
import { ResultRow } from '@/components/ui/Sheet';
import DtResult from './DtResult';
import {
  USES,
  ZONES,
  ZONE_GROUPS,
  checkCombined,
  checkRoom,
  fracLabel,
  maxFloor,
  needArea,
  needShift,
  defOf,
  wallOpening,
  type Face,
  type RoomIn,
  type WindowIn,
  type ZoneGroup,
} from '@/lib/daylight';

const field = 'w-full text-[12px] px-2 py-1.5';
const label = 'block text-[11px] font-bold text-gray-700 mb-1';
const box = 'bg-gray-50 p-3 border border-[#3b3b3b] space-y-2';
const RED = '#b4402f';
const GREEN = '#2f6f5e';

type PartS = { d: string; h: string };
type WinS = { id: number; name: string; sky: boolean; w: string; h: string; below50: string; face: Face; width: string; engawa: boolean; parts: PartS[] };
type Link = 'none' | 'fusuma' | 'ittai' | 'wall';
type RoomS = { id: number; name: string; use: string; floor: string; relax: boolean; ratioOv: '' | '5' | '7' | '10'; link: Link; linkTo: number; wallArea: string; windows: WinS[] };

const LINKS: { id: Link; label: string; basis: string }[] = [
  { id: 'none', label: 'この室だけで見る', basis: '' },
  { id: 'fusuma', label: 'ふすま・障子などで仕切られた隣の室と 1 室とみなす', basis: '法 28 条 4 項' },
  { id: 'ittai', label: '一体的に使う室とまとめて見る(特定行政庁の規則の基準に適合すると認めたもの)', basis: '告示 303 号 第二号' },
  { id: 'wall', label: '開口部のある壁で窓のある室とつながる(近隣商業・商業地域の住宅)', basis: '告示 303 号 第三号' },
];

const FACES: { id: Face; label: string }[] = [
  { id: 'adj', label: '隣地境界線・同じ敷地の他の建物' },
  { id: 'road', label: '道(反対側の境界線まで)' },
  { id: 'park', label: '公園・広場・川・水面(幅の 1/2 を足す)' },
];

const n = (s: string) => (s.trim() === '' ? NaN : Number(s));
const fmt = (x: number, d = 2) => (Number.isFinite(x) ? x.toLocaleString('ja-JP', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');

let seq = 100;
const newWin = (name: string): WinS => ({ id: ++seq, name, sky: false, w: '1.6', h: '1.1', below50: '', face: 'adj', width: '', engawa: false, parts: [{ d: '1.5', h: '3.0' }] });

const SAMPLE: RoomS[] = [
  {
    id: 1,
    name: 'LDK',
    use: 'house',
    floor: '20.5',
    relax: false,
    ratioOv: '',
    link: 'none',
    linkTo: 0,
    wallArea: '',
    windows: [
      { id: 11, name: '南の掃き出し窓', sky: false, w: '2.6', h: '2.0', below50: '', face: 'road', width: '6', engawa: false, parts: [{ d: '1.2', h: '4.5' }] },
      { id: 12, name: '東の腰窓', sky: false, w: '1.6', h: '1.1', below50: '', face: 'adj', width: '', engawa: false, parts: [{ d: '1.0', h: '1.6' }, { d: '1.5', h: '4.8' }] },
    ],
  },
  { id: 2, name: '和室', use: 'house', floor: '7.3', relax: false, ratioOv: '', link: 'fusuma', linkTo: 1, wallArea: '', windows: [] },
  {
    id: 3,
    name: '洋室 1',
    use: 'house',
    floor: '9.7',
    relax: false,
    ratioOv: '',
    link: 'none',
    linkTo: 0,
    wallArea: '',
    windows: [{ id: 31, name: '北の窓', sky: false, w: '1.6', h: '1.1', below50: '', face: 'adj', width: '', engawa: false, parts: [{ d: '0.8', h: '3.9' }] }],
  },
];

function Num({ k, v, set, step = '0.01', w }: { k: string; v: string; set: (s: string) => void; step?: string; w?: string }) {
  return (
    <label className={`block ${w ?? ''}`}>
      <span className="block text-[10px] text-gray-500 mb-1">{k}</span>
      <input type="number" step={step} value={v} onChange={(e) => set(e.target.value)} className={field} />
    </label>
  );
}

const toWin = (w: WinS): WindowIn => ({
  area: Math.max(0, n(w.w) * n(w.h)) || 0,
  below50: n(w.below50) || 0,
  skylight: w.sky,
  engawa: !w.sky && w.engawa,
  face: w.sky ? 'adj' : w.face,
  width: n(w.width) || 0,
  parts: w.parts.map((p) => ({ d: n(p.d), h: n(p.h) })),
});
const toRoom = (r: RoomS, extra = 0): RoomIn => ({
  floor: n(r.floor) || 0,
  use: r.use,
  relax: r.relax,
  ratio: r.ratioOv ? 1 / Number(r.ratioOv) : undefined,
  windows: r.windows.map(toWin),
  extra,
});

/** 断面の略図(d と h の取り方) */
function Section() {
  return (
    <svg viewBox="0 0 360 150" className="w-full max-w-[420px]" role="img" aria-label="採光関係比率の d と h の取り方の略図">
      <line x1={10} y1={130} x2={350} y2={130} stroke="#3b3b3b" strokeWidth={1} />
      {/* 建物 */}
      <rect x={40} y={30} width={150} height={100} fill="none" stroke="#2b2b2b" strokeWidth={1.5} />
      <line x1={190} y1={30} x2={222} y2={30} stroke="#2b2b2b" strokeWidth={3} />
      <line x1={190} y1={80} x2={212} y2={80} stroke="#2b2b2b" strokeWidth={2} />
      {/* 窓 */}
      <line x1={190} y1={92} x2={190} y2={120} stroke={GREEN} strokeWidth={4} />
      <circle cx={190} cy={106} r={2.5} fill={GREEN} />
      <text x={150} y={110} fontSize={9} fill={GREEN} fontFamily="monospace">中心</text>
      {/* 境界線 */}
      <line x1={290} y1={14} x2={290} y2={138} stroke={RED} strokeWidth={1} strokeDasharray="5 3" />
      <text x={294} y={22} fontSize={9} fill={RED}>隣地境界線</text>
      {/* d・h(上のひさし) */}
      <line x1={222} y1={30} x2={290} y2={30} stroke="#3b3b3b" strokeWidth={0.8} />
      <text x={248} y={26} fontSize={10} fill="#3b3b3b" fontFamily="monospace">d₂</text>
      <line x1={232} y1={30} x2={232} y2={106} stroke="#3b3b3b" strokeWidth={0.8} strokeDasharray="2 2" />
      <text x={236} y={70} fontSize={10} fill="#3b3b3b" fontFamily="monospace">h₂</text>
      <line x1={212} y1={80} x2={290} y2={80} stroke="#8a8a85" strokeWidth={0.8} />
      <text x={262} y={76} fontSize={10} fill="#8a8a85" fontFamily="monospace">d₁</text>
      <line x1={202} y1={80} x2={202} y2={106} stroke="#8a8a85" strokeWidth={0.8} strokeDasharray="2 2" />
      <text x={204} y={98} fontSize={10} fill="#8a8a85" fontFamily="monospace">h₁</text>
      <line x1={190} y1={106} x2={232} y2={106} stroke="#3b3b3b" strokeWidth={0.5} />
      <text x={20} y={146} fontSize={9} fill="#6b6b66">採光関係比率 = 直上の各部分の d / h のうち最も小さいもの</text>
    </svg>
  );
}

function WinEditor({ w, set, remove, showBelow50 }: { w: WinS; set: (w: WinS) => void; remove: () => void; showBelow50: boolean }) {
  const up = (p: Partial<WinS>) => set({ ...w, ...p });
  const area = n(w.w) * n(w.h);
  return (
    <div className="border-t border-gray-300 pt-2 space-y-2">
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-end">
        <label className="block">
          <span className="block text-[10px] text-gray-500 mb-1">窓の名前</span>
          <input value={w.name} onChange={(e) => up({ name: e.target.value })} className={field} />
        </label>
        <label className="block">
          <span className="block text-[10px] text-gray-500 mb-1">種類</span>
          <select value={w.sky ? 'sky' : 'wall'} onChange={(e) => up({ sky: e.target.value === 'sky' })} className={field}>
            <option value="wall">壁の窓</option>
            <option value="sky">天窓(×3.0)</option>
          </select>
        </label>
        <button type="button" onClick={remove} className="text-[10px] text-gray-500 underline pb-2">外す</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Num k="幅(m)" v={w.w} set={(x) => up({ w: x })} />
        <Num k="高さ(m)" v={w.h} set={(x) => up({ h: x })} />
        <div>
          <span className="block text-[10px] text-gray-500 mb-1">面積</span>
          <span className="block text-[12px] font-mono py-1.5">{fmt(area)} m²</span>
        </div>
      </div>
      {showBelow50 && <Num k="うち床から 50cm 未満の部分の面積(m²)" v={w.below50} set={(x) => up({ below50: x })} />}
      {!w.sky && (
        <div className="grid grid-cols-[1fr_90px] gap-2 items-end">
          <label className="block">
            <span className="block text-[10px] text-gray-500 mb-1">面しているもの</span>
            <select value={w.face} onChange={(e) => up({ face: e.target.value as Face })} className={field}>
              {FACES.map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>
          </label>
          {w.face !== 'adj' && <Num k="その幅(m)" v={w.width} set={(x) => up({ width: x })} step="0.1" />}
        </div>
      )}
      {!w.sky && (
        <label className="flex items-center gap-1 text-[11px]">
          <input type="checkbox" checked={w.engawa} onChange={(e) => up({ engawa: e.target.checked })} /> 外側に幅 90cm 以上の縁側など(ぬれ縁を除く)がある(×0.7)
        </label>
      )}
      <div className="space-y-1">
        <span className="block text-[10px] text-gray-500">直上の建物の部分(ひさし・上の階の外壁・屋根の先端など)</span>
        {w.parts.map((p, i) => (
          <div key={i} className="grid grid-cols-[auto_1fr_1fr_auto] gap-2 items-center">
            <span className="text-[10px] font-mono text-gray-500">{i + 1}</span>
            <input type="number" step="0.01" value={p.d} onChange={(e) => up({ parts: w.parts.map((q, j) => (j === i ? { ...q, d: e.target.value } : q)) })} className={field} aria-label={`部分 ${i + 1} の水平距離 d`} placeholder="d(m)" />
            <input type="number" step="0.01" value={p.h} onChange={(e) => up({ parts: w.parts.map((q, j) => (j === i ? { ...q, h: e.target.value } : q)) })} className={field} aria-label={`部分 ${i + 1} の垂直距離 h`} placeholder="h(m)" />
            <button type="button" disabled={w.parts.length < 2} onClick={() => up({ parts: w.parts.filter((_, j) => j !== i) })} className="text-[10px] text-gray-500 underline disabled:opacity-30">外す</button>
          </div>
        ))}
        <div className="grid grid-cols-[auto_1fr_1fr_auto] gap-2 text-[10px] text-gray-400">
          <span className="invisible">0</span>
          <span>d: その部分から境界線(道・公園は手前の境界線)まで(m)</span>
          <span>h: その部分から窓の中心まで(m)</span>
          <span />
        </div>
        <button type="button" onClick={() => up({ parts: [...w.parts, { d: '', h: '' }] })} className="text-[10px] text-[#2f6f5e] underline">+ 部分を足す</button>
      </div>
    </div>
  );
}

export default function DaylightCalc() {
  const [zone, setZone] = useState('1res');
  const [ov, setOv] = useState<'' | ZoneGroup>('');
  const [rooms, setRooms] = useState<RoomS[]>(SAMPLE);
  const [open, setOpen] = useState<number>(1);

  const z = ZONES.find((x) => x.id === zone) ?? ZONES[0];
  const g: ZoneGroup = ov || z.group;
  const commercial = zone === 'kinsho' || zone === 'sho';

  const setRoom = (id: number, r: RoomS) => setRooms((rs) => rs.map((x) => (x.id === id ? r : x)));

  const calc = useMemo(() => {
    const byId = new Map(rooms.map((r) => [r.id, r]));
    return rooms.map((r) => {
      const target = r.link !== 'none' ? byId.get(r.linkTo) : undefined;
      let wall: ReturnType<typeof wallOpening> | null = null;
      let wallNote = '';
      if (r.link === 'wall' && target) {
        if (!commercial) wallNote = '近隣商業地域・商業地域だけの特例です';
        else if (r.use !== 'house' || target.use !== 'house') wallNote = '住宅の居室だけの特例です';
        else wall = wallOpening(toRoom(target), toRoom(r), n(r.wallArea) || 0, g);
      }
      const input = toRoom(r, wall?.add ?? 0);
      const own = checkRoom(input, g);
      const pair = (r.link === 'fusuma' || r.link === 'ittai') && target ? checkCombined(input, toRoom(target), g) : null;
      const win = own.wins.map((_, i) => ({ area: needArea(input, g, i), shift: needShift(input, g, i) }));
      return { r, target, own, pair, wall, wallNote, win, maxF: maxFloor(input, g) };
    });
  }, [rooms, g, commercial]);

  /** 2 室を 1 室とみなす組は、相手の室の判定も組の判定にする */
  const verdict = (i: number) => {
    const c = calc[i];
    if (c.pair) return { ok: c.pair.ok, margin: c.pair.margin, by: `${c.target!.name}と 1 室` };
    const partner = calc.find((x) => x.pair && x.target?.id === c.r.id);
    if (partner) return { ok: partner.pair!.ok, margin: partner.pair!.margin, by: `${partner.r.name}と 1 室` };
    return { ok: c.own.ok, margin: c.own.margin, by: '' };
  };
  const verdicts = calc.map((_, i) => verdict(i));
  const shortRooms = calc.filter((_, i) => !verdicts[i].ok);
  const cur = calc.find((c) => c.r.id === open) ?? calc[0];
  const curIdx = cur ? calc.indexOf(cur) : -1;

  const addRoom = () => {
    const id = ++seq;
    setRooms((rs) => [...rs, { id, name: `居室 ${rs.length + 1}`, use: rs[0]?.use ?? 'house', floor: '10', relax: false, ratioOv: '', link: 'none', linkTo: 0, wallArea: '', windows: [newWin('窓 1')] }]);
    setOpen(id);
  };

  return (
    <div className="p-4 text-[12px] text-gray-700">
      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-4">
        <div className="space-y-3">
          <div className={box}>
            <span className={label}>敷地</span>
            <select value={zone} onChange={(e) => setZone(e.target.value)} className={field} aria-label="用途地域">
              {ZONES.map((x) => (
                <option key={x.id} value={x.id}>{x.label}</option>
              ))}
            </select>
            <p className="text-[10px] text-gray-500 font-mono">
              {ZONE_GROUPS[g].no}: 係数 = d/h × {ZONE_GROUPS[g].a} − {ZONE_GROUPS[g].b.toFixed(1)}(道に面しない窓は 水平距離 {ZONE_GROUPS[g].thr}m 以上で 1.0 未満なら 1.0)
            </p>
            <label className="block">
              <span className="block text-[10px] text-gray-500 mb-1">特定行政庁が規則で別の号を指定した区域(告示 303 号 第一号)</span>
              <select value={ov} onChange={(e) => setOv(e.target.value as '' | ZoneGroup)} className={field}>
                <option value="">指定なし(用途地域どおり)</option>
                {(Object.keys(ZONE_GROUPS) as ZoneGroup[]).map((k) => (
                  <option key={k} value={k}>{ZONE_GROUPS[k].label}の式を使う</option>
                ))}
              </select>
            </label>
          </div>

          <div className={box}>
            <div className="flex items-center justify-between">
              <span className={label}>居室</span>
              <button type="button" onClick={addRoom} className="text-[10px] text-[#2f6f5e] underline">+ 居室を足す</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {calc.map((c, i) => (
                <button
                  key={c.r.id}
                  type="button"
                  onClick={() => setOpen(c.r.id)}
                  aria-pressed={open === c.r.id}
                  className={`text-[11px] px-2 py-1 border bg-white ${open === c.r.id ? 'border-[#2f6f5e] text-[#2f6f5e] font-bold' : 'border-gray-300 text-gray-600'}`}
                >
                  {c.r.name}
                  <span className="ml-1 font-mono" style={{ color: verdicts[i].ok ? GREEN : RED }}>{verdicts[i].ok ? '○' : '×'}</span>
                </button>
              ))}
            </div>
            {cur && (() => {
              const r = cur.r;
              const u = defOf(r.use);
              const up = (p: Partial<RoomS>) => setRoom(r.id, { ...r, ...p });
              const others = rooms.filter((x) => x.id !== r.id);
              return (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-[1fr_100px] gap-2">
                    <label className="block">
                      <span className="block text-[10px] text-gray-500 mb-1">室名</span>
                      <input value={r.name} onChange={(e) => up({ name: e.target.value })} className={field} />
                    </label>
                    <Num k="床面積(m²)" v={r.floor} set={(x) => up({ floor: x })} />
                  </div>
                  <label className="block">
                    <span className="block text-[10px] text-gray-500 mb-1">居室の種類(令 19 条 3 項の表)</span>
                    <select value={r.use} onChange={(e) => up({ use: e.target.value, relax: false })} className={field}>
                      {USES.map((x) => (
                        <option key={x.id} value={x.id}>{x.row} {x.label} {fracLabel(x.ratio)}</option>
                      ))}
                    </select>
                  </label>
                  {u.relax && (
                    <label className="flex items-start gap-1 text-[11px]">
                      <input type="checkbox" className="mt-0.5" checked={r.relax} onChange={(e) => up({ relax: e.target.checked })} />
                      <span>
                        {u.relax.cond} → {fracLabel(u.relax.ratio)}
                        <span className="block text-[10px] text-gray-400">{u.relax.basis}</span>
                      </span>
                    </label>
                  )}
                  <label className="block">
                    <span className="block text-[10px] text-gray-500 mb-1">割合を入れ直す(特定行政庁の取扱いなどで違う値を使うとき)</span>
                    <select value={r.ratioOv} onChange={(e) => up({ ratioOv: e.target.value as RoomS['ratioOv'] })} className={field}>
                      <option value="">表・告示のとおり</option>
                      <option value="5">1/5</option>
                      <option value="7">1/7</option>
                      <option value="10">1/10</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-gray-500 mb-1">隣の室との関係</span>
                    <select value={r.link} onChange={(e) => up({ link: e.target.value as Link, linkTo: r.linkTo || others[0]?.id || 0 })} className={field}>
                      {LINKS.map((l) => (
                        <option key={l.id} value={l.id}>{l.label}{l.basis ? `(${l.basis})` : ''}</option>
                      ))}
                    </select>
                  </label>
                  {r.link !== 'none' && (
                    <div className="grid grid-cols-[1fr_110px] gap-2 items-end">
                      <label className="block">
                        <span className="block text-[10px] text-gray-500 mb-1">{r.link === 'wall' ? '窓のある室' : '相手の室'}</span>
                        <select value={r.linkTo} onChange={(e) => up({ linkTo: Number(e.target.value) })} className={field}>
                          {others.map((x) => (
                            <option key={x.id} value={x.id}>{x.name}</option>
                          ))}
                        </select>
                      </label>
                      {r.link === 'wall' && <Num k="壁の開口部(m²)" v={r.wallArea} set={(x) => up({ wallArea: x })} />}
                    </div>
                  )}
                  {r.windows.map((w, i) => (
                    <WinEditor
                      key={w.id}
                      w={w}
                      showBelow50={!!(r.relax && u.relax?.above50 && !r.ratioOv)}
                      set={(nw) => up({ windows: r.windows.map((x, j) => (j === i ? nw : x)) })}
                      remove={() => up({ windows: r.windows.filter((_, j) => j !== i) })}
                    />
                  ))}
                  <div className="flex justify-between pt-1">
                    <button type="button" onClick={() => up({ windows: [...r.windows, newWin(`窓 ${r.windows.length + 1}`)] })} className="text-[10px] text-[#2f6f5e] underline">+ 窓を足す</button>
                    <button
                      type="button"
                      disabled={rooms.length < 2}
                      onClick={() => {
                        setRooms((rs) => rs.filter((x) => x.id !== r.id).map((x) => (x.linkTo === r.id ? { ...x, link: 'none', linkTo: 0 } : x)));
                        setOpen(others[0]?.id ?? 0);
                      }}
                      className="text-[10px] text-gray-500 underline disabled:opacity-30"
                    >
                      この居室を外す
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        <div className="space-y-3">
          <Section />
          <div className="max-w-[460px]">
            <DtResult
              label={`${rooms.length} 室の採光(${ZONE_GROUPS[g].label})`}
              value={shortRooms.length ? `${shortRooms.length} 室が足りない` : 'すべて収まる'}
              sub={shortRooms.length ? shortRooms.map((c) => c.r.name).join('・') : '有効採光面積が床面積 × 割合以上'}
              ng={shortRooms.length > 0}
              text
            >
              {cur && (
                <>
                  <ResultRow k={`${cur.r.name} 必要 = ${fmt(cur.own.required / cur.own.ratio)} m² × ${fracLabel(cur.own.ratio)}`} v={`${fmt(cur.own.required)} m²`} />
                  <ResultRow k={`${cur.r.name} 有効採光面積`} v={`${fmt(cur.own.eff)} m²(${verdicts[curIdx].ok ? '収まる' : '足りない'}${verdicts[curIdx].by ? `・${verdicts[curIdx].by}` : ''})`} />
                  {Number.isFinite(cur.maxF) && !verdicts[curIdx].by && <ResultRow k="窓はこのままで床面積の上限" v={`${fmt(cur.maxF)} m²`} />}
                </>
              )}
            </DtResult>
          </div>

          <section>
            <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
              <span className="yy-sec__no">—</span>
              <span className="yy-sec__title">居室ごと</span>
            </h3>
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                  <th className="text-left py-1 font-normal">室</th>
                  <th className="text-right py-1 font-normal">床面積</th>
                  <th className="text-right py-1 font-normal">割合</th>
                  <th className="text-right py-1 font-normal">必要</th>
                  <th className="text-right py-1 font-normal">有効</th>
                  <th className="text-right py-1 font-normal w-[110px]">有効 / 必要</th>
                </tr>
              </thead>
              <tbody>
                {calc.map((c, i) => {
                  const v = verdicts[i];
                  return (
                    <tr key={c.r.id} className={`border-b border-gray-200 align-top cursor-pointer ${c.r.id === open ? 'bg-white' : ''}`} onClick={() => setOpen(c.r.id)}>
                      <td className="py-1.5 pr-2">
                        {c.r.name}
                        <span className="block text-[10px] text-gray-400">
                          {c.own.use.label}
                          {c.own.relaxed ? '・照明の緩和' : ''}
                          {c.r.ratioOv ? '・割合を入れ直し' : ''}
                          {v.by ? `・${v.by}` : ''}
                          {c.wall ? (c.wall.ok ? `・壁の開口 ${fmt(c.wall.add)} m² を有効(303 号 三号)` : `・303 号 三号は使えない(${c.target?.name} ${fmt(c.wall.hostEff)} < ${fmt(c.wall.need)} m²)`) : ''}
                          {c.wallNote ? `・${c.wallNote}` : ''}
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-mono">{fmt(n(c.r.floor))}</td>
                      <td className="py-1.5 text-right font-mono">{fracLabel(c.own.ratio)}</td>
                      <td className="py-1.5 text-right font-mono">{fmt(c.own.required)}{c.own.required50 !== null && <span className="block text-[10px] text-gray-400">50cm 以上 {fmt(c.own.required50)}</span>}</td>
                      <td className="py-1.5 text-right font-mono">{fmt(c.own.eff)}{c.own.eff50 !== null && <span className="block text-[10px] text-gray-400">{fmt(c.own.eff50)}</span>}</td>
                      <td className="py-1.5 text-right">
                        <span className={`font-mono ${v.ok ? '' : 'text-[#b4402f] font-bold'}`}>{Number.isFinite(v.margin) ? v.margin.toFixed(2) : '—'} {v.ok ? '収まる' : '足りない'}</span>
                        <span className="block h-px mt-1 bg-gray-200 relative">
                          <span className="absolute left-0 top-0 h-px" style={{ width: `${Math.min(Number.isFinite(v.margin) ? v.margin : 1, 1) * 100}%`, background: v.ok ? GREEN : RED }} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {calc.filter((c) => c.pair).map((c) => (
              <p key={c.r.id} className="text-[10px] text-gray-500 mt-1 font-mono">
                {c.r.name} + {c.target!.name}: 床面積 {fmt(c.pair!.floor)} m² × {fracLabel(c.pair!.ratio)} = 必要 {fmt(c.pair!.required)} m²、有効 {fmt(c.pair!.eff)} m² → {c.pair!.ok ? '収まる' : '足りない'}({LINKS.find((l) => l.id === c.r.link)?.basis})
              </p>
            ))}
          </section>

          {cur && (
            <section>
              <h3 className="yy-sec yy-kt-h2" style={{ marginTop: 4 }}>
                <span className="yy-sec__no">—</span>
                <span className="yy-sec__title">{cur.r.name} の窓</span>
                <span className="yy-sec__right">採光補正係数の内訳と逆算</span>
              </h3>
              {cur.own.wins.length === 0 ? (
                <p className="text-[11px] text-gray-500">窓がありません{cur.pair || verdicts[curIdx].by ? '(1 室とみなす相手の室の窓で見ています)' : ''}。</p>
              ) : (
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="text-[10px] text-gray-500 border-b border-[#3b3b3b]">
                      <th className="text-left py-1 font-normal">窓</th>
                      <th className="text-right py-1 font-normal">d / h</th>
                      <th className="text-right py-1 font-normal">式の値</th>
                      <th className="text-right py-1 font-normal">係数</th>
                      <th className="text-right py-1 font-normal">面積 → 有効</th>
                      <th className="text-right py-1 font-normal">足りないとき</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cur.own.wins.map((w, i) => {
                      const ws = cur.r.windows[i];
                      const area = toWin(ws).area;
                      const na = cur.win[i].area;
                      const sh = cur.win[i].shift;
                      const showRev = !verdicts[curIdx].ok && !cur.pair && !calc.some((x) => x.pair && x.target?.id === cur.r.id);
                      return (
                        <tr key={ws.id} className="border-b border-gray-200 align-top">
                          <td className="py-1.5 pr-2">
                            {ws.name}
                            <span className="block text-[10px] text-gray-400">
                              {ws.sky ? '天窓' : FACES.find((f) => f.id === ws.face)?.label}
                              {!ws.sky && ws.face !== 'adj' ? ` ${ws.width || 0}m` : ''}
                              {!ws.sky && ws.engawa ? '・縁側' : ''}
                            </span>
                          </td>
                          <td className="py-1.5 text-right font-mono whitespace-nowrap">
                            {w.ok ? w.ratio.toFixed(3) : '—'}
                            {w.ok && ws.parts.length > 1 && <span className="block text-[10px] text-gray-400">部分 {w.gov + 1} で決まる</span>}
                            {w.ok && <span className="block text-[10px] text-gray-400">水平距離 {fmt(w.dGov)} m</span>}
                          </td>
                          <td className="py-1.5 text-right font-mono whitespace-nowrap">
                            {w.ok ? w.raw.toFixed(2) : '—'}
                            {w.rule && <span className="block text-[10px] text-gray-400">{w.rule} により {w.adj.toFixed(1)}</span>}
                            {w.mult !== 1 && <span className="block text-[10px] text-gray-400">× {w.mult.toFixed(1)}</span>}
                            {w.capped && <span className="block text-[10px] text-gray-400">上限 3.0</span>}
                          </td>
                          <td className="py-1.5 text-right font-mono font-bold">{w.ok ? w.coef.toFixed(2) : <span className="text-[#b4402f] font-normal text-[10px]">{w.note}</span>}</td>
                          <td className="py-1.5 text-right font-mono whitespace-nowrap">{fmt(area)} → {fmt(w.eff)} m²</td>
                          <td className="py-1.5 text-right text-[10px] text-gray-600">
                            {showRev ? (
                              <>
                                {na ? <span className="block">面積を {fmt(na.area)} m² に(+{fmt(Math.max(0, na.area - area))})</span> : <span className="block text-gray-400">係数 0 なので面積では足せない</span>}
                                {sh ? <span className="block">境界線からあと {fmt(sh.shift)} m 離す(係数 {sh.coef.toFixed(2)})</span> : <span className="block text-gray-400">離しても係数 3.0 で足りない</span>}
                              </>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <p className="text-[10px] text-gray-400 mt-1">
                逆算はどちらも「その窓だけを変え、ほかの窓はそのまま」。離す距離は、その窓の直上の部分をすべて同じだけ境界線から遠ざけたとき(建物の配置を寄せ直す・ひさしを短くする場合の目安)。1cm 刻み。
              </p>
            </section>
          )}

          <div className="text-[10px] text-gray-500 space-y-1 border-t border-[#3b3b3b] pt-2">
            <p>
              <b>考え方</b> 有効採光面積 = Σ(窓の面積 × 採光補正係数)。係数は令 20 条 2 項: 直上の建物の各部分から境界線(道は反対側の境界線、公園・広場・川などは幅の 1/2 外側の線、同じ敷地の他の建物・自分の建物の他の部分は対向部)までの水平距離 d を、その部分から窓の中心までの垂直距離 h で割った値の最小(採光関係比率)に、住居系 6・工業系 8・商業系 10 を掛けて 1.4・1.0・1.0 を引く。道に面する窓は 1.0 未満なら 1.0(イ)、道に面しない窓は水平距離が 7m・5m・4m 以上で 1.0 未満なら 1.0(ロ)、未満で負なら 0(ハ)。天窓は × 3.0、幅 90cm 以上の縁側(ぬれ縁を除く)などの外側にある窓は × 0.7、最後に 3.0 を上限とする。半透明のひさしなど採光上支障のないひさしは直上の部分に入れない。
            </p>
            <p>
              <b>照合した出典</b> 建築基準法 第 28 条・施行令 第 19 条・第 20 条(e-Gov 法令検索、令和 8 年政令第 284 号 2026-11-01 施行の現行版)。昭和 55 年建設省告示第 1800 号と平成 15 年国土交通省告示第 303 号は e-Gov に現行の全文が無いため、国土交通省が掲載している改正告示(平成 30 年国交告第 474 号・令和 5 年国交告第 86 号)の新旧対照表で照合しました。
              <span className="text-[#b4402f]"> 要確認: これらより後の告示改正の有無は確かめられていません。</span>
              照明による緩和は確認申請の図書に照明設備の位置と照度を明示し、完了検査でシーリングローゼット等の位置を確かめる運用です(令和 5 年 3 月 24 日 国住指第 533 号)。
            </p>
            <p>
              <b>見ていないもの</b> 地階の居室・温湿度調整が要る作業室など法 28 条 1 項ただし書の居室、令 19 条 2 項 4 号で大臣が定める滞在時間の短い施設、特定行政庁の規則の中身(303 号 第一号の区域・第二号の基準)、開口部の面積の取り方(建具の内法・はめ殺し・格子など)の取扱い。告示 303 号 第二号は令 111 条・令 116 条の 2 の無窓居室の判定には使えません。この結果は検討の目安で、確認申請の審査の結果を保証するものではありません。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
