// 公開後に、サーバー側に残った記録を確かめる(読むだけ。何も書かない)。
//
//   npm run check:release-data                                利用実績の集計が、何日から・何件保存されているか(計測開始日を決める)
//   npm run check:release-data -- --receipt YY-20261220-ABC123   相談フォームの受付 1 件の保存と通知の状態
//
// 氏名・メール・本文は出さない(内容は scripts/contact-inbox.mjs --show で見る)。
// エミュレーターにつないだままの端末で、その記録を本番の実績と取り違えないように、つなぎ先を必ず表示する。
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const i = process.argv.indexOf('--receipt');
const receipt = i > 0 ? process.argv[i + 1] || '' : '';
if (i > 0 && !/^YY-\d{8}-[A-Z0-9]+$/.test(receipt)) {
  console.error('--receipt には受付番号(YY-年月日-英数字)を指定してください');
  process.exit(1);
}
const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const emu = process.env.FIRESTORE_EMULATOR_HOST;
if (emu) initializeApp({ projectId: 'testsite-7f2a6' });
else if (raw) initializeApp({ credential: cert(JSON.parse(raw)) });
else {
  console.error('サービスアカウントがありません(npm run check:release-data で .env.local から読みます)');
  process.exit(1);
}
const db = getFirestore();
const jst = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
console.log(emu ? `⚠ つなぎ先: エミュレーター(${emu})。確認用の記録で、本番の実績ではありません\n` : 'つなぎ先: 本番の Firestore(読むだけ)\n');

if (receipt) {
  const snap = await db.collection('contactInbox').where('receiptId', '==', receipt).get();
  if (snap.empty) {
    console.log(`NG  ${receipt} は contactInbox にありません(画面に番号が出ていても、保存に失敗しています)`);
    process.exit(1);
  }
  const r = snap.docs[0].data();
  const sent = r.status === 'notification_sent' || r.status === 'closed';
  console.log(`${snap.size === 1 ? 'ok ' : 'NG '} 保存: ${snap.size} 件(1 件が正しい)  保存した時刻 ${jst(snap.docs[0].createTime.toMillis())}`);
  console.log(`${sent ? 'ok ' : 'NG '} 通知の状態: ${r.status}${r.notifyError ? `(${r.notifyError})` : ''}(notification_sent が正しい)`);
  console.log(`${r.notifyAttempts === 1 ? 'ok ' : 'NG '} 通知を試みた回数: ${r.notifyAttempts}(1 が正しい。2 以上なら受信箱に 2 通届いていないかを見る)`);
  console.log(`\nこれは「メールサーバーが受け取った」ところまでの確認です。運営の受信箱(迷惑メールも)に、件名「${receipt}」のメールが 1 通だけ届いていることを、人が別に確かめてください。`);
  process.exit(snap.size === 1 && sent && r.notifyAttempts === 1 ? 0 : 1);
}

const days = (await db.collection('site_events_daily').orderBy('day').get()).docs;
if (!days.length) {
  console.log('保存された日はまだありません(未計測)。MEASUREMENT_START は空のままにします。');
  process.exit(0);
}
console.log('日(日本時間)   最初に保存した時刻      合計   閲覧   広告案内   相談の送信成功');
for (const d of days) {
  const ev = d.data().ev || {};
  const n = (v) => String(v || 0).padStart(6);
  console.log(`${d.id}   ${jst(d.createTime.toMillis())}  ${n(Object.values(ev).reduce((a, b) => a + b, 0))} ${n(ev.screen_view)} ${n(ev.advertise_view).padStart(8)} ${n(ev.advertise_form_success).padStart(12)}`);
}
const first = days[0].id;
const next = new Date(Date.parse(`${first}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);
console.log(`\n最初に保存された日: ${first}(この日は途中からで、公開直後の動作確認も入る)`);
console.log(`丸 1 日数えた最初の日: ${next}${days.some((d) => d.id === next) ? '(記録あり)' : '(まだ記録なし。この日の記録ができてから設定する)'}`);
