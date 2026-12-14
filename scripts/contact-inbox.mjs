// お問い合わせの受付記録(管理者用)。2026-12
//
//   node --env-file=.env.local scripts/contact-inbox.mjs                 # 直近 30 日の一覧(番号・種類・状態だけ)
//   node --env-file=.env.local scripts/contact-inbox.mjs --failed        # 通知に失敗したものだけ
//   node --env-file=.env.local scripts/contact-inbox.mjs --show YY-20261214-ABC123   # 1 件の内容を表示
//   node --env-file=.env.local scripts/contact-inbox.mjs --close YY-20261214-ABC123  # 対応済みにする
//   エミュレーターで確かめるとき: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 を付ける
//
// /api/contact は、受付の記録(Firestore contactInbox)と運営へのメール通知を分けている。
// メールが落ちても記録は残る(状態 notification_failed)。ここで拾って対応する。
// 一覧には氏名・メール・本文を出さない(画面を人に見られても困らないように)。内容は --show で 1 件ずつ。
// 記録は受付から 1 年で消す(expireAt。Firestore の TTL ポリシーを contactInbox.expireAt に設定する)。
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const raw = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'testsite-7f2a6' });
else if (raw) initializeApp({ credential: cert(JSON.parse(raw)) });
else {
  console.error('サービスアカウントがありません(node --env-file=.env.local で渡す)');
  process.exit(1);
}
const db = getFirestore();
const col = db.collection('contactInbox');
const KIND = { advertise: '広告掲載の相談', correction: '掲載情報の訂正・追加', feedback: 'ご意見・ご要望' };
const STATUS = { received: '受付', notification_pending: '通知中', notification_sent: '通知済み', notification_failed: '通知失敗', closed: '対応済み' };

const byReceipt = async (receiptId) => {
  const s = await col.where('receiptId', '==', receiptId).limit(1).get();
  return s.empty ? null : s.docs[0];
};

const show = arg('show');
const close = arg('close');
if (show) {
  const d = await byReceipt(show);
  if (!d) console.log('見つかりません');
  else {
    const r = d.data();
    console.log(`${r.receiptId} / ${KIND[r.kind] ?? r.kind} / ${STATUS[r.status] ?? r.status} / 受付 ${r.receivedAt} / 送信元 ${r.sourcePath || '-'}`);
    for (const [k, v] of Object.entries(r.fields || {})) console.log(`  ${k}: ${v}`);
  }
} else if (close) {
  const d = await byReceipt(close);
  if (!d) console.log('見つかりません');
  else {
    await d.ref.set({ status: 'closed', updatedAt: new Date().toISOString() }, { merge: true });
    console.log(`${close} を対応済みにしました`);
  }
} else {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const snap = await col.where('receivedAt', '>=', since).orderBy('receivedAt', 'desc').limit(200).get();
  let rows = snap.docs.map((d) => d.data());
  if (process.argv.includes('--failed')) rows = rows.filter((r) => r.status === 'notification_failed' || r.status === 'notification_pending' || r.status === 'received');
  console.log(`受付 ${rows.length} 件(直近 30 日${process.argv.includes('--failed') ? '・通知が済んでいないもの' : ''})`);
  for (const r of rows) console.log(`${r.receiptId}  ${String(r.receivedAt).slice(0, 16).replace('T', ' ')}  ${(KIND[r.kind] ?? r.kind).padEnd(12, '　')}  ${STATUS[r.status] ?? r.status}${r.notifyError ? ` (${r.notifyError})` : ''}`);
  const failed = rows.filter((r) => r.status === 'notification_failed').length;
  if (failed) console.log(`\n通知に失敗した受付が ${failed} 件あります。--show <受付番号> で内容を確認して対応してください。`);
}
