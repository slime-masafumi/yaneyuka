/**
 * お問い合わせ(広告掲載の相談 / 掲載情報の訂正・追加 / ご意見・ご要望)の入力仕様。
 *
 * フォーム(ブラウザ)と /api/contact(サーバー)が同じ表を読む。
 * 2026-12 まで: フォームが送る privacy(真偽値)と ts(数値)を API が「文字列ではない」と
 * 拒否していて、掲載希望とご意見の両方が 400 になっていた。しかもフォームは応答を見ずに
 * 「受け付けました」と出していた。仕様を 1 か所にして食い違いを起こさない。
 *
 * ここはブラウザとサーバーとテスト(node)の 3 か所から読むので、@/ の別名や Node 専用の API を使わない。
 */

export type ContactKind = 'advertise' | 'correction' | 'feedback';

type FieldSpec =
  | { type: 'text'; required?: boolean; max: number; label: string }
  | { type: 'email'; required?: boolean; label: string }
  | { type: 'phone'; label: string }
  | { type: 'enum'; required?: boolean; values: readonly string[]; label: string }
  | { type: 'consent'; label: string };

/** 相談したい掲載の種類(広告掲載の相談) */
export const ADVERTISE_PLANS = ['未定・まず相談したい', '製品紹介', 'カテゴリ協賛', '特集・タイアップ', '新製品の情報提供'] as const;

/** 掲載情報の訂正・追加で選ぶ内容。広告の相談は別の入口(advertise)へ案内する */
export const CORRECTION_REASONS = [
  'リンク切れの報告',
  '掲載情報の訂正',
  '新しいカタログの登録',
  'CADデータの追加',
  '取扱製品の追加',
  'メーカー情報の変更',
] as const;

/** メーカー表の資料の種類(訂正の対象) */
export const RESOURCE_KINDS = ['商品ページ', 'カタログ', 'CAD', 'サンプル', '営業所', 'お問い合わせ', '社名・その他'] as const;

export const CONTACT_FIELDS: Record<ContactKind, Record<string, FieldSpec>> = {
  advertise: {
    company: { type: 'text', required: true, max: 120, label: '会社名' },
    department: { type: 'text', max: 120, label: '部署名' },
    name: { type: 'text', required: true, max: 80, label: 'ご担当者名' },
    email: { type: 'email', required: true, label: 'メールアドレス' },
    phone: { type: 'phone', label: '電話番号' },
    plan: { type: 'enum', required: true, values: ADVERTISE_PLANS, label: 'ご相談の内容' },
    category: { type: 'text', max: 60, label: '建材の分類' },
    subcategory: { type: 'text', max: 60, label: '小分類' },
    placement: { type: 'text', max: 60, label: '掲載位置' },
    message: { type: 'text', max: 4000, label: 'ご相談の詳細' },
    privacy: { type: 'consent', label: 'プライバシーポリシーへの同意' },
  },
  correction: {
    reason: { type: 'enum', required: true, values: CORRECTION_REASONS, label: 'ご連絡の内容' },
    maker: { type: 'text', required: true, max: 120, label: 'メーカー名' },
    category: { type: 'text', max: 60, label: '建材の分類' },
    subcategory: { type: 'text', max: 60, label: '小分類' },
    resource: { type: 'enum', values: RESOURCE_KINDS, label: '対象の資料' },
    targetUrl: { type: 'text', max: 500, label: '現在のリンク先' },
    correctUrl: { type: 'text', max: 500, label: '正しいリンク先' },
    name: { type: 'text', max: 80, label: 'お名前' },
    email: { type: 'email', label: 'メールアドレス' },
    message: { type: 'text', max: 4000, label: '詳細' },
    privacy: { type: 'consent', label: 'プライバシーポリシーへの同意' },
  },
  feedback: {
    nickname: { type: 'text', max: 80, label: 'お名前' },
    email: { type: 'email', label: 'メールアドレス' },
    message: { type: 'text', required: true, max: 4000, label: 'ご意見・ご要望' },
  },
};

/** フォームが読む:その欄が必須か・最大文字数 */
export function fieldRule(kind: ContactKind, field: string): { required: boolean; max?: number; label: string } {
  const spec = CONTACT_FIELDS[kind][field];
  if (!spec) return { required: false, label: field };
  if (spec.type === 'consent') return { required: true, label: spec.label };
  if (spec.type === 'phone') return { required: false, max: 30, label: spec.label };
  if (spec.type === 'email') return { required: Boolean(spec.required), max: 254, label: spec.label };
  if (spec.type === 'enum') return { required: Boolean(spec.required), label: spec.label };
  return { required: Boolean(spec.required), max: spec.max, label: spec.label };
}

/** 入力の誤りの種類(画面の文言は errorText が作る) */
export type FieldError = 'required' | 'too_long' | 'invalid_email' | 'invalid_phone' | 'invalid_choice' | 'consent_required' | 'invalid_type';

export type ContactData = {
  kind: ContactKind;
  /** 二重送信を防ぐための印。フォームを開いたときにブラウザが 1 つ作り、再送でも同じものを送る */
  requestId: string;
  /** 送信したページのパス(/exterior-wall/alc/ など)。クエリは含めない */
  sourcePath: string;
  /** ログイン中の利用者の ID(ご意見のみ・任意) */
  user: string;
  fields: Record<string, string | boolean>;
};

export type ValidateResult =
  | { ok: true; data: ContactData }
  | { ok: false; error: 'invalid_payload' | 'invalid_kind' | 'invalid_request_id' | 'validation'; fields?: Record<string, FieldError> };

const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function isValidEmail(v: string): boolean {
  if (v.length > 254 || v.includes('..')) return false;
  const at = v.lastIndexOf('@');
  if (at < 1 || at > 64) return false;
  return EMAIL.test(v);
}

/**
 * 電話番号をそろえる。全角数字・全角記号・いろいろな横棒・空白を受け付けて、
 * 半角の数字と - + ( ) だけにする。そろえた結果が番号として読めなければ null。
 */
export function normalizePhone(v: string): string | null {
  const s = v
    .normalize('NFKC')
    .replace(/[‐‑‒–—―−ー－ｰ]/g, '-')
    .replace(/[\s　.]/g, '')
    .replace(/^内線/, '');
  if (!s) return '';
  if (!/^\+?[0-9()-]+$/.test(s)) return null;
  const digits = s.replace(/\D/g, '').length;
  if (digits < 6 || digits > 15) return null;
  return s;
}

const REQUEST_ID = /^[A-Za-z0-9-]{16,64}$/;
/** サイト内のパス(クエリ・ハッシュなし) */
const cleanPath = (v: unknown) => {
  if (typeof v !== 'string') return '';
  const p = v.split(/[?#]/)[0];
  return p.length <= 120 && /^\/[A-Za-z0-9\-_/.%]*$/.test(p) ? p : '';
};

/** 旧フォーム(type: 'listing')は広告掲載の相談として受ける。読み込み済みの古い画面から送られても落とさない */
const kindOf = (p: Record<string, unknown>): ContactKind | null => {
  const k = p.kind ?? p.type;
  if (k === 'listing') return 'advertise';
  return k === 'advertise' || k === 'correction' || k === 'feedback' ? k : null;
};

/**
 * 受け取った内容を調べて、保存・通知に使える形にする。
 * 仕様に無い欄は捨てる(ts のような余分な値で全体を落とさない)。
 */
export function validateContact(payload: unknown): ValidateResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, error: 'invalid_payload' };
  const p = payload as Record<string, unknown>;
  const kind = kindOf(p);
  if (!kind) return { ok: false, error: 'invalid_kind' };
  if (typeof p.requestId !== 'string' || !REQUEST_ID.test(p.requestId)) return { ok: false, error: 'invalid_request_id' };

  const errors: Record<string, FieldError> = {};
  const fields: Record<string, string | boolean> = {};
  for (const [key, spec] of Object.entries(CONTACT_FIELDS[kind])) {
    const raw = p[key];
    if (spec.type === 'consent') {
      if (raw !== true) errors[key] = 'consent_required';
      else fields[key] = true;
      continue;
    }
    if (raw !== undefined && raw !== null && typeof raw !== 'string') {
      errors[key] = 'invalid_type';
      continue;
    }
    const v = (raw ?? '').trim();
    const required = 'required' in spec && spec.required;
    if (!v) {
      if (required) errors[key] = 'required';
      continue;
    }
    if (spec.type === 'text') {
      if (v.length > spec.max) errors[key] = 'too_long';
      else fields[key] = v;
    } else if (spec.type === 'email') {
      if (!isValidEmail(v)) errors[key] = 'invalid_email';
      else fields[key] = v;
    } else if (spec.type === 'phone') {
      const n = v.length > 40 ? null : normalizePhone(v);
      if (n === null) errors[key] = 'invalid_phone';
      else if (n) fields[key] = n;
    } else if (spec.type === 'enum') {
      // 旧フォームは plan を送らない。未選択は「未定」として受ける
      if (!spec.values.includes(v)) errors[key] = 'invalid_choice';
      else fields[key] = v;
    }
  }
  // 旧フォーム(listing)には plan の欄が無い
  if (kind === 'advertise' && p.type === 'listing' && errors.plan === 'required') {
    delete errors.plan;
    fields.plan = ADVERTISE_PLANS[0];
  }
  if (Object.keys(errors).length) return { ok: false, error: 'validation', fields: errors };

  return {
    ok: true,
    data: {
      kind,
      requestId: p.requestId,
      sourcePath: cleanPath(p.sourcePath),
      user: kind === 'feedback' && typeof p.user === 'string' && /^[A-Za-z0-9]{1,64}$/.test(p.user) ? p.user : '',
      fields,
    },
  };
}

/** 入力の誤りを画面の文にする */
export function errorText(kind: ContactKind, field: string, error: FieldError): string {
  const { label, max } = fieldRule(kind, field);
  switch (error) {
    case 'required':
      return CONTACT_FIELDS[kind][field]?.type === 'enum' ? `${label}を選んでください。` : `${label}を入力してください。`;
    case 'too_long':
      return `${label}は ${max} 文字以内で入力してください。`;
    case 'invalid_email':
      return 'メールアドレスの形式を確認してください(例 name@example.co.jp)。';
    case 'invalid_phone':
      return '電話番号は数字とハイフンで入力してください(例 03-1234-5678)。空欄でも送信できます。';
    case 'invalid_choice':
      return `${label}を選び直してください。`;
    case 'consent_required':
      return 'プライバシーポリシーへの同意が必要です。';
    default:
      return `${label}を確認してください。`;
  }
}

/** 受付記録の状態 */
export type InboxStatus = 'received' | 'notification_pending' | 'notification_sent' | 'notification_failed' | 'closed';

export const KIND_LABEL: Record<ContactKind, string> = {
  advertise: '広告掲載の相談',
  correction: '掲載情報の訂正・追加',
  feedback: 'ご意見・ご要望',
};
