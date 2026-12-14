/**
 * お問い合わせフォームからの送信(ブラウザ側)。
 *
 * 2026-12 まで: fetch の結果を見ずに「受け付けました」と出して入力を消していた。
 * 400・429・500 でも、メールが落ちて ok:false が返っても成功の表示になっていた。
 * ここでは「HTTP が 2xx」かつ「本文が ok:true で受付番号がある」ときだけ成功にする。
 *
 * fetch は引数で差し替えられる(scripts/test-contact.ts が 400・429・500・タイムアウトを再現する)。
 */

import type { ContactKind, FieldError } from './contactSchema.ts';

export type SubmitResult =
  | { ok: true; receiptId: string; notified: boolean }
  | {
      ok: false;
      /** validation = 入力の誤り / rate_limited = 送りすぎ / timeout・network = 届いたか不明 / server = サーバーで受け付けられなかった */
      reason: 'validation' | 'rate_limited' | 'timeout' | 'network' | 'server';
      fields?: Record<string, FieldError>;
    };

export type SubmitOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

/** フォームを開いたときに 1 つ作る。再送でも同じ値を送り、サーバーが二重の受付を防ぐ */
export function newRequestId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* 下で作る */
  }
  const part = () => Math.random().toString(36).slice(2, 12);
  return `r-${Date.now().toString(36)}-${part()}-${part()}`;
}

export async function submitContact(
  kind: ContactKind,
  requestId: string,
  values: Record<string, unknown>,
  { fetchImpl = fetch, timeoutMs = 20_000 }: SubmitOptions = {},
): Promise<SubmitResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetchImpl('/api/contact/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, kind, requestId }),
        signal: ctrl.signal,
      });
    } catch {
      return { ok: false, reason: ctrl.signal.aborted ? 'timeout' : 'network' };
    }
    let body: Record<string, unknown> | null = null;
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }
    if (res.status === 429) return { ok: false, reason: 'rate_limited' };
    if (res.status === 400 && body?.error === 'validation' && body.fields && typeof body.fields === 'object') {
      return { ok: false, reason: 'validation', fields: body.fields as Record<string, FieldError> };
    }
    if (res.ok && body?.ok === true && typeof body.receiptId === 'string' && body.receiptId) {
      return { ok: true, receiptId: body.receiptId, notified: body.notified === true };
    }
    return { ok: false, reason: 'server' };
  } finally {
    clearTimeout(timer);
  }
}

/** 失敗の理由を画面の文にする。届いたか分からないときは、同じ内容のまま再送できることを伝える */
export function failureText(reason: Exclude<SubmitResult, { ok: true }>['reason']): string {
  switch (reason) {
    case 'validation':
      return '入力内容を確認してください。';
    case 'rate_limited':
      return '短い時間に続けて送信されました。1 分ほど待ってから、もう一度お試しください。';
    case 'timeout':
      return '応答がありませんでした。入力はそのまま残しています。もう一度送信しても、二重には受け付けません。';
    case 'network':
      return '通信できませんでした。接続を確認して、もう一度送信してください。入力はそのまま残しています。';
    default:
      return '受け付けできませんでした。入力はそのまま残しています。時間をおいてもう一度お試しください。';
  }
}

/** フォームが使えないときの窓口 */
export const FALLBACK_EMAIL = 'info@yaneyuka.com';
