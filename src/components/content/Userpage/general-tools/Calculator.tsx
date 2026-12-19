'use client';

import React, { useState, useEffect, useRef } from 'react';
import { FiEdit2, FiPlusCircle, FiX } from 'react-icons/fi';
import ToolHeader from '../ToolHeader';
import { LockClosedIcon, LockOpenIcon } from '@heroicons/react/20/solid';
import { useAuth } from '@/lib/AuthContext';
import { db } from '@/lib/firebaseClient';
import { collection, addDoc, doc, updateDoc, onSnapshot, getDocs, query, orderBy, serverTimestamp, writeBatch, Timestamp } from 'firebase/firestore';
import GuestNote from './GuestNote';
import { useCloudPref } from './useCloudPref';

interface CalculationHistory {
  id: string;
  expression: string;
  result: string;
  timestamp: Date;
  memo: string;
  isLocked: boolean;
  /** 式から単位が一意に決まったときだけ入る。決まらなければ空。 */
  unit?: string;
}

const formatNumberString = (value: string): string => {
  if (!value) return value;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '+' || trimmed === 'Error') return value;
  if (/e|E/.test(trimmed)) return value;
  if (!/^[-+]?\d*\.?\d*$/.test(trimmed)) return value;

  const sign = trimmed.startsWith('-') ? '-' : '';
  const numericPart = trimmed.replace(/^[-+]/, '');
  const parts = numericPart.split('.');
  const fractionPart = parts[1];
  let integerPart = parts[0];

  if (!integerPart || integerPart === '') integerPart = '0';
  const formattedInt = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  if (fractionPart !== undefined) {
    return `${sign}${formattedInt}.${fractionPart}`;
  }

  return `${sign}${formattedInt}`;
};

const shouldAttachSignToNumber = (prevChar: string | null) => {
  if (prevChar === null) return true;
  const operators = ['+', '-', '*', '/', '^', '(', '×', '÷'];
  return operators.includes(prevChar);
};

const formatExpressionForDisplay = (expression: string): string => {
  if (!expression) return expression;

  let result = '';
  let buffer = '';
  let prevChar: string | null = null;

  const flushBuffer = () => {
    if (!buffer) return;
    result += formatNumberString(buffer);
    buffer = '';
  };

  for (let i = 0; i < expression.length; i++) {
    const ch = expression[i];
    const isDigit = ch >= '0' && ch <= '9';
    const isDot = ch === '.';
    const isLetter = /[a-zA-Z]/.test(ch);

    if (isDigit || (isDot && buffer !== '' && !buffer.includes('.'))) {
      buffer += ch;
    } else if (ch === '-' && shouldAttachSignToNumber(prevChar)) {
      if (buffer === '') {
        buffer = '-';
      } else {
        flushBuffer();
        buffer = '-';
      }
    } else if (ch === '+' && buffer === '' && shouldAttachSignToNumber(prevChar)) {
      buffer = '+';
    } else {
      flushBuffer();
      if (ch === '*') {
        result += '×';
      } else if (ch === '/') {
        result += '÷';
      } else {
        result += ch;
      }
    }

    if (!isLetter) {
      prevChar = ch;
    } else {
      prevChar = ch;
    }
  }

  flushBuffer();
  return result;
};

// --- 関数電卓の数式変換 ---
// 表示用の式（sin( / nCr / π / ^ など）をJavaScriptで評価できる形に直す。
// 置換は「1回のパスでまとめて」行う。個別に .replace を重ねると
// asin( → Math.asin( を作った直後に sin( が再マッチして壊れるため。
// 三角関数は角度の単位（DEG / RAD）で中身が変わるので、Math ではなく T.* に通す。
const FUNC_MAP: Record<string, string> = {
  asin: 'T.asin',
  acos: 'T.acos',
  atan: 'T.atan',
  sin: 'T.sin',
  cos: 'T.cos',
  tan: 'T.tan',
  log: 'Math.log10',
  ln: 'Math.log',
  sqrt: 'Math.sqrt',
  cbrt: 'Math.cbrt',
  exp: 'Math.exp',
};

// nCr（組合せ）。乗除を交互に行い、途中で桁溢れしないようにする。
const nCr = (n: number, r: number): number => {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) return NaN;
  let result = 1;
  for (let i = 1; i <= r; i++) {
    result = (result * (n - r + i)) / i;
  }
  return Math.round(result);
};

/** 角度の単位ごとの三角関数。建築の勾配・角度は度で考えるので、既定は DEG。 */
const makeTrig = (deg: boolean) => {
  const k = deg ? Math.PI / 180 : 1;
  return {
    sin: (x: number) => Math.sin(x * k),
    cos: (x: number) => Math.cos(x * k),
    tan: (x: number) => {
      // tan(90°) は定義されない。浮動小数で 1.6e16 のような値が出るのを止める
      if (deg && Math.abs((((x % 180) + 180) % 180) - 90) < 1e-9) return NaN;
      return Math.tan(x * k);
    },
    asin: (x: number) => Math.asin(x) / k,
    acos: (x: number) => Math.acos(x) / k,
    atan: (x: number) => Math.atan(x) / k,
  };
};

/** 閉じ忘れた括弧を末尾で閉じる（実機の電卓と同じ）。 */
const closeParens = (expr: string): string => {
  let depth = 0;
  for (const ch of expr) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
  }
  return depth > 0 ? expr + ')'.repeat(depth) : expr;
};

/** 0.1+0.2 が 0.30000000000000004 にならないよう、有効 12 桁で丸める。 */
const tidyNumber = (n: number): number => (n === 0 ? 0 : parseFloat(n.toPrecision(12)));

/** 計算できなかった理由。「Error」だけでは何を直せばよいか分からない。 */
const explainError = (raw: string, error: unknown): string => {
  let depth = 0;
  for (const ch of raw) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (depth < 0) return '閉じ括弧「)」が多すぎます。';
  }
  if (!raw.trim()) return '式がありません。';
  if (/[+\-*/^]$/.test(raw.trim())) return '式が演算子で終わっています。';
  const msg = error instanceof Error ? error.message : '';
  if (msg === 'Infinity') return '0 で割っているか、桁が大きすぎます。';
  if (msg === 'NaN') return '計算できない値です（√ の中が負、tan 90° など）。';
  return '式の書き方が正しくありません。';
};

const GUEST_HISTORY_KEY = 'yy-guest-calc-history';
const GUEST_HISTORY_MAX = 500;
const ANGLE_KEY = 'yy-calculator-angle';

/** 未ログインのとき、計算履歴はこのブラウザに置く。 */
const loadGuestHistory = (): CalculationHistory[] => {
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((h: any) => ({
      id: String(h.id),
      expression: String(h.expression ?? ''),
      result: String(h.result ?? ''),
      unit: h.unit ? String(h.unit) : '',
      memo: String(h.memo ?? ''),
      isLocked: Boolean(h.isLocked),
      timestamp: new Date(typeof h.timestamp === 'number' ? h.timestamp : Date.now()),
    }));
  } catch {
    return [];
  }
};

const saveGuestHistory = (items: CalculationHistory[]) => {
  try {
    // ロックした行は残し、残りは新しい順に上限まで
    const locked = items.filter((h) => h.isLocked);
    const rest = items.filter((h) => !h.isLocked).slice(0, Math.max(0, GUEST_HISTORY_MAX - locked.length));
    localStorage.setItem(
      GUEST_HISTORY_KEY,
      JSON.stringify([...locked, ...rest].map((h) => ({ ...h, timestamp: h.timestamp.getTime() })))
    );
  } catch {
    /* 保存できなくても、このページを開いている間は使える */
  }
};

const toEvaluableExpression = (raw: string): string =>
  raw
    // nCr は中置記法なので先に関数呼び出しへ（例: 5nCr2 → nCr(5,2)）
    .replace(/(\d+(?:\.\d+)?)nCr(\d+(?:\.\d+)?)/g, 'nCr($1,$2)')
    .replace(/\b(asin|acos|atan|sin|cos|tan|log|ln|sqrt|cbrt|exp)\(/g, (_m, name: string) => `${FUNC_MAP[name]}(`)
    .replace(/π/g, 'Math.PI')
    .replace(/\^/g, '**')
    // JSは -2**2 を構文エラーにするので、負数の底を括弧でくくる（電卓と同じ (-2)²=4）
    .replace(/(^|[+\-*/(,])(-\d+(?:\.\d+)?)\*\*/g, '$1($2)**');

/**
 * 単位つき計算。
 *
 * 式の中に「3間」「200㎡」のように単位を書けるようにする。数値に直して
 * 評価し、式全体で単位が 1 種類に定まるときだけ結果にその単位を付ける。
 * 2 種類以上混ざったときは何の値か決められないので、単位なしで返す。
 *
 * 長さは mm、面積は ㎡、体積は m³ に寄せる。図面が mm なので mm が基準。
 * 並び順が重要で、長いトークンから先に当てないと `mm` が `m` に食われる。
 */
const UNIT_TOKENS: Array<{ token: string; factor: number; unit: string }> = [
  // 尺貫法（長さ）
  { token: '丈', factor: 3030, unit: 'mm' },
  { token: '間', factor: 1818, unit: 'mm' },
  { token: '尺', factor: 303, unit: 'mm' },
  { token: '寸', factor: 30.3, unit: 'mm' },
  // 尺貫法（面積）
  { token: '坪', factor: 3.30579, unit: '㎡' },
  { token: '畳', factor: 1.6562, unit: '㎡' },
  // メートル法
  { token: '㎥', factor: 1, unit: 'm³' },
  { token: 'm³', factor: 1, unit: 'm³' },
  { token: '㎡', factor: 1, unit: '㎡' },
  { token: 'm2', factor: 1, unit: '㎡' },
  { token: 'mm', factor: 1, unit: 'mm' },
  { token: 'cm', factor: 10, unit: 'mm' },
  { token: 'km', factor: 1000000, unit: 'mm' },
  { token: 'm', factor: 1000, unit: 'mm' },
];

/** 単位トークンを含むか（履歴の表示切替に使う）。 */
const UNIT_PATTERN = new RegExp(
  `(\\d+(?:\\.\\d+)?)(${UNIT_TOKENS.map((u) => u.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
  'g'
);

/**
 * 単位つきの式を、数値だけの式と結果の単位に分ける。
 * 「半坪」のような言い方も実務では使うので 0.5 に開いてから処理する。
 */
const resolveUnits = (raw: string): { expression: string; unit: string | null } => {
  const expanded = raw.replace(/半(丈|間|尺|寸|坪|畳)/g, '0.5$1');
  const seen = new Set<string>();

  const expression = expanded.replace(UNIT_PATTERN, (_m, num: string, token: string) => {
    const found = UNIT_TOKENS.find((u) => u.token === token);
    if (!found) return _m;
    seen.add(found.unit);
    return `(${num}*${found.factor})`;
  });

  // % は「〜掛け」の意味でしか使わないので、単位には数えない
  const withPercent = expression.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');

  return { expression: withPercent, unit: seen.size === 1 ? [...seen][0] : null };
};

/**
 * 建築でよく置く単位体積重量。令84 の代表値。
 * 積載荷重のように用途で細かく変わるものは、こちらで表を決め打ちせず
 * ユーザーが自分の定数として登録する（下の CUSTOM_CONSTANTS_KEY）。
 */
const BUILTIN_CONSTANTS: Array<{ label: string; value: string; note: string }> = [
  { label: 'コンクリート', value: '23', note: 'kN/m³' },
  { label: '鉄筋コンクリート', value: '24', note: 'kN/m³' },
  { label: '鋼材', value: '77', note: 'kN/m³' },
  { label: '木材', value: '6', note: 'kN/m³' },
  { label: '水', value: '9.8', note: 'kN/m³' },
];

const CUSTOM_CONSTANTS_KEY = 'yy-calculator-constants';

/** PDF は innerHTML で組み立てるので、式やメモの記号をそのまま入れない。 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type CustomConstant = { id: string; label: string; value: string; note: string };

// SHIFT併用時に切り替わるボタン（表示ラベル → 入力トークン）
const SHIFT_ALIASES: Record<string, { label: string; input: string }> = {
  sin: { label: 'sin⁻¹', input: 'asin(' },
  cos: { label: 'cos⁻¹', input: 'acos(' },
  tan: { label: 'tan⁻¹', input: 'atan(' },
  log: { label: '10ˣ', input: '10^(' },
  ln: { label: 'eˣ', input: 'exp(' },
  '√': { label: '∛', input: 'cbrt(' },
  'x²': { label: 'x³', input: '^3' },
};


const Calculator: React.FC = () => {
  // 関数電卓の状態
  const [calculatorExpression, setCalculatorExpression] = useState('');
  const [calculatorDisplay, setCalculatorDisplay] = useState('0');
  // 計算履歴の状態を更新
  const [calculatorHistory, setCalculatorHistory] = useState<CalculationHistory[]>([]);
  const [shiftMode, setShiftMode] = useState(false);
  const [ansValue, setAnsValue] = useState('0');
  const [editingMemo, setEditingMemo] = useState<string | null>(null);
  const [tempMemo, setTempMemo] = useState('');
  const [lastCalculated, setLastCalculated] = useState<boolean>(false); // 計算直後かどうかを示すフラグ
  // 直前の計算で単位が一意に決まったとき、その単位。決まらなければ null。
  const [resultUnit, setResultUnit] = useState<string | null>(null);
  const [customConstants, setCustomConstants] = useState<CustomConstant[]>([]);
  const [showConstantForm, setShowConstantForm] = useState(false);
  const [newConstant, setNewConstant] = useState({ label: '', value: '', note: '' });
  const [isExporting, setIsExporting] = useState(false);
  
  const { currentUser } = useAuth();
  // 履歴の書き込み先。state の更新関数の中から見るので ref で持つ
  const uidRef = useRef<string | null>(null);
  uidRef.current = currentUser?.uid ?? null;
  // 角度の単位。建築では度で考えるので既定は DEG
  const [angleDeg, setAngleDeg] = useState(true);
  const [calcError, setCalcError] = useState('');

  // 見出し帯の「できること」から各機能へ飛ぶための足場。
  // 定数や計算書 PDF は履歴欄の右上に小さく置いてあり、気づかれていなかった。
  const unitKeysRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const [calcNotice, setCalcNotice] = useState('');
  const scrollToCalcRef = (r: React.RefObject<HTMLElement | null>) =>
    r.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /** 履歴を変える。未ログインならこのブラウザにも書く。 */
  const updateHistory = (fn: (prev: CalculationHistory[]) => CalculationHistory[]) => {
    setCalculatorHistory((prev) => {
      const next = fn(prev);
      if (!uidRef.current) saveGuestHistory(next);
      return next;
    });
  };

  useEffect(() => {
    try {
      if (localStorage.getItem(ANGLE_KEY) === 'rad') setAngleDeg(false);
    } catch {
      /* 既定の DEG で動く */
    }
  }, []);

  const toggleAngle = () => {
    const nextDeg = !angleDeg;
    setAngleDeg(nextDeg);
    try { localStorage.setItem(ANGLE_KEY, nextDeg ? 'deg' : 'rad'); } catch { /* 保存できなくても切り替えは効く */ }
  };

  useEffect(() => {
    if (!currentUser) {
      // 未ログイン: このブラウザに残した履歴を出す
      setCalculatorHistory(loadGuestHistory())
      return
    }

    const colRef = collection(db, 'users', currentUser.uid, 'calculatorHistory')
    const historyQuery = query(colRef, orderBy('timestamp', 'desc'))
    let first = true
    const unsubscribe = onSnapshot(historyQuery, (snap) => {
      // 端末の控え（キャッシュ）だけで「空」と出たときは、サーバーの答えを待ってから移行を決める
      if (first && snap.empty && snap.metadata.fromCache) return
      if (first) {
        first = false
        // 初めてログインした: クラウドが空で、このブラウザに履歴があれば上げる（手元の履歴を捨てない）
        const guest = loadGuestHistory()
        if (snap.empty && guest.length > 0) {
          const batch = writeBatch(db)
          guest.slice(0, 450).forEach((h) => {
            batch.set(doc(colRef), {
              expression: h.expression,
              result: h.result,
              unit: h.unit ?? '',
              memo: h.memo,
              isLocked: h.isLocked,
              isPinned: h.isLocked,
              timestamp: Timestamp.fromDate(h.timestamp),
            })
          })
          batch
            .commit()
            .then(() => {
              try { localStorage.removeItem(GUEST_HISTORY_KEY) } catch { /* 次回も空のクラウドにしか上げない */ }
            })
            .catch((error) => console.error('関数電卓履歴の移行に失敗しました', error))
          // 上げた分は次のスナップショットで届く。それまで手元の履歴を出しておく
          setCalculatorHistory(guest)
          return
        }
      }
      const histories: CalculationHistory[] = snap.docs.map((docSnap) => {
        const data = docSnap.data() as any
        const rawTimestamp = data.timestamp
        const timestamp =
          rawTimestamp?.toDate?.() ??
          (typeof rawTimestamp === 'number' ? new Date(rawTimestamp) : new Date())
        const isLocked = data.isLocked ?? data.isPinned ?? false
        return {
          id: docSnap.id,
          expression: data.expression || '',
          result: data.result || '',
          unit: data.unit || '',
          memo: data.memo || '',
          isLocked: Boolean(isLocked),
          timestamp,
        }
      })
      setCalculatorHistory(histories)
    })

    return () => unsubscribe()
  }, [currentUser])








  // 関数電卓の機能を更新
  const calculatorInput = (input: string) => {
    if (input !== 'SHIFT') setCalcError('');
    // 数字、小数点、演算子かどうかをチェック
    const isNumber = /[0-9.]/.test(input);
    const isOperator = ['+', '-', '×', '÷', '^'].includes(input);

    if (isNumber && lastCalculated) {
      // 計算直後に数字が入力された場合は新規入力として扱う
      setCalculatorExpression(input);
      setCalculatorDisplay(input);
      setLastCalculated(false);
      return;
    }

    switch (input) {
      case 'AC':
        setCalculatorExpression('');
        setCalculatorDisplay('0');
        setLastCalculated(false);
        break;
      case 'DEL':
        if (calculatorExpression.length > 0) {
          const newExpression = calculatorExpression.slice(0, -1);
          setCalculatorExpression(newExpression);
          setCalculatorDisplay(newExpression || '0');
        }
        setLastCalculated(false);
        break;
      case '=':
        calculateResult();
        setLastCalculated(true);
        break;
      case 'SHIFT':
        setShiftMode(!shiftMode);
        break;
      case 'π':
        appendToExpression('π');
        setLastCalculated(false);
        break;
      case 'x⁻¹':
        appendToExpression('^(-1)');
        setLastCalculated(false);
        break;
      case 'nCr':
        appendToExpression('nCr');
        setLastCalculated(false);
        break;
      case 'Ans':
        if (lastCalculated) {
          setCalculatorExpression(ansValue);
          setCalculatorDisplay(ansValue);
        } else {
        const newExprWithAns = calculatorExpression + ansValue;
        setCalculatorExpression(newExprWithAns);
        setCalculatorDisplay(newExprWithAns);
        }
        setLastCalculated(false);
        break;
      case '×':
        appendToExpression('*');
        setLastCalculated(false);
        break;
      case '÷':
        appendToExpression('/');
        setLastCalculated(false);
        break;
      // SHIFT併用で逆関数に切り替わるキー群
      case 'x²':
      case '√':
      case 'log':
      case 'ln':
      case 'sin':
      case 'cos':
      case 'tan': {
        const normal: Record<string, string> = {
          'x²': '^2', '√': 'sqrt(', log: 'log(', ln: 'ln(',
          sin: 'sin(', cos: 'cos(', tan: 'tan(',
        };
        appendToExpression(shiftMode ? SHIFT_ALIASES[input].input : normal[input]);
        if (shiftMode) setShiftMode(false); // 実機と同じくSHIFTは1回押すと解除
        setLastCalculated(false);
        break;
      }
      case 'x^':
        appendToExpression('^');
        setLastCalculated(false);
        break;
      case 'EXP':
        // 電卓の EXP は指数入力（×10ˣ）
        appendToExpression('*10^');
        setLastCalculated(false);
        break;
      case '(-)':
        // 符号入力。JS は -5 / 5+-3 をそのまま解釈できる
        appendToExpression('-');
        setLastCalculated(false);
        break;
      default:
        if (calculatorExpression === '0' && isNumber && input !== '.') {
          setCalculatorExpression(input);
          setCalculatorDisplay(input);
        } else {
        appendToExpression(input);
        }
        setLastCalculated(false);
        break;
    }
  };

  const appendToExpression = (value: string) => {
    const newExpression = calculatorExpression + value;
    setCalculatorExpression(newExpression);
    setCalculatorDisplay(newExpression);
  };

  // 安全な数式評価（evalを使わない）
  const safeEvaluate = (expr: string, deg: boolean): number => {
    // 許可する文字: 数字, 演算子, 括弧, 小数点, スペース, 既知のMath関数, nCr
    const sanitized = expr.replace(/\s/g, '');
    const withoutKnownTokens = sanitized
      .replace(/Math\.(asin|acos|atan|sin|cos|tan|log10|log|sqrt|cbrt|exp|PI|E)\b/g, '')
      .replace(/T\.(asin|acos|atan|sin|cos|tan)\b/g, '')
      .replace(/nCr/g, '');
    // 未知の識別子が残っていたら評価しない
    if (/[a-zA-Z]/.test(withoutKnownTokens)) {
      throw new Error('Invalid expression');
    }
    // Function constructorで評価（グローバルスコープにアクセスできない）
    const fn = new Function('Math', 'nCr', 'T', `"use strict"; return (${expr});`);
    const result = fn(Math, nCr, makeTrig(deg));
    if (typeof result !== 'number') throw new Error('Invalid result');
    if (Number.isNaN(result)) throw new Error('NaN');
    if (!isFinite(result)) throw new Error('Infinity');
    return result;
  };

  // 計算結果を履歴に追加する関数を更新
  const calculateResult = async () => {
    try {
      // 単位を数値へ開いてから評価する。単位が一意なら結果に付ける。
      const { expression: numeric, unit } = resolveUnits(closeParens(calculatorExpression));
      const result = tidyNumber(safeEvaluate(toEvaluableExpression(numeric), angleDeg));
      const resultString = result.toString();
      setCalcError('');

      setCalculatorDisplay(resultString);
      setAnsValue(resultString);
      setResultUnit(unit);

      // 履歴に追加
      const historyItem: CalculationHistory = {
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        expression: calculatorExpression,
        result: resultString,
        timestamp: new Date(),
        memo: '',
        isLocked: false,
        unit: unit ?? ''
      };

      // 先に式欄を結果へ置き換える（保存を待つ間に次の入力が来ても崩れない）
      setCalculatorExpression(resultString);

      if (currentUser) {
        try {
          const colRef = collection(db, 'users', currentUser.uid, 'calculatorHistory')
          const docRef = await addDoc(colRef, {
            expression: historyItem.expression,
            result: historyItem.result,
            unit: historyItem.unit,
            memo: '',
            isLocked: false,
            isPinned: false,
            timestamp: serverTimestamp(),
          })
          setCalculatorHistory(prev => prev.some(h => h.id === docRef.id) ? prev : [{ ...historyItem, id: docRef.id }, ...prev])
        } catch (error) {
          console.error('関数電卓履歴の保存に失敗しました', error)
          setCalculatorHistory(prev => [historyItem, ...prev])
          setCalcNotice('計算履歴をアカウントに保存できませんでした。通信を確かめてください。')
        }
      } else {
        updateHistory(prev => [historyItem, ...prev])
      }
    } catch (error) {
      setCalculatorDisplay('Error');
      setCalcError(explainError(calculatorExpression, error));
    }
  };

  // 自分で登録した定数の読み込み。積載荷重など用途で変わる値はここに入る想定。
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_CONSTANTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCustomConstants(parsed);
      }
    } catch {
      /* 読めなくても組込みの定数だけで動く */
    }
  }, []);

  const saveConstants = (next: CustomConstant[]) => {
    setCustomConstants(next);
    try {
      localStorage.setItem(CUSTOM_CONSTANTS_KEY, JSON.stringify(next));
    } catch {
      /* 保存できなくても、このセッション中は使える */
    }
  };

  // ログイン中は自分の定数を端末間で同じにする（users/{uid}/toolSettings/calculatorConstants）
  useCloudPref<CustomConstant[]>(currentUser?.uid, 'calculatorConstants', customConstants, (items) => {
    if (Array.isArray(items)) saveConstants(items);
  });

  const addConstant = () => {
    const label = newConstant.label.trim();
    if (!label || !newConstant.value.trim()) return;
    saveConstants([
      ...customConstants,
      { id: `c-${Date.now()}`, label, value: newConstant.value.trim(), note: newConstant.note.trim() },
    ]);
    setNewConstant({ label: '', value: '', note: '' });
    setShowConstantForm(false);
  };

  /**
   * 計算書の書き出し。ロックした履歴とメモがそのまま根拠の一覧になる。
   * 手元の検討を提出物に付けるとき、電卓の画面を撮るしかなかったのを置き換える。
   */
  const exportCalculationSheet = async () => {
    const rows = calculatorHistory.filter((item) => item.isLocked);
    const target = rows.length > 0 ? rows : calculatorHistory;
    if (target.length === 0) {
      setCalcNotice('書き出す計算がありません。「=」で計算すると履歴に残り、計算書に載せられます。');
      return;
    }
    setCalcNotice('');

    setIsExporting(true);
    try {
      const html2pdfModule = await import('html2pdf.js');
      const html2pdf = (html2pdfModule as any).default || html2pdfModule;

      const container = document.createElement('div');
      container.style.padding = '16mm';
      container.style.fontFamily = "'Noto Sans JP', sans-serif";
      container.style.fontSize = '11px';
      container.style.color = '#111';

      const today = new Date().toLocaleDateString('ja-JP');
      const bodyRows = target
        .map((item, i) => {
          const value = `${formatNumberString(item.result)}${item.unit ? ` ${item.unit}` : ''}`;
          return `<tr>
            <td style="border:1px solid #ccc;padding:5px;text-align:right;width:32px;">${i + 1}</td>
            <td style="border:1px solid #ccc;padding:5px;">${escapeHtml(formatExpressionForDisplay(item.expression))}</td>
            <td style="border:1px solid #ccc;padding:5px;text-align:right;font-weight:bold;white-space:nowrap;">${escapeHtml(value)}</td>
            <td style="border:1px solid #ccc;padding:5px;">${escapeHtml(item.memo || '')}</td>
          </tr>`;
        })
        .join('');

      container.innerHTML = `
        <h1 style="font-size:16px;margin:0 0 4px;">計算書</h1>
        <p style="font-size:10px;color:#666;margin:0 0 12px;">作成日 ${today} ／ yaneyuka 関数電卓</p>
        <table style="width:100%;border-collapse:collapse;">
          <thead>
            <tr style="background:#f1f1f1;">
              <th style="border:1px solid #ccc;padding:5px;">No</th>
              <th style="border:1px solid #ccc;padding:5px;text-align:left;">式</th>
              <th style="border:1px solid #ccc;padding:5px;">結果</th>
              <th style="border:1px solid #ccc;padding:5px;text-align:left;">摘要</th>
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>
      `;

      document.body.appendChild(container);
      await html2pdf()
        .set({
          margin: 0,
          filename: `計算書_${today.replace(/\//g, '')}.pdf`,
          html2canvas: { scale: 2 },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(container)
        .save();
      document.body.removeChild(container);
    } catch (error) {
      console.error('計算書の書き出しに失敗しました', error);
      setCalcNotice('計算書の書き出しに失敗しました。もう一度押すか、ページを再読み込みしてください。');
    } finally {
      setIsExporting(false);
    }
  };

  const clearCalculatorHistory = async () => {
    const deletable = calculatorHistory.filter(item => !item.isLocked);
    if (deletable.length === 0) return;
    if (!confirm(`ロックしていない履歴 ${deletable.length} 件を削除します。よろしいですか？`)) return;

    updateHistory(prev => prev.filter(item => item.isLocked));
    if (!currentUser) return;

    try {
      const colRef = collection(db, 'users', currentUser.uid, 'calculatorHistory')
      const snap = await getDocs(colRef)
      if (!snap.empty) {
        const batch = writeBatch(db)
        let hasDeletion = false
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data() as any
          const locked = data?.isLocked ?? data?.isPinned ?? false
          if (!locked) {
            batch.delete(docSnap.ref)
            hasDeletion = true
          }
        })
        if (hasDeletion) {
          await batch.commit()
        }
      }
    } catch (error) {
      console.error('関数電卓履歴の削除に失敗しました', error)
    }
  };

  // ロック機能の追加
  const toggleLock = async (id: string) => {
    const target = calculatorHistory.find(item => item.id === id)
    const nextLocked = target ? !target.isLocked : true

    updateHistory(prev =>
      prev.map(item =>
        item.id === id ? { ...item, isLocked: nextLocked } : item
      )
    );

    if (!currentUser || !target) return

    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'calculatorHistory', id), { isLocked: nextLocked, isPinned: nextLocked })
    } catch (error) {
      console.error('関数電卓履歴のロック更新に失敗しました', error)
    }
  };

  const startEditingMemo = (id: string, currentMemo: string) => {
    setEditingMemo(id);
    setTempMemo(currentMemo || '');
  };

  const saveMemoToHistory = async (id: string) => {
    const memoToSave = tempMemo;
    updateHistory(prev =>
      prev.map(item =>
        item.id === id ? { ...item, memo: memoToSave } : item
      )
    );
    setEditingMemo(null);
    setTempMemo('');

    if (!currentUser) return

    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'calculatorHistory', id), { memo: memoToSave })
    } catch (error) {
      console.error('関数電卓履歴のメモ保存に失敗しました', error)
    }
  };

  /** 履歴の結果を、いまの式に入れる（計算直後なら置き換える）。 */
  const reuseResult = (value: string) => {
    setCalcError('');
    const next = lastCalculated || calculatorExpression === '' ? value : calculatorExpression + value;
    setCalculatorExpression(next);
    setCalculatorDisplay(next);
    setLastCalculated(false);
  };

  /** 表示中の結果をクリップボードへ。 */
  const copyResult = async () => {
    const value = calculatorDisplay;
    if (!value || value === 'Error') return;
    try {
      await navigator.clipboard.writeText(value);
      setCalcNotice(`「${value}」をコピーしました。`);
    } catch {
      setCalcNotice('コピーできませんでした。結果の欄を選んでコピーしてください。');
    }
  };

  const cancelEditingMemo = () => {
    setEditingMemo(null);
    setTempMemo('');
  };

  // 計算履歴の表示を更新
  const renderCalculatorHistory = () => {
    const sortedHistory = [...calculatorHistory].sort((a, b) => {
      if (a.isLocked && !b.isLocked) return -1;
      if (!a.isLocked && b.isLocked) return 1;
      return b.timestamp.getTime() - a.timestamp.getTime();
    });

    if (sortedHistory.length === 0) {
      return (
        <p className="text-[11px] text-gray-500">
          まだ計算がありません。「=」で確定した式がここに残り、鍵を掛けた行が計算書 PDF の根拠になります。
        </p>
      );
    }

    return (
      <div className="space-y-2">
        {sortedHistory.map((item, index) => {
          const formattedResult = formatNumberString(item.result);
          return (
          <div 
            key={`${item.id}-${index}`} 
            className={`p-2 border ${item.isLocked ? 'bg-white border-[#141414] border-l-[#52AA96]' : 'bg-white border-gray-200'}`}
          >
            <div className="flex items-center gap-2">
              {/* ピン留めとメモボタン */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => toggleLock(item.id)}
                  title={item.isLocked ? 'ロックを外す' : 'ロック（ALL CLEAR で消えず、計算書に載る）'}
                  className={`p-1 hover:bg-gray-200 transition-colors ${item.isLocked ? 'text-gray-900' : 'text-gray-400'}`}
                >
                  {item.isLocked ? <LockClosedIcon className="w-3 h-3" /> : <LockOpenIcon className="w-3 h-3" />}
                </button>
                {!editingMemo || editingMemo !== item.id ? (
                  <button
                    onClick={() => startEditingMemo(item.id, item.memo || '')}
                    title="摘要メモ"
                    className="p-1 text-xs text-gray-400 hover:text-gray-900 transition-colors"
                  >
                    {item.memo ? <FiEdit2 className="w-3 h-3" /> : <FiPlusCircle className="w-3 h-3" />}
                  </button>
                ) : null}
              </div>

              {/* メモ表示または編集フォーム */}
              {editingMemo === item.id ? (
                <div className="flex-1 flex items-center gap-1">
                  <input
                    type="text"
                    value={tempMemo}
                    onChange={(e) => setTempMemo(e.target.value)}
                    placeholder="メモを入力..."
                    className="flex-1 text-xs border px-2 py-1 focus:outline-none"
                  />
                  <button
                    onClick={() => saveMemoToHistory(item.id)}
                    className="yy-btn yy-btn--primary !px-2 !py-1"
                  >
                    保存
                  </button>
                  <button
                    onClick={cancelEditingMemo}
                    className="yy-btn !px-2 !py-1"
                  >
                    キャンセル
                  </button>
                </div>
              ) : (
                <>
                  {/* メモ内容 */}
                  {item.memo && (
                    <div className="text-xs text-gray-600 bg-white px-2 py-1 border-l border-gray-300 min-w-[100px] max-w-[200px] truncate">
                      {item.memo}
                    </div>
                  )}

                  {/* 計算式と結果 */}
                  <button
                    type="button"
                    onClick={() => reuseResult(item.result)}
                    title="押すと結果を式に入れる"
                    className="flex-1 min-w-0 text-left text-xs break-all hover:bg-gray-50"
                    style={{ fontFamily: "'Roboto', sans-serif" }}
                  >
                    <span className="text-gray-600">{formatExpressionForDisplay(item.expression)}</span>
                    <span className="text-gray-400 mx-1">=</span>
                    <span className="text-gray-800 font-bold">{formattedResult}</span>
                    {item.unit && <span className="text-gray-800 font-bold ml-1">{item.unit}</span>}
                  </button>
                </>
              )}
            </div>
          </div>
        )})}
      </div>
    );
  };

  // 物理キーボードからの入力。
  // 以前は GeneralTools 側で activeTab を見て振り分けていたが、
  // このツールが表示されているときだけマウントされるので、ここで持てば条件が要らない。
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 入力フィールドでの入力時は無視
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      // Ctrl+C（文字を選んでいないとき）は結果をコピーする
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
        e.preventDefault();
        copyResult();
        return;
      }
      // Ctrl+- の縮小などブラウザの操作は奪わない
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // 電卓が受け取るキーはブラウザ既定動作（Backspaceで前ページへ戻る等）を止める
      const handledKeys = ['0','1','2','3','4','5','6','7','8','9','.','+','-','*','/','Enter','=','Backspace','Delete','Escape','(',')','^','%'];
      if (handledKeys.includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case '0': case '1': case '2': case '3': case '4':
        case '5': case '6': case '7': case '8': case '9':
        case '.':
          calculatorInput(e.key);
          break;
        case '+': calculatorInput('+'); break;
        case '-': calculatorInput('-'); break;
        case '*': calculatorInput('×'); break;
        case '/': calculatorInput('÷'); break;
        case 'Enter': case '=': calculatorInput('='); break;
        case 'Backspace': calculatorInput('DEL'); break;
        case 'Delete': case 'Escape': calculatorInput('AC'); break;
        case '%': calculatorInput('%'); break;
        case '(': calculatorInput('('); break;
        case ')': calculatorInput(')'); break;
        case '^': calculatorInput('x^'); break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [calculatorInput, copyResult]);

  // SHIFT中は逆関数ラベルに差し替える
  const keyLabel = (key: string) => (shiftMode && SHIFT_ALIASES[key] ? SHIFT_ALIASES[key].label : key);

  return (
    <div className="w-full bg-white border-b border-gray-100">
      <ToolHeader
        no="05"
        code="CALC"
        title="関数電卓"
        description="間・尺・坪・畳のまま計算し、根拠にメモを付けて計算書 PDF にまとめる。"
        features={[
          {
            label: '尺貫法・単位つき計算',
            hint: '数値のあとに 間・尺・寸・坪・畳・㎡ を付けると単位つきで計算する',
            onClick: () => scrollToCalcRef(unitKeysRef),
          },
          {
            label: '建築定数',
            hint: '単位体積重量の代表値と、自分で登録した定数を式に入れる',
            active: showConstantForm,
            onClick: () => { setShowConstantForm(true); scrollToCalcRef(historyRef); },
          },
          {
            label: '計算履歴・メモ・ロック',
            hint: '「=」で確定した式が残り、行ごとにメモとロックを付けられる。未ログインはこのブラウザに、ログインするとアカウントに保存',
            onClick: () => scrollToCalcRef(historyRef),
          },
          {
            label: '計算書PDF',
            hint: 'ロックした履歴（無ければ全件）を式・結果・摘要の表にして書き出す',
            onClick: () => scrollToCalcRef(historyRef),
          },
        ]}
      />
      {calcNotice && (
        <p className="px-4 py-1.5 text-[11px] text-gray-600 border-b border-gray-200" role="status">{calcNotice}</p>
      )}
      <div className="p-3">
    <div className="flex flex-col md:flex-row gap-4">
      {/* 関数電卓本体 */}
      <div className="w-full max-w-[18rem] bg-gray-800 self-start border border-[#3b3b3b] flex-shrink-0 h-fit">
        <div className="px-2 py-1.5 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <p className="yy-mono text-[10px] tracking-[0.12em] uppercase text-gray-400 mr-auto">Scientific</p>
            <button
              type="button"
              onClick={toggleAngle}
              title="三角関数の角度の単位（押すと切り替え）"
              className="yy-mono text-[10px] tracking-[0.12em] uppercase text-gray-300 hover:text-[#52AA96]"
            >
              {angleDeg ? 'DEG' : 'RAD'}
            </button>
            <button
              type="button"
              onClick={copyResult}
              title="結果をコピー（Ctrl+C）"
              className="yy-mono text-[10px] tracking-[0.12em] uppercase text-gray-300 hover:text-[#52AA96]"
            >
              Copy
            </button>
          </div>
        </div>
        <div className="p-2 pb-3">
          <div className="space-y-3">
            <div className="bg-gray-900 p-2 h-16 flex flex-col justify-between">
              <input 
                type="text" 
                value={formatExpressionForDisplay(calculatorExpression)}
                className="w-full bg-transparent text-right text-xs text-gray-400 focus:outline-none overflow-hidden" 
                readOnly 
              />
              <div className="flex items-baseline justify-end gap-1.5">
                <input
                  type="text"
                  value={formatExpressionForDisplay(calculatorDisplay)}
                  className="flex-1 min-w-0 bg-transparent text-right text-xl font-mono focus:outline-none text-gray-100 overflow-hidden"
                  readOnly
                  aria-label="計算結果"
                />
                {/* 単位が一意に決まった計算だけ、結果の横に出す */}
                {resultUnit && <span className="text-sm text-[#52AA96] font-bold shrink-0">{resultUnit}</span>}
              </div>
            </div>
            {/* 計算できなかった理由。「Error」だけでは直し方が分からない */}
            {calcError && (
              <p className="text-[10px] text-gray-300 -mt-2" role="alert">{calcError}</p>
            )}

            {/* 尺貫法・単位キー。数値のうしろに付けると単位つきの計算になる */}
            <div ref={unitKeysRef} className="grid grid-cols-8 gap-1 yy-keypad scroll-mt-4">
              {['間', '尺', '寸', '坪', '畳', '㎡', 'm', '%'].map((u) => (
                <button
                  key={u}
                  onClick={() => calculatorInput(u)}
                  className="yy-key-unit text-[10px] bg-teal-800 text-teal-100 active:translate-y-[0.5px] transition-all py-1 px-1 text-center"
                >
                  {u}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-5 gap-1 yy-keypad">
              {/* Row 1 */}
              <button onClick={() => calculatorInput('SHIFT')} className={`text-[10px] ${shiftMode ? 'bg-gray-700 text-[#52AA96] outline outline-1 -outline-offset-1 outline-[#52AA96]' : 'bg-gray-700 text-gray-200'} hover:bg-gray-600 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center`}>SHIFT</button>
              <button onClick={() => calculatorInput('π')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">π</button>
              <button onClick={() => calculatorInput('x⁻¹')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">x⁻¹</button>
              <button onClick={() => calculatorInput('DEL')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">DEL</button>
              <button onClick={() => calculatorInput('AC')} className="text-[10px] bg-gray-600 hover:bg-gray-500 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">AC</button>

              {/* Row 2 */}
              <button onClick={() => calculatorInput('x²')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('x²')}</button>
              <button onClick={() => calculatorInput('x^')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">x^</button>
              <button onClick={() => calculatorInput('√')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('√')}</button>
              <button onClick={() => calculatorInput('log')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('log')}</button>
              <button onClick={() => calculatorInput('ln')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('ln')}</button>

              {/* Row 3 */}
              <button onClick={() => calculatorInput('sin')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('sin')}</button>
              <button onClick={() => calculatorInput('cos')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('cos')}</button>
              <button onClick={() => calculatorInput('tan')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">{keyLabel('tan')}</button>
              <button onClick={() => calculatorInput('nCr')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">nCr</button>
              <button onClick={() => calculatorInput('EXP')} className="yy-key-fn text-[10px] bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all py-1.5 px-1 text-center">EXP</button>

              {/* Row 4 */}
              <button onClick={() => calculatorInput('7')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">7</button>
              <button onClick={() => calculatorInput('8')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">8</button>
              <button onClick={() => calculatorInput('9')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">9</button>
              <button onClick={() => calculatorInput('(')} className="yy-key-fn py-2 px-1 text-center text-[10px] font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">(</button>
              <button onClick={() => calculatorInput(')')} className="yy-key-fn py-2 px-1 text-center text-[10px] font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">)</button>

              {/* Row 5 */}
              <button onClick={() => calculatorInput('4')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">4</button>
              <button onClick={() => calculatorInput('5')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">5</button>
              <button onClick={() => calculatorInput('6')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">6</button>
              <button onClick={() => calculatorInput('×')} className="yy-key-fn py-2 px-1 text-center text-sm font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">×</button>
              <button onClick={() => calculatorInput('÷')} className="yy-key-fn py-2 px-1 text-center text-sm font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">÷</button>

              {/* Row 6 */}
              <button onClick={() => calculatorInput('1')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">1</button>
              <button onClick={() => calculatorInput('2')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">2</button>
              <button onClick={() => calculatorInput('3')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">3</button>
              <button onClick={() => calculatorInput('+')} className="yy-key-fn py-2 px-1 text-center text-sm font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">+</button>
              <button onClick={() => calculatorInput('-')} className="yy-key-fn py-2 px-1 text-center text-sm font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">-</button>

              {/* Row 7 */}
              <button onClick={() => calculatorInput('0')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">0</button>
              <button onClick={() => calculatorInput('.')} className="yy-key-num py-2 px-1 text-center text-sm font-mono bg-gray-900 text-gray-200 active:translate-y-[0.5px] transition-all">.</button>
              <button onClick={() => calculatorInput('(-)')} className="yy-key-fn py-2 px-1 text-center text-[10px] font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">(-)</button>
              <button onClick={() => calculatorInput('Ans')} className="yy-key-fn py-2 px-1 text-center text-[10px] font-mono bg-gray-700 text-gray-200 active:translate-y-[0.5px] transition-all">Ans</button>
              <button onClick={() => calculatorInput('=')} className="py-2 px-1 text-center text-sm font-mono bg-orange-500 hover:bg-orange-600 text-white active:translate-y-[0.5px] transition-all">=</button>
            </div>
          </div>
        </div>
      </div>

      {/* 計算履歴 */}
      <div ref={historyRef} className="flex-1 min-w-0 bg-white border border-[#3b3b3b] min-h-0 h-[600px] scroll-mt-4 flex flex-col">
        <div className="px-3 py-2 border-b border-[#3b3b3b] flex flex-wrap justify-between items-center gap-2">
          <h3 className="yy-mono text-[10px] tracking-[0.12em] uppercase text-gray-500 shrink-0">計算履歴 <span className="ml-1">{String(calculatorHistory.length).padStart(3, '0')}</span></h3>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShowConstantForm((v) => !v)}
              className={`px-2 py-1 text-xs transition-colors border ${
                showConstantForm
                  ? 'bg-[#3b3b3b] border-[#3b3b3b] text-white'
                  : 'bg-white border-gray-300 text-gray-600 hover:border-[#3b3b3b]'
              }`}
            >
              定数
            </button>
            <button
              onClick={exportCalculationSheet}
              disabled={isExporting}
              className="px-2 py-1 text-xs text-white bg-gray-700 hover:bg-gray-800 transition-colors disabled:bg-gray-300 whitespace-nowrap"
            >
              {isExporting ? '出力中…' : '計算書PDF'}
            </button>
            <button
              onClick={clearCalculatorHistory}
              className="px-2 py-1 text-xs border border-gray-300 bg-white text-gray-600 hover:text-red-600 hover:border-red-600 transition-colors whitespace-nowrap"
            >
              ALL CLEAR
            </button>
          </div>
        </div>
        {!currentUser && <GuestNote className="px-3 py-1.5 border-b border-gray-200" />}

        {/* 建築定数。押すと式に値が入る。組込みは単位体積重量の代表値だけ。 */}
        {showConstantForm && (
          <div className="px-3 py-2 border-b border-gray-200 bg-gray-50">
            <div className="flex flex-wrap gap-1 mb-2">
              {BUILTIN_CONSTANTS.map((c) => (
                <button
                  key={c.label}
                  onClick={() => calculatorInput(c.value)}
                  title={`${c.value} ${c.note}`}
                  className="text-[10px] px-2 py-1 border bg-white border-gray-300 text-gray-800 hover:border-[#3b3b3b] transition-colors"
                >
                  {c.label} <span className="yy-mono text-gray-400">{c.value}</span>
                </button>
              ))}
              {customConstants.map((c) => (
                <span key={c.id} className="inline-flex items-center border bg-white border-gray-300 overflow-hidden">
                  <button
                    onClick={() => calculatorInput(c.value)}
                    title={`${c.value} ${c.note}`}
                    className="text-[10px] px-2 py-1 text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    {c.label} <span className="text-gray-400">{c.value}</span>
                  </button>
                  <button
                    onClick={() => saveConstants(customConstants.filter((x) => x.id !== c.id))}
                    className="px-1.5 py-1 text-[10px] text-gray-300 hover:text-red-500 transition-colors"
                    title="削除"
                  >
                    <FiX className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newConstant.label}
                onChange={(e) => setNewConstant({ ...newConstant, label: e.target.value })}
                placeholder="名称（例: 積載荷重 事務室 床）"
                className="flex-1 text-[11px] px-2 py-1 border border-gray-200 bg-white outline-none"
              />
              <input
                type="text"
                value={newConstant.value}
                onChange={(e) => setNewConstant({ ...newConstant, value: e.target.value })}
                placeholder="値"
                className="w-20 text-right text-[11px] px-2 py-1 border border-gray-200 bg-white outline-none"
              />
              <input
                type="text"
                value={newConstant.note}
                onChange={(e) => setNewConstant({ ...newConstant, note: e.target.value })}
                placeholder="単位"
                className="w-20 text-[11px] px-2 py-1 border border-gray-200 bg-white outline-none"
              />
              <button
                onClick={addConstant}
                className="yy-btn yy-btn--primary !px-2.5 !py-1"
              >
                追加
              </button>
            </div>
            <p className="text-[10px] text-gray-400 mt-1.5">
              組込みは単位体積重量（kN/m³）の代表値です。用途で変わる値は自分で登録してください。
            </p>
          </div>
        )}
        <div className="p-3 flex-1 min-h-0 overflow-y-auto">
          {renderCalculatorHistory()}
                  </div>
          </div>
                  </div>
      </div>
    </div>
  );
};

export default Calculator;
