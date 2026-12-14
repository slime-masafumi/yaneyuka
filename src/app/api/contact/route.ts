import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import nodemailer from 'nodemailer'
import { getAdminDb } from '@/lib/firebaseAdmin'
import { handleContact, type InboxRecord, type InboxStore, type Mail, type MailResult } from '@/lib/contactIntake'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * お問い合わせの受付(広告掲載の相談 / 掲載情報の訂正・追加 / ご意見・ご要望)。
 *
 * 入力の仕様は src/lib/contactSchema.ts(フォームと共通)、受付の流れは src/lib/contactIntake.ts。
 * ここは「実物の保存先とメール」をつなぐだけ。
 *
 * 受付記録は Firestore の contactInbox/{id}。Admin SDK で書くので、firestore.rules では
 * 管理者の読み取りと状態の更新だけを許し、ほかは誰も読み書きできない。
 * 個人情報(氏名・メール・本文)はログに出さない。
 */

// シンプルなインメモリレート制限（IPベース、1分あたり5リクエスト）
const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
const RATE_LIMIT_WINDOW = 60_000
const RATE_LIMIT_MAX = 5

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  if (rateLimitMap.size > 5000) {
    for (const [k, v] of rateLimitMap) if (now > v.resetAt) rateLimitMap.delete(k)
  }
  const entry = rateLimitMap.get(ip)
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW })
    return false
  }
  entry.count++
  return entry.count > RATE_LIMIT_MAX
}

const COLLECTION = 'contactInbox'

function inboxStore(): InboxStore | null {
  const db = getAdminDb()
  if (!db) return null
  return {
    async createOrGet(id, record) {
      const ref = db.collection(COLLECTION).doc(id)
      try {
        // create は既にあると失敗する。先に読んでから書くと、同時に届いた 2 通がどちらも「無い」と見て二重に受け付ける
        await ref.create({ ...record, expireAt: new Date(record.expireAt) })
        return { created: true, record }
      } catch (e) {
        const snap = await ref.get()
        if (!snap.exists) throw e
        const d = snap.data() as Record<string, unknown>
        const expire = d.expireAt as { toDate?: () => Date } | undefined
        return {
          created: false,
          record: { ...(d as unknown as InboxRecord), expireAt: expire?.toDate ? expire.toDate().toISOString() : record.expireAt },
        }
      }
    },
    async claimNotify(id, nowIso, staleMs) {
      const ref = db.collection(COLLECTION).doc(id)
      // 読んでから書くまでを 1 つの処理にする。同時に 2 つ届いても、通知中にできるのは片方だけ
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref)
        if (!snap.exists) return false
        const d = snap.data() as { status?: string; updatedAt?: string; notifyAttempts?: number }
        const stale = d.status === 'notification_pending' && Date.parse(nowIso) - Date.parse(d.updatedAt || '') > staleMs
        if (d.status !== 'received' && d.status !== 'notification_failed' && !stale) return false
        tx.update(ref, { status: 'notification_pending', updatedAt: nowIso, notifyAttempts: (d.notifyAttempts || 0) + 1 })
        return true
      })
    },
    async update(id, patch) {
      await db.collection(COLLECTION).doc(id).set(patch, { merge: true })
    },
  }
}

async function sendMail(mail: Mail): Promise<MailResult> {
  const host = process.env.SMTP_HOST
  const port = Number(process.env.SMTP_PORT || '587')
  const secure = String(process.env.SMTP_SECURE || 'false') === 'true'
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  // 配信先の実メールボックス。公開する連絡先（info@yaneyuka.com）とは別物なので、
  // 表記を揃えようとしてここを書き換えないこと。通常は CONTACT_TO が設定される。
  const to = process.env.CONTACT_TO || 'yaneyuka.service@gmail.com'
  const from = process.env.CONTACT_FROM || user || 'noreply@yaneyuka.local'

  // SMTP が未設定。開発では送らずに件名だけ出す(本文は個人情報なので出さない)。
  // 本番でここに来たら contactIntake が「通知できていない」として扱う
  // CONTACT_DRY_RUN=1(npm run dev:emu)のときは、SMTP の設定があっても送らない。手元の確認で運営の受信箱へ実際に届かないようにする
  if (!host || !user || !pass || process.env.CONTACT_DRY_RUN === '1') {
    console.warn('[contact] smtp not configured (dry-run) subject=%s', mail.subject)
    return { ok: true, dryRun: true }
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    })
    await transporter.sendMail({ from, to, subject: mail.subject, text: mail.text, replyTo: mail.replyTo })
    return { ok: true }
  } catch (error) {
    // エラーの種類だけ。nodemailer のエラーには宛先や応答文が入ることがある
    const code = (error as { code?: string })?.code || 'smtp_send_failed'
    console.error('[contact] send failed code=%s', code)
    return { ok: false, error: String(code).slice(0, 40) }
  }
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (isRateLimited(ip)) {
    return NextResponse.json({ ok: false, error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '60' } })
  }

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_payload' }, { status: 400 })
  }
  // 人には見えない欄(website)に何か入っていたら自動投稿。受け付けたふりをして捨てる
  if (raw && typeof raw === 'object' && typeof (raw as Record<string, unknown>).website === 'string' && (raw as Record<string, unknown>).website) {
    return NextResponse.json({ ok: false, error: 'rejected' }, { status: 400 })
  }

  try {
    const res = await handleContact(raw, {
      store: inboxStore(),
      sendMail,
      now: () => new Date(),
      isProduction: process.env.NODE_ENV === 'production',
      hash: (s) => createHash('sha256').update(s).digest('hex'),
      log: (m) => console.warn(m),
    })
    return NextResponse.json(res.body, { status: res.status, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    console.error('[contact] unexpected error')
    return NextResponse.json({ ok: false, error: 'server_error' }, { status: 500 })
  }
}
