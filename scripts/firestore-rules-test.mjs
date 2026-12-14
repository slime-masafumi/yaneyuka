// firestore.rules の検証用スクリプト（使い捨て。検証後に削除する）
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, collection, query, where, writeBatch, arrayUnion, arrayRemove, Timestamp } from 'firebase/firestore';

const app = initializeApp({ apiKey: 'fake-api-key', projectId: 'testsite-7f2a6' });
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8080);

const results = [];
async function check(label, expected, fn) {
  let actual = 'allow';
  try { await fn(); } catch (e) {
    actual = String(e?.code || e?.message || e).includes('permission-denied') ? 'deny' : `error(${e?.code || e?.message})`;
  }
  const pass = actual === expected;
  results.push({ label, expected, actual, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}  (期待:${expected} 実際:${actual})`);
}

async function as(email) {
  await signOut(auth).catch(() => {});
  try { await createUserWithEmailAndPassword(auth, email, 'passw0rd!'); }
  catch { await signInWithEmailAndPassword(auth, email, 'passw0rd!'); }
  return auth.currentUser.uid;
}

const POST = 'test-post-1';

// --- 攻撃者A（投稿者）と攻撃者B（第三者）を用意 ---
const uidA = await as('alice@example.com');

await check('A: 自分のuidで投稿を作成', 'allow', () =>
  setDoc(doc(db, 'forumPosts', POST), { title: 't', author: 'alice', category: 'c', content: 'original', date: '2026-08-02', createdAt: Date.now(), uid: uidA }));

await check('A: 他人(uid=stranger)になりすまして作成', 'deny', () =>
  setDoc(doc(db, 'forumPosts', 'spoofed'), { title: 't', author: 'x', category: 'c', content: 'x', date: '2026-08-02', createdAt: Date.now(), uid: 'stranger' }));

await check('A: 自分の投稿を更新', 'allow', () =>
  updateDoc(doc(db, 'forumPosts', POST), { content: 'edited by owner' }));

await check('A: 自分の投稿に返信', 'allow', () =>
  setDoc(doc(db, 'forumPosts', POST, 'replies', 'r1'), { author: 'alice', content: 'reply', createdAt: Date.now(), uid: uidA }));

const uidB = await as('mallory@example.com');

await check('B: 他人(A)の投稿を書き換え  ★今回の修正対象', 'deny', () =>
  updateDoc(doc(db, 'forumPosts', POST), { content: 'HIJACKED' }));

await check('B: 他人(A)の投稿の uid を自分に付け替え', 'deny', () =>
  updateDoc(doc(db, 'forumPosts', POST), { uid: uidB }));

await check('B: 他人(A)の投稿を削除', 'deny', () =>
  deleteDoc(doc(db, 'forumPosts', POST)));

await check('B: 他人(A)の返信を書き換え  ★今回の修正対象', 'deny', () =>
  updateDoc(doc(db, 'forumPosts', POST, 'replies', 'r1'), { content: 'HIJACKED' }));

await check('B: 自分のuidで投稿を作成', 'allow', () =>
  setDoc(doc(db, 'forumPosts', 'test-post-2'), { title: 't', author: 'mallory', category: 'c', content: 'ok', date: '2026-08-02', createdAt: Date.now(), uid: uidB }));

// 未ログインでも閲覧できること（掲示板の要件）
await signOut(auth);
await check('未ログイン: 投稿の閲覧', 'allow', () => getDoc(doc(db, 'forumPosts', POST)));
await check('未ログイン: 投稿の書き換え', 'deny', () =>
  updateDoc(doc(db, 'forumPosts', POST), { content: 'anon hijack' }));

// A の投稿が改竄されていないことを最終確認
const finalSnap = await getDoc(doc(db, 'forumPosts', POST));
const content = finalSnap.data()?.content;
console.log(`\n最終確認: A の投稿本文 = "${content}"`);
const intact = content === 'edited by owner';
console.log(intact ? '  → 改竄されていない' : '  → ★改竄された★');

// ===== 掲示板の通報 (forumReports/*) =====
console.log('\n--- 掲示板の通報 ---');
await as('mallory@example.com');
const myUid = auth.currentUser.uid;

await check('通報を作成（正規の利用）', 'allow', () =>
  setDoc(doc(db, 'forumReports', 'rep1'), {
    reporterUid: myUid, postId: POST, replyId: '', reason: '宣伝目的の投稿', createdAt: new Date(), status: 'open',
  }));
await check('他人になりすまして通報', 'deny', () =>
  setDoc(doc(db, 'forumReports', 'rep2'), {
    reporterUid: 'someone-else', postId: POST, replyId: '', reason: 'x', createdAt: new Date(), status: 'open',
  }));
await check('status を勝手に対応済みにする', 'deny', () =>
  setDoc(doc(db, 'forumReports', 'rep3'), {
    reporterUid: myUid, postId: POST, replyId: '', reason: 'x', createdAt: new Date(), status: 'closed',
  }));
await check('自分が出した通報を読む  ★管理者以外は読めない', 'deny', () =>
  getDoc(doc(db, 'forumReports', 'rep1')));
await check('通報を消して揉み消す', 'deny', () =>
  deleteDoc(doc(db, 'forumReports', 'rep1')));

await signOut(auth);
await check('未ログイン: 通報の作成', 'deny', () =>
  setDoc(doc(db, 'forumReports', 'rep4'), {
    reporterUid: 'anon', postId: POST, replyId: '', reason: 'x', createdAt: new Date(), status: 'open',
  }));

// ===== 使用量メトリクス (usage/*) =====
console.log('\n--- 使用量メトリクス ---');
const uidC = await as('carol@example.com');
const MB50 = 52428800;

await check('C: 自分の使用量を作成', 'allow', () =>
  setDoc(doc(db, 'usage', `${uidC}_202608`), { uploadedBytes: 1000 }));
await check('C: 自分の使用量を加算', 'allow', () =>
  setDoc(doc(db, 'usage', `${uidC}_202608`), { uploadedBytes: 2000 }));
await check('C: 一度に50MB超を加算', 'deny', () =>
  setDoc(doc(db, 'usage', `${uidC}_202608`), { uploadedBytes: 2000 + MB50 + 1 }));
await check('C: 使用量を減らして枠を回復', 'deny', () =>
  setDoc(doc(db, 'usage', `${uidC}_202608`), { uploadedBytes: 0 }));
await check('C: 他人の使用量を書き換え', 'deny', () =>
  setDoc(doc(db, 'usage', `${uidA}_202608`), { uploadedBytes: 999 }));
await check('C: サイト全体の使用量を加算（正規の利用）', 'allow', () =>
  setDoc(doc(db, 'usage', 'site_202608'), { uploadedBytes: 3000 }));
await check('C: サイト全体の使用量を巨大な値に改竄  ★今回の修正対象', 'deny', () =>
  setDoc(doc(db, 'usage', 'site_202608'), { uploadedBytes: 999999999999 }));
await check('C: 想定外フィールドを混入', 'deny', () =>
  setDoc(doc(db, 'usage', `${uidC}_202608`), { uploadedBytes: 2500, isAdmin: true }));

// ===== 共有リンク (shareLinks) =====
console.log('\n--- ファイル転送の共有リンク ---');
const uidS = await as('sam@example.com');
await check('S: 自分の共有リンクを作成', 'allow', () =>
  setDoc(doc(db, 'shareLinks', 'ABCD2345'), {
    owner: uidS, fileId: 'f1', path: `userUploads/${uidS}/f1`,
    downloadUrl: 'https://example.com/f1?token=secret', fileName: 'a.pdf', size: 1234,
    createdAt: new Date(), expiresAt: null, retentionDays: 7,
  }));

await signOut(auth); // 共有リンクの受け取り手（未ログイン）
await check('未ログイン: コードを知って単体取得（正規の利用）', 'allow', () =>
  getDoc(doc(db, 'shareLinks', 'ABCD2345')));
// コレクションを丸ごと引ければ、全ユーザーのファイルのダウンロードURLが取れてしまう
await check('未ログイン: 共有リンクを一覧取得  ★今回の修正対象', 'deny', () =>
  getDocs(collection(db, 'shareLinks')));

// ===== 公開スケジュールの回答 (schedules/*/participants, responses) =====
console.log('\n--- 公開スケジュールの回答 ---');
await as('alice@example.com');
const SCHED = 'public-schedule-1';
await check('A: 公開スケジュールを作成', 'allow', () =>
  setDoc(doc(db, 'schedules', SCHED), { ownerUid: uidA, isPublic: true, title: '打合せ' }));

await signOut(auth); // ここから未ログイン（公開スケジュールの想定利用者）
await check('未ログイン: 参加者として登録（正規の利用）', 'allow', () =>
  setDoc(doc(db, 'schedules', SCHED, 'participants', 'p1'), { name: '山田', comment: 'よろしく', createdAt: new Date(), updatedAt: new Date() }));
await check('未ログイン: 回答を送信（正規の利用）', 'allow', () =>
  setDoc(doc(db, 'schedules', SCHED, 'responses', 'r1'), { participantId: 'p1', optionId: 'o1', value: 'ok' }));
await check('未ログイン: 巨大な名前を登録  ★今回の修正対象', 'deny', () =>
  setDoc(doc(db, 'schedules', SCHED, 'participants', 'p2'), { name: 'x'.repeat(100000), createdAt: new Date(), updatedAt: new Date() }));
await check('未ログイン: 想定外フィールドで容量を埋める  ★今回の修正対象', 'deny', () =>
  setDoc(doc(db, 'schedules', SCHED, 'participants', 'p3'), { name: '山田', payload: 'x'.repeat(100000), createdAt: new Date(), updatedAt: new Date() }));
await check('未ログイン: 回答に巨大な値を入れる  ★今回の修正対象', 'deny', () =>
  setDoc(doc(db, 'schedules', SCHED, 'responses', 'r2'), { participantId: 'p1', optionId: 'o1', value: 'x'.repeat(100000) }));
await check('未ログイン: 参加者を削除', 'deny', () =>
  deleteDoc(doc(db, 'schedules', SCHED, 'participants', 'p1')));

// 共有URL（=ドキュメントID）を知っていれば開ける必要がある
await check('未ログイン: 共有URLから単体取得（正規の利用）', 'allow', () =>
  getDoc(doc(db, 'schedules', SCHED)));

// URLを知らない第三者が公開スケジュールを総なめできてはいけない
await check('未ログイン: 公開スケジュールを列挙  ★今回の修正対象', 'deny', () =>
  getDocs(query(collection(db, 'schedules'), where('isPublic', '==', true))));

const uidD = await as('trudy@example.com');
await check('D: 他人の公開スケジュールを列挙  ★今回の修正対象', 'deny', () =>
  getDocs(query(collection(db, 'schedules'), where('isPublic', '==', true))));
await check('D: 自分のスケジュール一覧を取得（正規の利用）', 'allow', () =>
  getDocs(query(collection(db, 'schedules'), where('ownerUid', '==', uidD))));

// ScheduleTool は新しい共有URLを発行する前に「その slug が未使用か」を getDoc で確認する。
// 存在しないドキュメントの get が deny だと、スケジュールが1件も作成できない。
await check('D: 未使用slugの空き確認（新規作成の前提）  ★今回の修正対象', 'allow', () =>
  getDoc(doc(db, 'schedules', 'NoSuchSlug1')));
await signOut(auth);
await check('未ログイン: 未使用slugを総当たりで探索', 'deny', () =>
  getDoc(doc(db, 'schedules', 'NoSuchSlug2')));

// ===== 回答期限を過ぎたスケジュール =====
console.log('\n--- 回答期限（締切）後の書き込み ---');
await as('alice@example.com');
const CLOSED = 'closed-schedule-1';
const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
await check('A: 締切が過ぎた公開スケジュールを作成', 'allow', () =>
  setDoc(doc(db, 'schedules', CLOSED), { ownerUid: uidA, isPublic: true, title: '締切済', deadline: yesterday }));
// 主催者は締切後も参加者を追加・修正できる必要がある
await check('A(主催者): 締切後に参加者を追加（正規の利用）', 'allow', () =>
  setDoc(doc(db, 'schedules', CLOSED, 'participants', 'p1'), { name: '山田', createdAt: new Date(), updatedAt: new Date() }));

await signOut(auth);
await check('未ログイン: 締切後に参加者として登録  ★今回の修正対象', 'deny', () =>
  setDoc(doc(db, 'schedules', CLOSED, 'participants', 'p9'), { name: '遅刻', createdAt: new Date(), updatedAt: new Date() }));
await check('未ログイン: 締切後に回答を送信  ★今回の修正対象', 'deny', () =>
  setDoc(doc(db, 'schedules', CLOSED, 'responses', 'r9'), { participantId: 'p1', optionId: 'o1', value: 'ok' }));
// 締切が無いスケジュールはこれまで通り回答できる
await check('未ログイン: 締切なしのスケジュールには回答できる（回帰確認）', 'allow', () =>
  setDoc(doc(db, 'schedules', SCHED, 'responses', 'r3'), { participantId: 'p1', optionId: 'o2', value: 'ng' }));

// ===== 表計算シートの閲覧専用公開 =====
console.log('\n--- 表計算シートの共有 ---');
const uidSheet = await as('sheetowner@example.com');
await check('所有者: シートを公開', 'allow', () =>
  setDoc(doc(db, 'sheetShares', 'SHEETCODE1'), {
    owner: uidSheet, sheetId: 'default', name: '見積書', rows: 20, cols: 10,
    cells: { R0C0: '合計' }, formats: {}, merges: [], condRules: [], colWidths: [96],
    createdAt: new Date(), updatedAt: new Date(),
  }));
await check('所有者: 想定外フィールドを混入', 'deny', () =>
  setDoc(doc(db, 'sheetShares', 'SHEETCODE2'), {
    owner: uidSheet, sheetId: 'default', name: 'x', rows: 1, cols: 1,
    cells: {}, formats: {}, merges: [], condRules: [], colWidths: [],
    createdAt: new Date(), updatedAt: new Date(), payload: 'x'.repeat(1000),
  }));

const uidOther = await as('sheetstranger@example.com');
await check('第三者: 他人名義で公開', 'deny', () =>
  setDoc(doc(db, 'sheetShares', 'SHEETCODE3'), {
    owner: uidSheet, sheetId: 'x', name: 'なりすまし', rows: 1, cols: 1,
    cells: {}, formats: {}, merges: [], condRules: [], colWidths: [],
    createdAt: new Date(), updatedAt: new Date(),
  }));
await check('第三者: 公開済みシートを書き換え', 'deny', () =>
  setDoc(doc(db, 'sheetShares', 'SHEETCODE1'), {
    owner: uidOther, sheetId: 'x', name: '改竄', rows: 1, cols: 1,
    cells: {}, formats: {}, merges: [], condRules: [], colWidths: [],
    createdAt: new Date(), updatedAt: new Date(),
  }));
await check('第三者: 公開済みシートを削除', 'deny', () =>
  deleteDoc(doc(db, 'sheetShares', 'SHEETCODE1')));

await signOut(auth);
await check('未ログイン: コードを知って閲覧（正規の利用）', 'allow', () =>
  getDoc(doc(db, 'sheetShares', 'SHEETCODE1')));
await check('未ログイン: 公開シートを一覧取得', 'deny', () =>
  getDocs(collection(db, 'sheetShares')));

// ===== ダウンロード計測ガード（サーバー専用コレクション） =====
console.log('\n--- ダウンロード計測ガード ---');
await check('未ログイン: 計測マーカーを読む', 'deny', () =>
  getDoc(doc(db, 'shareDownloadMarks', 'ABCD2345_x_2026083100')));
await check('未ログイン: 計測マーカーを書き換えて計測を無効化', 'deny', () =>
  setDoc(doc(db, 'shareDownloadMarks', 'ABCD2345_x_2026083100'), { createdAt: new Date() }));
await check('未ログイン: 日次カウンタを書き換え', 'deny', () =>
  setDoc(doc(db, 'shareDownloadDaily', 'ABCD2345_20260831'), { count: 0 }));

// ===== yychat: 2人の部屋とグループ =====
console.log('\n--- yychat ---');
const uidC1 = await as('chat-c1@example.com');
const uidC3 = await as('chat-c3@example.com');
const uidC4 = await as('chat-c4@example.com');
const uidC2 = await as('chat-c2@example.com');
await check('2人の部屋を作る', 'allow', () =>
  setDoc(doc(db, 'chatRooms', 'pair1'), { participants: [uidC2, uidC1], participantUsernames: {}, createdAt: new Date(), lastActivityAt: new Date() }));
await check('3人の部屋を「グループ」と名乗らずに作る', 'deny', () =>
  setDoc(doc(db, 'chatRooms', 'g0'), { participants: [uidC2, uidC1, uidC3], participantUsernames: {}, createdAt: new Date() }));
await check('他人を作成者にしてグループを作る', 'deny', () =>
  setDoc(doc(db, 'chatRooms', 'g0'), { participants: [uidC2, uidC1, uidC3], isGroup: true, ownerUid: uidC1, participantUsernames: {}, createdAt: new Date() }));
await check('3人のグループを作る', 'allow', () =>
  setDoc(doc(db, 'chatRooms', 'g1'), { participants: [uidC2, uidC1, uidC3], isGroup: true, ownerUid: uidC2, name: 'A邸 定例', participantUsernames: {}, createdAt: new Date(), lastActivityAt: new Date() }));
await check('21人のグループは作れない', 'deny', () =>
  setDoc(doc(db, 'chatRooms', 'g2'), { participants: [uidC2, ...Array.from({ length: 20 }, (_, i) => 'u' + i)], isGroup: true, ownerUid: uidC2, participantUsernames: {}, createdAt: new Date() }));
await check('作った人がメンバーを足す', 'allow', () =>
  updateDoc(doc(db, 'chatRooms', 'g1'), { participants: [uidC2, uidC1, uidC3, uidC4] }));
await check('2人の部屋に3人目を足す', 'deny', () =>
  updateDoc(doc(db, 'chatRooms', 'pair1'), { participants: [uidC2, uidC1, uidC3] }));
await as('chat-c1@example.com');
await check('メンバー: グループのメッセージを書く', 'allow', () =>
  setDoc(doc(db, 'chatRooms', 'g1', 'messages', 'm1'), { senderId: uidC1, senderUsername: 'c1', content: 'こんにちは', createdAt: new Date(), readBy: [uidC1] }));
await check('メンバー: 最終メッセージ・未読を更新', 'allow', () =>
  updateDoc(doc(db, 'chatRooms', 'g1'), { lastActivityAt: new Date(), [`unreadCount.${uidC3}`]: 1 }));
await check('作った人以外がメンバーを外す', 'deny', () =>
  updateDoc(doc(db, 'chatRooms', 'g1'), { participants: [uidC2, uidC1] }));
await check('作った人以外が作成者を自分に付け替え', 'deny', () =>
  updateDoc(doc(db, 'chatRooms', 'g1'), { ownerUid: uidC1 }));
await as('chat-c4@example.com');
await check('後から足された人: メッセージを読む', 'allow', () =>
  getDoc(doc(db, 'chatRooms', 'g1', 'messages', 'm1')));
await as('mallory@example.com');
await check('部外者: グループを読む', 'deny', () => getDoc(doc(db, 'chatRooms', 'g1')));
await check('部外者: グループに書き込む', 'deny', () =>
  setDoc(doc(db, 'chatRooms', 'g1', 'messages', 'm2'), { senderId: uidB, content: 'x', createdAt: new Date() }));

// ===== チームのメーカー資料箱 =====
console.log('\n--- チームのメーカー資料箱 ---');
const uidM = await as('box-member@example.com');
const uidO = await as('box-owner@example.com');
await check('オーナー: ボードを作る（メンバー1人）', 'allow', () =>
  setDoc(doc(db, 'boards', 'teamA'), { name: 'A事務所', ownerUid: uidO, memberUids: [uidM], createdAt: new Date() }));
const boxItem = (by) => ({ name: '旭化成建材', categories: ['外壁'], links: { products: 'https://example.com', catalog: '', office: '', contact: '', sample: '', cad: '' }, extra: [], note: 'うちの標準: 37mm', addedBy: by, addedByName: 'x', createdAt: Date.now(), updatedAt: Date.now() });
await check('オーナー: 資料箱にカードを足す', 'allow', () => setDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk'), boxItem(uidO)));
await as('box-member@example.com');
await check('メンバー: 読む', 'allow', () => getDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk')));
await check('メンバー: メモを書き換える', 'allow', () => updateDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk'), { note: '37mm → 50mm に変更', updatedAt: Date.now() }));
await check('メンバー: 足した人を自分に付け替え', 'deny', () => updateDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk'), { addedBy: uidM }));
await check('メンバー: 他人になりすまして足す', 'deny', () => setDoc(doc(db, 'boards', 'teamA', 'makerBox', 'kubota'), boxItem(uidO)));
await check('メンバー: 余計な項目を入れる', 'deny', () => setDoc(doc(db, 'boards', 'teamA', 'makerBox', 'kubota'), { ...boxItem(uidM), secret: 1 }));
await check('メンバー: 自分のカードを足す', 'allow', () => setDoc(doc(db, 'boards', 'teamA', 'makerBox', 'kubota'), boxItem(uidM)));
await check('メンバー: オーナーのカードを消す', 'deny', () => deleteDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk')));
await check('メンバー: 自分のカードを消す', 'allow', () => deleteDoc(doc(db, 'boards', 'teamA', 'makerBox', 'kubota')));
await as('mallory@example.com');
await check('部外者: 読む', 'deny', () => getDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk')));
await check('部外者: 一覧', 'deny', () => getDocs(collection(db, 'boards', 'teamA', 'makerBox')));
await check('部外者: 足す', 'deny', () => setDoc(doc(db, 'boards', 'teamA', 'makerBox', 'x'), boxItem(uidB)));
await as('box-owner@example.com');
await check('オーナー: 他人のカードも消せる', 'allow', () => deleteDoc(doc(db, 'boards', 'teamA', 'makerBox', 'akk')));

// ===== 工程表の閲覧リンク =====
console.log('\n--- 工程表の閲覧リンク ---');
const uidG = await as('gantt-owner@example.com');
const gantt = (owner, extra = {}) => ({ ownerUid: owner, projectId: 'p1', name: '山田邸', sub: '', author: '', tasks: [{ id: 1, name: '基礎', start: '2026-11-02', end: '2026-11-06' }], calendar: {}, view: {}, updatedAt: Date.now(), ...extra });
await check('持ち主: 自分の工程表のリンクを作る', 'allow', () => setDoc(doc(db, 'publicGantts', 'g-slug-1'), gantt(uidG)));
await check('持ち主: 他人になりすまして作る', 'deny', () => setDoc(doc(db, 'publicGantts', 'g-slug-2'), gantt('stranger')));
await check('持ち主: 余計な項目を入れる', 'deny', () => setDoc(doc(db, 'publicGantts', 'g-slug-3'), gantt(uidG, { secret: 1 })));
await check('持ち主: 工程が 300 行を超える', 'deny', () => setDoc(doc(db, 'publicGantts', 'g-slug-4'), gantt(uidG, { tasks: Array.from({ length: 301 }, (_, i) => ({ id: i })) })));
await check('持ち主: 保存で上書き', 'allow', () => setDoc(doc(db, 'publicGantts', 'g-slug-1'), gantt(uidG, { name: '山田邸（改）' })));
await signOut(auth);
await check('未ログイン: リンクで見る', 'allow', () => getDoc(doc(db, 'publicGantts', 'g-slug-1')));
await check('未ログイン: 一覧', 'deny', () => getDocs(collection(db, 'publicGantts')));
await check('未ログイン: 書き込む', 'deny', () => setDoc(doc(db, 'publicGantts', 'g-slug-5'), gantt('anon')));
await as('mallory@example.com');
await check('部外者: 他人のリンクを自分の物に付け替え', 'deny', () => setDoc(doc(db, 'publicGantts', 'g-slug-1'), gantt(uidB)));
await check('部外者: 他人のリンクを書き換え', 'deny', () => updateDoc(doc(db, 'publicGantts', 'g-slug-1'), { name: 'HIJACKED' }));
await check('部外者: 他人のリンクを消す', 'deny', () => deleteDoc(doc(db, 'publicGantts', 'g-slug-1')));
await check('部外者: 元の工程表（本人だけ）を読む', 'deny', () => getDoc(doc(db, 'users', uidG, 'ganttProjects', 'p1')));
await as('gantt-owner@example.com');
await check('持ち主: リンクを止める', 'allow', () => deleteDoc(doc(db, 'publicGantts', 'g-slug-1')));

// ===== 事務所（offices / officeInvites / userOffice） =====
console.log('\n--- 事務所 ---');
const OFF = 'office-a';
const uidOm = await as('office-member@example.com');
const uidOx = await as('office-outsider@example.com');
const uidOo = await as('office-owner@example.com');
const createOffice = (id, owner) => {
  const b = writeBatch(db);
  b.set(doc(db, 'offices', id), { name: 'A設計事務所', ownerUid: owner, memberUids: [owner], createdAt: new Date() });
  b.set(doc(db, 'userOffice', owner), { officeId: id, joinedAt: new Date() });
  return b.commit();
};
await check('オーナー: 事務所を作る（userOffice と同時）', 'allow', () => createOffice(OFF, uidOo));
await check('オーナー: 2 つ目の事務所は作れない（1 人 1 事務所）', 'deny', () => createOffice('office-b', uidOo));
await check('オーナー: userOffice の付け替え', 'deny', () => setDoc(doc(db, 'userOffice', uidOo), { officeId: 'office-b', joinedAt: new Date() }));
await check('オーナー: メンバーを直接足す（招待の承諾を経ない）', 'deny', () =>
  updateDoc(doc(db, 'offices', OFF), { memberUids: arrayUnion(uidOm) }));
await check('オーナー: 招待を出す', 'allow', () =>
  setDoc(doc(db, 'officeInvites', `${OFF}_${uidOm}`), { officeId: OFF, officeName: 'A設計事務所', inviteeUid: uidOm, ownerUid: uidOo, invitedByName: 'owner', createdAt: new Date() }));
await check('オーナー: 事務所の名前を変える', 'allow', () => updateDoc(doc(db, 'offices', OFF), { name: 'A設計' }));
await check('オーナー: 予定を入れる', 'allow', () =>
  setDoc(doc(db, 'offices', OFF, 'events', 'e1'), { title: '現場定例', date: '2026-11-20', allDay: false, startHour: '10', startMinute: '00', endHour: '11', endMinute: '00', category: '', color: '#52AA96', details: '', createdBy: uidOo, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: uidOo }));
await check('オーナー: 自分の工数を入れる', 'allow', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOo}_2026-11-16_r1`), { uid: uidOo, date: '2026-11-16', project: '山田邸', hours: 3, task: '実施設計', updatedAt: Date.now() }));

// 部外者（招待なし）
await as('office-outsider@example.com');
await check('部外者: 事務所を読む', 'deny', () => getDoc(doc(db, 'offices', OFF)));
await check('部外者: 事務所を一覧', 'deny', () => getDocs(collection(db, 'offices')));
await check('部外者: メンバー検索で一覧', 'deny', () => getDocs(query(collection(db, 'offices'), where('memberUids', 'array-contains', uidOo))));
await check('部外者: 共有の予定を読む', 'deny', () => getDocs(collection(db, 'offices', OFF, 'events')));
await check('部外者: 共有の連絡先を読む', 'deny', () => getDocs(collection(db, 'offices', OFF, 'contacts')));
await check('部外者: 工数を読む', 'deny', () => getDocs(collection(db, 'offices', OFF, 'workHours')));
await check('部外者: 工数を書き込む', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOx}_2026-11-16_r1`), { uid: uidOx, date: '2026-11-16', project: 'x', hours: 1, task: '', updatedAt: Date.now() }));
await check('部外者: 招待なしで自分を足す', 'deny', () => {
  const b = writeBatch(db);
  b.update(doc(db, 'offices', OFF), { memberUids: arrayUnion(uidOx) });
  b.set(doc(db, 'userOffice', uidOx), { officeId: OFF, joinedAt: new Date() });
  return b.commit();
});
await check('部外者: 他人宛ての招待を読む', 'deny', () => getDoc(doc(db, 'officeInvites', `${OFF}_${uidOm}`)));
await check('部外者: 他人の事務所の名前で招待を出す', 'deny', () =>
  setDoc(doc(db, 'officeInvites', `${OFF}_${uidOx}`), { officeId: OFF, officeName: 'A設計事務所', inviteeUid: uidOx, ownerUid: uidOx, createdAt: new Date() }));

// 招待された本人
await as('office-member@example.com');
await check('招待された本人: 自分宛ての招待を一覧', 'allow', () => getDocs(query(collection(db, 'officeInvites'), where('inviteeUid', '==', uidOm))));
await check('招待された本人: 自分と一緒に部外者も足す', 'deny', () => {
  const b = writeBatch(db);
  b.update(doc(db, 'offices', OFF), { memberUids: arrayUnion(uidOm, uidOx) });
  b.set(doc(db, 'userOffice', uidOm), { officeId: OFF, joinedAt: new Date() });
  return b.commit();
});
await check('招待された本人: 承諾する（自分を足す + userOffice + 招待を消す）', 'allow', () => {
  const b = writeBatch(db);
  b.update(doc(db, 'offices', OFF), { memberUids: arrayUnion(uidOm) });
  b.set(doc(db, 'userOffice', uidOm), { officeId: OFF, joinedAt: new Date() });
  b.delete(doc(db, 'officeInvites', `${OFF}_${uidOm}`));
  return b.commit();
});
await check('メンバー: 事務所を読む', 'allow', () => getDoc(doc(db, 'offices', OFF)));
await check('メンバー: 共有の予定を読む', 'allow', () => getDocs(collection(db, 'offices', OFF, 'events')));
await check('メンバー: 共有の予定を書き換える', 'allow', () =>
  updateDoc(doc(db, 'offices', OFF, 'events', 'e1'), { title: '現場定例（変更）', updatedAt: Date.now(), updatedBy: uidOm }));
await check('メンバー: 予定の作成者を自分に付け替え', 'deny', () =>
  updateDoc(doc(db, 'offices', OFF, 'events', 'e1'), { createdBy: uidOm, updatedAt: Date.now(), updatedBy: uidOm }));
await check('メンバー: オーナーの予定を消す', 'deny', () => deleteDoc(doc(db, 'offices', OFF, 'events', 'e1')));
await check('メンバー: 連絡先を共有する', 'allow', () =>
  setDoc(doc(db, 'offices', OFF, 'contacts', 'c1'), { company: '○○建材', name: '佐藤', createdBy: uidOm, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: uidOm }));
await check('メンバー: 連絡先に余計な項目', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'contacts', 'c2'), { company: 'x', secret: 1, createdBy: uidOm, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: uidOm }));
await check('メンバー: 全員の工数を読む', 'allow', () => getDocs(collection(db, 'offices', OFF, 'workHours')));
await check('メンバー: 自分の工数を入れる', 'allow', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOm}_2026-11-16_r1`), { uid: uidOm, date: '2026-11-16', project: '山田邸', hours: 2.5, task: '図面', updatedAt: Date.now() }));
await check('メンバー: 他人の工数を書き換える', 'deny', () =>
  updateDoc(doc(db, 'offices', OFF, 'workHours', `${uidOo}_2026-11-16_r1`), { hours: 10 }));
await check('メンバー: 他人の工数を自分の行にする', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOo}_2026-11-16_r1`), { uid: uidOm, date: '2026-11-16', project: '山田邸', hours: 1, task: '', updatedAt: Date.now() }));
await check('メンバー: 他人名義の行を作る', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOo}_2026-11-17_r9`), { uid: uidOo, date: '2026-11-17', project: '山田邸', hours: 1, task: '', updatedAt: Date.now() }));
await check('メンバー: 他人の工数を消す', 'deny', () => deleteDoc(doc(db, 'offices', OFF, 'workHours', `${uidOo}_2026-11-16_r1`)));
await check('メンバー: 1 日 24 時間を超える行', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOm}_2026-11-16_r2`), { uid: uidOm, date: '2026-11-16', project: '山田邸', hours: 25, task: '', updatedAt: Date.now() }));
await check('メンバー: 日付の形が違う行', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOm}_x_r3`), { uid: uidOm, date: '11/16', project: '山田邸', hours: 1, task: '', updatedAt: Date.now() }));
await check('メンバー（オーナー以外）: メンバーを足す', 'deny', () =>
  updateDoc(doc(db, 'offices', OFF), { memberUids: arrayUnion(uidOx) }));
await check('メンバー（オーナー以外）: 他のメンバーを外す', 'deny', () =>
  updateDoc(doc(db, 'offices', OFF), { memberUids: arrayRemove(uidOo) }));
await check('メンバー（オーナー以外）: オーナーを自分に付け替え', 'deny', () =>
  updateDoc(doc(db, 'offices', OFF), { ownerUid: uidOm }));
await check('メンバー（オーナー以外）: 招待を出す', 'deny', () =>
  setDoc(doc(db, 'officeInvites', `${OFF}_${uidOx}`), { officeId: OFF, officeName: 'A設計', inviteeUid: uidOx, ownerUid: uidOm, createdAt: new Date() }));
await check('メンバー: 抜けずに userOffice だけ消す', 'deny', () => deleteDoc(doc(db, 'userOffice', uidOm)));
await check('メンバー: 事務所を消す', 'deny', () => deleteDoc(doc(db, 'offices', OFF)));

// オーナー
await as('office-owner@example.com');
await check('オーナー: メンバーの工数を消す', 'allow', () => deleteDoc(doc(db, 'offices', OFF, 'workHours', `${uidOm}_2026-11-16_r1`)));
await check('オーナー: メンバーの工数を書き換える', 'deny', () =>
  setDoc(doc(db, 'offices', OFF, 'workHours', `${uidOm}_2026-11-16_r1`), { uid: uidOm, date: '2026-11-16', project: '山田邸', hours: 9, task: '', updatedAt: Date.now() }));
await check('オーナー: メンバーがいるうちは解散できない', 'deny', () => deleteDoc(doc(db, 'offices', OFF)));
await check('オーナー: 自分を外す', 'deny', () => updateDoc(doc(db, 'offices', OFF), { memberUids: [uidOm] }));
await check('オーナー: メンバーを外す（userOffice も消す）', 'allow', () => {
  const b = writeBatch(db);
  b.update(doc(db, 'offices', OFF), { memberUids: arrayRemove(uidOm) });
  b.delete(doc(db, 'userOffice', uidOm));
  return b.commit();
});
await as('office-member@example.com');
await check('外された人: 事務所を読む', 'deny', () => getDoc(doc(db, 'offices', OFF)));
await check('外された人: 工数を読む', 'deny', () => getDocs(collection(db, 'offices', OFF, 'workHours')));

// 抜ける（招待 → 承諾 → 抜ける）
await as('office-owner@example.com');
await check('オーナー: もう一度招待', 'allow', () =>
  setDoc(doc(db, 'officeInvites', `${OFF}_${uidOm}`), { officeId: OFF, officeName: 'A設計', inviteeUid: uidOm, ownerUid: uidOo, createdAt: new Date() }));
await as('office-member@example.com');
await check('招待された本人: 承諾', 'allow', () => {
  const b = writeBatch(db);
  b.update(doc(db, 'offices', OFF), { memberUids: arrayUnion(uidOm) });
  b.set(doc(db, 'userOffice', uidOm), { officeId: OFF, joinedAt: new Date() });
  b.delete(doc(db, 'officeInvites', `${OFF}_${uidOm}`));
  return b.commit();
});
await check('メンバー: 抜ける（自分を外す + userOffice を消す）', 'allow', () => {
  const b = writeBatch(db);
  b.update(doc(db, 'offices', OFF), { memberUids: arrayRemove(uidOm) });
  b.delete(doc(db, 'userOffice', uidOm));
  return b.commit();
});
await as('office-owner@example.com');
await check('オーナー: 1 人になったら解散できる（userOffice も消す）', 'allow', () => {
  const b = writeBatch(db);
  b.delete(doc(db, 'offices', OFF));
  b.delete(doc(db, 'userOffice', uidOo));
  return b.commit();
});

console.log('--- users の role・会員限定のスケジュール調整（2026-11-16） ---');
const uidR = await as('role-user@example.com');
await check('本人: 自分の users を作る（role なし）', 'allow', () => setDoc(doc(db, 'users', uidR), { email: 'role-user@example.com', displayName: 'r' }, { merge: true }));
await check('本人: 自分に role admin を付けられない', 'deny', () => updateDoc(doc(db, 'users', uidR), { role: 'admin' }));
await check('本人: 朝のまとめメールの切り替えは書ける', 'allow', () => updateDoc(doc(db, 'users', uidR), { digestEmail: true }));
const uidR2 = await as('role-new@example.com');
await check('本人: 作るときにも role は付けられない', 'deny', () => setDoc(doc(db, 'users', uidR2), { role: 'admin' }));
const MEM = 'member-only-sched-0001';
await as('role-user@example.com');
await check('主催者: 会員限定のスケジュールを作る', 'allow', () => setDoc(doc(db, 'schedules', MEM), { ownerUid: uidR, isPublic: false, title: '社内' }));
await check('主催者: 候補を足す', 'allow', () => setDoc(doc(db, 'schedules', MEM, 'options', 'o1'), { date: '2026-12-01' }));
await as('role-new@example.com');
await check('会員: 会員限定のスケジュールを URL で開ける', 'allow', () => getDoc(doc(db, 'schedules', MEM)));
await check('会員: 候補を読める', 'allow', () => getDocs(collection(db, 'schedules', MEM, 'options')));
await check('会員: 回答できる', 'allow', () => setDoc(doc(db, 'schedules', MEM, 'participants', 'p-mem'), { name: '会員', createdAt: Date.now() }));
await check('会員: 会員限定の一覧は覗けない', 'deny', () => getDocs(query(collection(db, 'schedules'), where('isPublic', '==', false))));
await signOut(auth);
await check('未ログイン: 会員限定は開けない', 'deny', () => getDoc(doc(db, 'schedules', MEM)));
await check('未ログイン: 会員限定に回答できない', 'deny', () => setDoc(doc(db, 'schedules', MEM, 'participants', 'p-anon'), { name: '外', createdAt: Date.now() }));
console.log('--- yychat の招待リンク（2026-11-16） ---');
const uidIA = await as('inv-a@example.com');
const uidIB = (await as('inv-b@example.com'), auth.currentUser.uid);
const uidIN = (await as('inv-new@example.com'), auth.currentUser.uid);
await as('inv-a@example.com');
const GRP = 'inv-group-room';
await check('A: 3 人のグループを作る', 'allow', () => setDoc(doc(db, 'chatRooms', GRP), { participants: [uidIA, uidIB, 'someone-x'], participantUsernames: { [uidIA]: 'a' }, isGroup: true, ownerUid: uidIA }));
const TOK = 'abcdefghijkmnpqrstuvwxyz';
const exp = () => Timestamp.fromMillis(Date.now() + 7 * 24 * 3600 * 1000);
await check('A(参加者): 招待リンクを作る', 'allow', () => setDoc(doc(db, 'chatInvites', TOK), { roomId: GRP, roomName: 'g', isGroup: true, createdBy: uidIA, createdByName: 'a', createdAt: Date.now(), expiresAt: exp() }));
await check('A: 期限 30 日の招待は作れない', 'deny', () => setDoc(doc(db, 'chatInvites', 'zzzzzzzzzzzzzzzzzzzzzzzz'), { roomId: GRP, isGroup: true, createdBy: uidIA, expiresAt: Timestamp.fromMillis(Date.now() + 30 * 24 * 3600 * 1000) }));
await check('A: グループを 2 人の部屋と偽った招待は作れない', 'deny', () => setDoc(doc(db, 'chatInvites', 'yyyyyyyyyyyyyyyyyyyyyyyy'), { roomId: GRP, isGroup: false, createdBy: uidIA, expiresAt: exp() }));
await as('inv-new@example.com');
await check('新しい人: 招待の一覧は覗けない', 'deny', () => getDocs(collection(db, 'chatInvites')));
await check('新しい人: 部屋の外からは招待を作れない', 'deny', () => setDoc(doc(db, 'chatInvites', 'xxxxxxxxxxxxxxxxxxxxxxxx'), { roomId: GRP, isGroup: true, createdBy: uidIN, expiresAt: exp() }));
await check('新しい人: リンクの招待を読める', 'allow', () => getDoc(doc(db, 'chatInvites', TOK)));
await check('新しい人: 偽の招待ではグループに入れない', 'deny', () => updateDoc(doc(db, 'chatRooms', GRP), { participants: arrayUnion(uidIN), ['participantUsernames.' + uidIN]: 'n', joinedVia: 'nosuchtokennosuchtoken00' }));
await check('新しい人: 招待で他人も一緒に足すことはできない', 'deny', () => updateDoc(doc(db, 'chatRooms', GRP), { participants: arrayUnion(uidIN, 'other-y'), ['participantUsernames.' + uidIN]: 'n', joinedVia: TOK }));
await check('新しい人: 招待でほかの項目は変えられない', 'deny', () => updateDoc(doc(db, 'chatRooms', GRP), { participants: arrayUnion(uidIN), joinedVia: TOK, ownerUid: uidIN }));
await check('新しい人: 招待でグループに自分を足す', 'allow', () => updateDoc(doc(db, 'chatRooms', GRP), { participants: arrayUnion(uidIN), ['participantUsernames.' + uidIN]: 'n', joinedVia: TOK }));
await check('新しい人: 入った部屋を読める', 'allow', () => getDoc(doc(db, 'chatRooms', GRP)));
await check('新しい人: 招待は消せない（作った人だけ）', 'deny', () => deleteDoc(doc(db, 'chatInvites', TOK)));
await as('inv-a@example.com');
await check('A: 自分の招待を取り消す', 'allow', () => deleteDoc(doc(db, 'chatInvites', TOK)));
console.log('--- お問い合わせの受付記録・利用状況の合計（2026-12） ---');
{
  // サーバー(Admin SDK)が書いた記録を置く。エミュレーターの owner トークンはルールを通さない
  const seed = (path, fields) => fetch(`http://127.0.0.1:8080/v1/projects/testsite-7f2a6/databases/(default)/documents/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  await seed('contactInbox/inbox-1', { receiptId: { stringValue: 'YY-20261214-TEST01' }, kind: { stringValue: 'advertise' }, status: { stringValue: 'notification_failed' }, fields: { mapValue: { fields: { email: { stringValue: 'someone@example.com' }, message: { stringValue: '相談の本文' } } } } });
  await seed('site_events_daily/2026-12-14', { ev: { mapValue: { fields: { ad_click: { integerValue: '3' } } } } });
  await signOut(auth);
  await check('未ログイン: 受付記録を読めない', 'deny', () => getDoc(doc(db, 'contactInbox', 'inbox-1')));
  await check('未ログイン: 受付記録を一覧できない', 'deny', () => getDocs(collection(db, 'contactInbox')));
  await check('未ログイン: 受付記録を直接作れない(API を通す)', 'deny', () => setDoc(doc(db, 'contactInbox', 'forged'), { kind: 'advertise', status: 'received' }));
  await check('未ログイン: 利用状況の合計を読めない', 'deny', () => getDoc(doc(db, 'site_events_daily', '2026-12-14')));
  await check('未ログイン: 利用状況の合計を書けない', 'deny', () => setDoc(doc(db, 'site_events_daily', '2026-12-14'), { ev: { ad_click: 9999 } }));
  await as('mallory@example.com');
  await check('一般の会員: 受付記録を読めない', 'deny', () => getDoc(doc(db, 'contactInbox', 'inbox-1')));
  await check('一般の会員: 受付記録を書き換えられない', 'deny', () => updateDoc(doc(db, 'contactInbox', 'inbox-1'), { status: 'closed' }));
  await check('一般の会員: 受付記録を消せない', 'deny', () => deleteDoc(doc(db, 'contactInbox', 'inbox-1')));
  await check('一般の会員: 利用状況の合計(他社の成果)を読めない', 'deny', () => getDocs(collection(db, 'site_events_daily')));
  await as('slime-a@outlook.com');
  await check('管理者: 受付記録を読める', 'allow', () => getDoc(doc(db, 'contactInbox', 'inbox-1')));
  await check('管理者: 対応の状態を変えられる', 'allow', () => updateDoc(doc(db, 'contactInbox', 'inbox-1'), { status: 'closed', updatedAt: new Date().toISOString(), adminNote: '対応済み' }));
  await check('管理者: 受付の内容は書き換えられない', 'deny', () => updateDoc(doc(db, 'contactInbox', 'inbox-1'), { 'fields.email': 'changed@example.com' }));
  await check('管理者: 決まっていない状態にはできない', 'deny', () => updateDoc(doc(db, 'contactInbox', 'inbox-1'), { status: 'deleted' }));
  await check('管理者: 受付記録は消せない(期限で自動削除)', 'deny', () => deleteDoc(doc(db, 'contactInbox', 'inbox-1')));
  await check('管理者: 利用状況の合計を読める', 'allow', () => getDoc(doc(db, 'site_events_daily', '2026-12-14')));
  await check('管理者: 利用状況の合計は画面から書けない', 'deny', () => setDoc(doc(db, 'site_events_daily', '2026-12-14'), { ev: {} }));
}
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} 件成功`);
process.exit(failed === 0 && intact ? 0 : 1);
