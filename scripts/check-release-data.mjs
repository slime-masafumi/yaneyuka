// 公開後に、サーバー側に残った記録を確かめる(読むだけ。何も書かない)。
//
//   npm run check:release-data                                利用実績の集計が、何日から・何件保存されているか(計測開始日を決める)
//   npm run check:release-data -- --receipt YY-20261220-ABC123   相談フォームの受付 1 件の保存と通知の状態
//   npm run check:release-data -- --ttl                        受付記録の自動削除(TTL)の設定と、保存されている有効期限の形
//
// 氏名・メール・本文は出さない(内容は scripts/contact-inbox.mjs --show で見る)。
// エミュレーターにつないだままの端末で、その記録を本番の実績と取り違えないように、つなぎ先を必ず表示する。
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const i = process.argv.indexOf('--receipt');
const receipt = i > 0 ? process.argv[i + 1] || '' : '';
if (i > 0 && !/^YY-\d{8}-[A-Z0-9]+$/.test(receipt)) {
  console.error('--receipt には受付番号(YY-年月日-英数字)を指定してください');
  process.exit(1);
}
const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const emu = process.env.FIRESTORE_EMULATOR_HOST;
let credential = null;
if (emu) initializeApp({ projectId: 'testsite-7f2a6' });
else if (raw) initializeApp({ credential: (credential = cert(JSON.parse(raw))) });
else {
  console.error('サービスアカウントがありません(npm run check:release-data で .env.local から読みます)');
  process.exit(1);
}
const db = getFirestore();
const jst = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
console.log(emu ? `⚠ つなぎ先: エミュレーター(${emu})。確認用の記録で、本番の実績ではありません\n` : 'つなぎ先: 本番の Firestore(読むだけ)\n');

if (process.argv.includes('--ttl')) {
  // 1. 自動削除の設定(本番だけ。エミュレーターに TTL は無い)。プロジェクト全体の一覧を出し、contactInbox.expireAt 以外に付いていないことも見る
  let state = '';
  if (credential) {
    const PROJECT = 'testsite-7f2a6';
    const api = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/collectionGroups`;
    const { access_token: token } = await credential.getAccessToken();
    const get = async (url) => {
      const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error(`設定を読めませんでした(HTTP ${r.status})。未設定という意味ではありません`);
      return r.json();
    };
    const all = ((await get(`${api}/-/fields?filter=${encodeURIComponent('ttlConfig:*')}`)).fields || []).map((x) => `${x.name.split('/collectionGroups/')[1].replace('/fields/', '.')}(${x.ttlConfig?.state || '状態なし'})`);
    console.log(`自動削除(TTL)が付いている項目: ${all.length ? all.join(' / ') : 'なし'}`);
    const field = await get(`${api}/contactInbox/fields/expireAt`);
    state = field.ttlConfig?.state || '';
    console.log(`${state === 'ACTIVE' ? 'ok ' : 'NG '} contactInbox.expireAt の自動削除: ${state === 'ACTIVE' ? '有効(ACTIVE)' : state === 'CREATING' ? '作成中(CREATING。10 分以上かかることがある)' : state || '未設定'}`);
    console.log(`    この項目のインデックス: ${field.indexConfig?.usesAncestorConfig ? '既定のまま' : `個別の設定 ${(field.indexConfig?.indexes || []).length} 本`}`);
    const other = all.filter((x) => !x.startsWith('contactInbox.expireAt('));
    if (other.length) console.log(`NG  contactInbox.expireAt 以外にも付いています: ${other.join(' / ')}`);
  }
  // 2. 保存されている有効期限の形(Timestamp か・受付から 365 日後か)と件数
  const docs = (await db.collection('contactInbox').get()).docs;
  const nowMs = Date.now();
  let notTimestamp = 0, wrongSpan = 0, expired = 0, soon = '';
  for (const d of docs) {
    const r = d.data();
    if (!(r.expireAt instanceof Timestamp)) { notTimestamp++; continue; }
    const days = (r.expireAt.toMillis() - Date.parse(r.receivedAt)) / 86400_000;
    if (Math.abs(days - 365) > 0.001) wrongSpan++;
    if (r.expireAt.toMillis() <= nowMs) expired++;
    const day = jst(r.expireAt.toMillis()).slice(0, 10);
    if (!soon || day < soon) soon = day;
  }
  console.log(`\n受付記録: ${docs.length} 件`);
  console.log(`${notTimestamp ? 'NG ' : 'ok '} 有効期限(expireAt)が Timestamp でない記録: ${notTimestamp} 件(Timestamp でないと自動削除の対象にならない)`);
  console.log(`${wrongSpan ? 'NG ' : 'ok '} 有効期限が受付から 365 日後でない記録: ${wrongSpan} 件`);
  console.log(`    すでに期限を過ぎている記録: ${expired} 件(自動削除を有効にすると、24 時間ほどで消える対象)${soon ? ` / いちばん早い期限 ${soon}` : ''}`);
  process.exit(notTimestamp || wrongSpan || (credential && state !== 'ACTIVE') ? 1 : 0);
}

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
