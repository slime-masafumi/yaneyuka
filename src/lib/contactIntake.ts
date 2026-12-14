/**
 * お問い合わせの受付(サーバー側の本体)。/api/contact が呼ぶ。
 *
 * 受付の記録と、運営へのメール通知を分けている。
 *   1. 内容を調べる(src/lib/contactSchema.ts)
 *   2. 受付記録を保存する(Firestore contactInbox。Admin SDK で書くので利用者からは読み書きできない)
 *   3. 運営へメールで知らせる
 *   4. 通知の結果を受付記録に書く
 * 記録が残っていれば、メールが落ちても問い合わせは失われない(状態 notification_failed で残り、
 * scripts/contact-inbox.mjs で一覧と再通知ができる)。記録もメールも両方だめなら失敗を返す。
 *
 * 保存先・メール・時刻・本番かどうかは引数で受け取る。テスト(scripts/test-contact.ts)が
 * 実物の Firestore や SMTP なしで全部の経路を通すため。
 *
 * ログには受付番号と状態だけを出す。氏名・メール・本文は出さない。
 */

import { KIND_LABEL, CONTACT_FIELDS, validateContact, type ContactData, type FieldError, type InboxStatus } from './contactSchema.ts';

export type InboxRecord = {
  receiptId: string;
  kind: ContactData['kind'];
  status: InboxStatus;
  /** 受付の時刻(サーバーの時計。ISO 8601) */
  receivedAt: string;
  updatedAt: string;
  /** この日時を過ぎた記録は消す(Firestore の TTL。受付から 1 年) */
  expireAt: string;
  sourcePath: string;
  user: string;
  fields: Record<string, string | boolean>;
  /** 通知を試した回数と最後の失敗の種類(本文は入れない) */
  notifyAttempts: number;
  notifyError: string;
};

export type InboxStore = {
  /** 無ければ作る。既にあればその記録を返す(同じ requestId の再送) */
  createOrGet(id: string, record: InboxRecord): Promise<{ created: boolean; record: InboxRecord }>;
  update(id: string, patch: Partial<InboxRecord>): Promise<void>;
};

export type Mail = { subject: string; text: string; replyTo?: string };
export type MailResult = { ok: boolean; dryRun?: boolean; error?: string };

export type IntakeDeps = {
  /** null = 保存先が使えない(サービスアカウント未設定など) */
  store: InboxStore | null;
  sendMail: (mail: Mail) => Promise<MailResult>;
  now: () => Date;
  isProduction: boolean;
  /** requestId から保存用の ID と受付番号を作る(sha256 の 16 進) */
  hash: (s: string) => string;
  log?: (message: string) => void;
};

export type IntakeResponse = {
  status: number;
  body:
    | { ok: true; receiptId: string; notified: boolean; duplicate: boolean }
    | { ok: false; error: string; fields?: Record<string, FieldError> };
};

/** 保存期間。受付から 1 年で自動削除の対象にする */
export const RETENTION_DAYS = 365;

const pad = (n: number) => String(n).padStart(2, '0');

/** 受付番号。日本時間の日付 + requestId から決まる 6 文字(同じ requestId なら同じ番号) */
export function receiptIdOf(hashHex: string, at: Date): string {
  const j = new Date(at.getTime() + 9 * 3600_000);
  const day = `${j.getUTCFullYear()}${pad(j.getUTCMonth() + 1)}${pad(j.getUTCDate())}`;
  return `YY-${day}-${hashHex.slice(0, 6).toUpperCase()}`;
}

export function buildMail(data: ContactData, receiptId: string, receivedAt: string): Mail {
  const spec = CONTACT_FIELDS[data.kind];
  const lines = Object.entries(spec)
    .filter(([key]) => key !== 'message' && key !== 'privacy')
    .map(([key, s]) => `${s.label}: ${data.fields[key] ?? ''}`);
  const email = typeof data.fields.email === 'string' ? data.fields.email : '';
  return {
    subject: `[yaneyuka] ${KIND_LABEL[data.kind]} ${receiptId}`,
    replyTo: email || undefined,
    text: [
      `${KIND_LABEL[data.kind]}を受け付けました`,
      '',
      `受付番号: ${receiptId}`,
      `受付日時: ${receivedAt}`,
      `送信元のページ: ${data.sourcePath || '(不明)'}`,
      ...(data.user ? [`ユーザーID: ${data.user}`] : []),
      ...(spec.privacy ? [`プライバシーポリシー: ${data.fields.privacy === true ? '同意あり' : '未同意'}`] : []),
      '',
      ...lines,
      '---',
      '内容:',
      String(data.fields.message ?? ''),
    ].join('\n'),
  };
}

export async function handleContact(raw: unknown, deps: IntakeDeps): Promise<IntakeResponse> {
  const log = deps.log ?? (() => {});
  const checked = validateContact(raw);
  if (!checked.ok) return { status: 400, body: { ok: false, error: checked.error, fields: checked.fields } };
  const data = checked.data;

  const now = deps.now();
  const hashHex = deps.hash(data.requestId);
  const id = hashHex.slice(0, 32);
  const nowIso = now.toISOString();
  let record: InboxRecord = {
    receiptId: receiptIdOf(hashHex, now),
    kind: data.kind,
    status: 'received',
    receivedAt: nowIso,
    updatedAt: nowIso,
    expireAt: new Date(now.getTime() + RETENTION_DAYS * 86400_000).toISOString(),
    sourcePath: data.sourcePath,
    user: data.user,
    fields: data.fields,
    notifyAttempts: 0,
    notifyError: '',
  };

  // 2. 保存。同じ requestId が既にあれば、その受付をそのまま返す(連打・再送で二重に受け付けない)
  let stored = false;
  let duplicate = false;
  if (deps.store) {
    try {
      const r = await deps.store.createOrGet(id, record);
      stored = true;
      duplicate = !r.created;
      record = r.record;
    } catch {
      log(`[contact] store failed receipt=${record.receiptId}`);
    }
  }
  if (duplicate && (record.status === 'notification_sent' || record.status === 'closed')) {
    return { status: 200, body: { ok: true, receiptId: record.receiptId, notified: true, duplicate: true } };
  }

  // 3. 通知。本番で SMTP が未設定(dryRun)なら、届いていないので失敗として扱う
  if (stored) await deps.store!.update(id, { status: 'notification_pending', updatedAt: deps.now().toISOString() }).catch(() => {});
  let mail: MailResult;
  try {
    mail = await deps.sendMail(buildMail(data, record.receiptId, record.receivedAt));
  } catch {
    mail = { ok: false, error: 'mail_exception' };
  }
  const notified = mail.ok && !(mail.dryRun && deps.isProduction);
  const notifyError = notified ? '' : mail.dryRun ? 'smtp_not_configured' : mail.error || 'mail_failed';

  // 4. 結果を記録
  if (stored) {
    await deps
      .store!.update(id, {
        status: notified ? 'notification_sent' : 'notification_failed',
        updatedAt: deps.now().toISOString(),
        notifyAttempts: (record.notifyAttempts || 0) + 1,
        notifyError,
      })
      .catch(() => log(`[contact] status update failed receipt=${record.receiptId}`));
  }
  log(`[contact] receipt=${record.receiptId} kind=${data.kind} stored=${stored} notified=${notified}${notifyError ? ` error=${notifyError}` : ''}`);

  // 記録にも残らず、メールも届いていない = 受け付けられていない
  if (!stored && !notified) return { status: 502, body: { ok: false, error: 'delivery_failed' } };
  return { status: 200, body: { ok: true, receiptId: record.receiptId, notified, duplicate } };
}
