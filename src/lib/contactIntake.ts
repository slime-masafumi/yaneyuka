/**
 * お問い合わせの受付(サーバー側の本体)。/api/contact が呼ぶ。
 *
 * 受付の記録と、運営へのメール通知を分けている。
 *   1. 内容を調べる(src/lib/contactSchema.ts)
 *   2. 受付記録を保存する(Firestore contactInbox。Admin SDK で書くので利用者からは読み書きできない)
 *      受付の ID は「送信の印(requestId)+ 内容」から決める。同じ内容の再送は同じ受付、内容を直した再送は別の受付
 *   3. 運営へメールで知らせる(同じ受付が同時に届いても 1 通。通知する権利を 1 つだけ取る)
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
  /** 内容の指紋(種類 + 入力した欄)。同じ requestId でも内容が違えば別の受付にするために持つ */
  contentHash: string;
  /** 送信の印(requestId)の指紋。内容を直して再送した受付どうしを、あとで結び付けて読める */
  requestKey: string;
  /** 通知を試した回数と最後の失敗の種類(本文は入れない) */
  notifyAttempts: number;
  notifyError: string;
};

export type InboxStore = {
  /** 無ければ作る。既にあればその記録を返す(同じ requestId の再送) */
  createOrGet(id: string, record: InboxRecord): Promise<{ created: boolean; record: InboxRecord }>;
  update(id: string, patch: Partial<InboxRecord>): Promise<void>;
  /**
   * 通知する権利を 1 つだけ取る(取れたら true)。同じ受付が同時に 2 つ届いても、メールは 1 通にする。
   * 取れるのは、まだ通知していない(received)・前回失敗した(notification_failed)・
   * 通知中のまま staleMs 以上止まっている(通知の途中で落ちた)とき。取れたら notification_pending にして回数を 1 増やす。
   * 「読んでから書く」を 1 つの処理として行うこと(Firestore はトランザクション)。
   */
  claimNotify(id: string, nowIso: string, staleMs: number): Promise<boolean>;
};

/** 通知中のまま、これ以上たっていたら通知し直してよい */
export const NOTIFY_STALE_MS = 120_000;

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

export function buildMail(data: ContactData, receiptId: string, receivedAt: string, requestKey = ''): Mail {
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
      // 同じ「送信の印」の受付が複数届いたら、送信者が内容を直して送り直したもの(受付日時の新しい方が直した後の内容)
      ...(requestKey ? [`送信の印: ${requestKey.slice(0, 8)}(同じ印の受付が複数あるときは、内容を直した再送です。受付日時の新しい方をご覧ください)`] : []),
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

/** 内容の指紋のもと。欄の順番に左右されないよう、キーを並べてから文字にする */
export function contentKey(data: ContactData): string {
  const fields = Object.keys(data.fields).sort().map((k) => [k, data.fields[k]]);
  return JSON.stringify([data.kind, fields]);
}

/** 同じサーバーの中で、同じ受付を同時に処理しない(保存先が使えないときも、メールを 2 通にしない) */
const inflight = new Map<string, Promise<IntakeResponse>>();

export function handleContact(raw: unknown, deps: IntakeDeps): Promise<IntakeResponse> {
  const checked = validateContact(raw);
  if (!checked.ok) return Promise.resolve({ status: 400, body: { ok: false, error: checked.error, fields: checked.fields } });
  const data = checked.data;
  const requestKey = deps.hash(data.requestId).slice(0, 32);
  const contentHash = deps.hash(contentKey(data)).slice(0, 32);
  // 受付の ID は「送信の印 + 内容」から決める。
  //   同じ印・同じ内容 … 同じ受付(連打・応答が届かなかったあとの再送。二重に受け付けない)
  //   同じ印・違う内容 … 別の受付(成功の画面が出ないまま内容を直して再送した場合。直した内容を失わない)
  // 2026-12-14 まで: ID を印だけから決めていたので、直して再送しても「受け付けました」と返しながら、保存は最初の内容のままだった
  const idHash = deps.hash(`${data.requestId}|${contentHash}`);
  const id = idHash.slice(0, 32);
  const running = inflight.get(id);
  if (running) return running.then((r) => (r.body.ok ? { ...r, body: { ...r.body, duplicate: true } } : r));
  const job = process1(data, id, idHash, requestKey, contentHash, deps).finally(() => inflight.delete(id));
  inflight.set(id, job);
  return job;
}

async function process1(data: ContactData, id: string, idHash: string, requestKey: string, contentHash: string, deps: IntakeDeps): Promise<IntakeResponse> {
  const log = deps.log ?? (() => {});
  const now = deps.now();
  const nowIso = now.toISOString();
  let record: InboxRecord = {
    receiptId: receiptIdOf(idHash, now),
    kind: data.kind,
    status: 'received',
    receivedAt: nowIso,
    updatedAt: nowIso,
    expireAt: new Date(now.getTime() + RETENTION_DAYS * 86400_000).toISOString(),
    sourcePath: data.sourcePath,
    user: data.user,
    fields: data.fields,
    contentHash,
    requestKey,
    notifyAttempts: 0,
    notifyError: '',
  };

  // 2. 保存。同じ受付が既にあれば、その記録を使う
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

  // 3. 通知。保存できているときは、通知する権利を取れた 1 つだけがメールを送る
  //    (別のサーバーに同時に届いた同じ受付・通知済みの受付の再送では送らない)
  if (stored) {
    let mine = false;
    try {
      mine = await deps.store!.claimNotify(id, deps.now().toISOString(), NOTIFY_STALE_MS);
    } catch {
      log(`[contact] claim failed receipt=${record.receiptId}`);
    }
    if (!mine) {
      // 既に通知済みか、いま別の処理が通知している。受付そのものは保存できている
      return { status: 200, body: { ok: true, receiptId: record.receiptId, notified: record.status === 'notification_sent' || record.status === 'closed', duplicate: true } };
    }
  }
  let mail: MailResult;
  try {
    mail = await deps.sendMail(buildMail(data, record.receiptId, record.receivedAt, requestKey));
  } catch {
    mail = { ok: false, error: 'mail_exception' };
  }
  // 本番で SMTP が未設定(dryRun)なら、届いていないので失敗として扱う
  const notified = mail.ok && !(mail.dryRun && deps.isProduction);
  const notifyError = notified ? '' : mail.dryRun ? 'smtp_not_configured' : mail.error || 'mail_failed';

  // 4. 結果を記録(回数は claimNotify が増やしている)
  if (stored) {
    await deps
      .store!.update(id, { status: notified ? 'notification_sent' : 'notification_failed', updatedAt: deps.now().toISOString(), notifyError })
      .catch(() => log(`[contact] status update failed receipt=${record.receiptId}`));
  }
  log(`[contact] receipt=${record.receiptId} kind=${data.kind} stored=${stored} notified=${notified}${notifyError ? ` error=${notifyError}` : ''}`);

  // 記録にも残らず、メールも届いていない = 受け付けられていない
  if (!stored && !notified) return { status: 502, body: { ok: false, error: 'delivery_failed' } };
  return { status: 200, body: { ok: true, receiptId: record.receiptId, notified, duplicate } };
}
