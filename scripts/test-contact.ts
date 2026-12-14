// お問い合わせの受付テスト。  node scripts/test-contact.ts
//
// フォームが実際に作る形のデータ(src/components/content/ContactForms.tsx の初期値 + 入力)を、
// ブラウザ側の送信(contactClient)→ サーバー側の受付(contactIntake)まで通す。
// 実物の Firestore・SMTP・ネットワークは使わない。
import { createHash } from 'node:crypto';
import { validateContact, normalizePhone, isValidEmail, ADVERTISE_PLANS, CORRECTION_REASONS } from '../src/lib/contactSchema.ts';
import { handleContact, type InboxRecord, type InboxStore, type IntakeDeps, type Mail, type MailResult } from '../src/lib/contactIntake.ts';
import { submitContact, newRequestId } from '../src/lib/contactClient.ts';

let bad = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};

/* ── フォームが送る形(ContactForms.tsx と同じ欄。真偽値の privacy を含む) ── */
const advertiseForm = () => ({
  company: '株式会社テスト建材',
  department: '',
  name: '試験 太郎',
  email: 'taro@example.co.jp',
  phone: '',
  plan: ADVERTISE_PLANS[1],
  category: '外壁材',
  subcategory: 'ALC',
  placement: 'sidebar',
  message: '製品紹介について相談したい。',
  privacy: true,
  website: '',
  sourcePath: '/advertise/',
});
const correctionForm = () => ({
  reason: CORRECTION_REASONS[0],
  maker: 'テスト建材',
  category: '外壁材',
  subcategory: 'ALC',
  resource: 'カタログ',
  targetUrl: 'https://example.com/old-catalog/',
  correctUrl: '',
  name: '',
  email: '',
  message: 'カタログのリンクが開けません。',
  privacy: true,
  website: '',
  sourcePath: '/exterior-wall/alc/',
});
const feedbackForm = () => ({ nickname: '', email: '', message: '計算ツールが便利です。', website: '', sourcePath: '/' });

/* ── つなぎ ── */
function memoryStore() {
  const docs = new Map<string, InboxRecord>();
  const store: InboxStore = {
    async createOrGet(id, record) {
      const had = docs.get(id);
      if (had) return { created: false, record: had };
      docs.set(id, { ...record });
      return { created: true, record };
    },
    async update(id, patch) {
      docs.set(id, { ...(docs.get(id) as InboxRecord), ...patch });
    },
    // 読んでから書くまでのあいだに await を挟まない(= 1 つの処理)。Firestore ではトランザクション
    async claimNotify(id, nowIso, staleMs) {
      const d = docs.get(id);
      if (!d) return false;
      const stale = d.status === 'notification_pending' && Date.parse(nowIso) - Date.parse(d.updatedAt) > staleMs;
      if (d.status !== 'received' && d.status !== 'notification_failed' && !stale) return false;
      docs.set(id, { ...d, status: 'notification_pending', updatedAt: nowIso, notifyAttempts: (d.notifyAttempts || 0) + 1 });
      return true;
    },
  };
  return { docs, store };
}
const logs: string[] = [];
const sent: Mail[] = [];
const deps = (over: Partial<IntakeDeps> = {}): IntakeDeps => ({
  store: null,
  sendMail: async (m: Mail): Promise<MailResult> => {
    sent.push(m);
    return { ok: true };
  },
  now: () => new Date('2026-12-14T03:00:00Z'),
  isProduction: true,
  hash: (s) => createHash('sha256').update(s).digest('hex'),
  log: (m) => logs.push(m),
  ...over,
});
/** ブラウザの fetch の代わりに、サーバー側の受付を直接呼ぶ */
const fetchVia = (d: IntakeDeps): typeof fetch =>
  (async (_url: unknown, init?: RequestInit) => {
    const r = await handleContact(JSON.parse(String(init?.body)), d);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
const fixed = (status: number, body: unknown): typeof fetch =>
  (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as typeof fetch;

/* 1. 正常送信(3 種類とも。保存あり・メールあり) */
{
  const m = memoryStore();
  const d = deps({ store: m.store });
  const a = await submitContact('advertise', newRequestId(), advertiseForm(), { fetchImpl: fetchVia(d) });
  check('1 広告掲載の相談を受け付ける', a.ok && /^YY-20261214-[0-9A-F]{6}$/.test(a.receiptId) && a.notified, true);
  const c = await submitContact('correction', newRequestId(), correctionForm(), { fetchImpl: fetchVia(d) });
  check('1 訂正の連絡を受け付ける(名前・メールなし)', c.ok, true);
  const f = await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fetchVia(d) });
  check('1 ご意見を受け付ける', f.ok, true);
  check('1 受付記録が 3 件、どれも通知済み', [...m.docs.values()].map((r) => r.status), ['notification_sent', 'notification_sent', 'notification_sent']);
  check('1 受付時刻はサーバーの時計', [...m.docs.values()][0].receivedAt, '2026-12-14T03:00:00.000Z');
  check('1 保存期限は 1 年後', [...m.docs.values()][0].expireAt, '2027-12-14T03:00:00.000Z');
  check('1 メールに分類が入る', sent[0].text.includes('建材の分類: 外壁材') && sent[0].text.includes('小分類: ALC'), true);
}

/* 以前の不具合そのもの:privacy(真偽値)と ts(数値)で落ちない */
check('旧不具合 privacy: true は拒否しない', validateContact({ ...advertiseForm(), kind: 'advertise', requestId: newRequestId() }).ok, true);
check('旧不具合 ts(数値)が付いていても拒否しない', validateContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId(), ts: Date.now() }).ok, true);
check(
  '旧フォーム(type: listing・plan なし)も受ける',
  validateContact({ type: 'listing', requestId: newRequestId(), company: 'A社', name: 'B', email: 'b@a.jp', phone: '03-1234-5678', category: '屋根', message: '', privacy: true }).ok,
  true,
);

/* 2. privacy 未同意 */
{
  const r = await submitContact('advertise', newRequestId(), { ...advertiseForm(), privacy: false }, { fetchImpl: fetchVia(deps()) });
  check('2 未同意は受け付けない', r, { ok: false, reason: 'validation', fields: { privacy: 'consent_required' } });
  const s = validateContact({ ...advertiseForm(), privacy: 'true', kind: 'advertise', requestId: newRequestId() });
  check('2 文字列の "true" は同意と見なさない', !s.ok && s.fields?.privacy, 'consent_required');
}

/* 3. 不正メールアドレス */
for (const email of ['taro', 'taro@', 'taro@example', 'ta ro@example.jp', 'taro@@example.jp', 'taro@example..jp']) {
  const r = validateContact({ ...advertiseForm(), email, kind: 'advertise', requestId: newRequestId() });
  check(`3 不正なメール「${email}」`, !r.ok && r.fields?.email, 'invalid_email');
}
check('3 正しいメール', ['a@b.jp', 'taro.yamada+ad@example.co.jp'].map(isValidEmail), [true, true]);

/* 4. 電話番号なし・全角・いろいろな横棒 */
check('4 電話なしで送れる', validateContact({ ...advertiseForm(), phone: '', kind: 'advertise', requestId: newRequestId() }).ok, true);
check('4 全角数字と全角ハイフン', normalizePhone('０３－１２３４－５６７８'), '03-1234-5678');
check('4 長音・空白・かっこ', normalizePhone('03ー1234 5678'), '03-12345678');
check('4 国番号', normalizePhone('+81 3-1234-5678'), '+813-1234-5678');
check('4 文字は番号ではない', normalizePhone('でんわ'), null);
check('4 短すぎる', normalizePhone('123'), null);
{
  const r = validateContact({ ...advertiseForm(), phone: '（０３）１２３４‐５６７８', kind: 'advertise', requestId: newRequestId() });
  check('4 全角のまま送っても保存は半角', r.ok && r.data.fields.phone, '(03)1234-5678');
}

/* 5. 必須項目不足 */
{
  const r = validateContact({ ...advertiseForm(), company: ' ', name: '', email: '', plan: '', kind: 'advertise', requestId: newRequestId() });
  check('5 必須が空', !r.ok && r.fields, { company: 'required', name: 'required', email: 'required', plan: 'required' });
  const f = validateContact({ ...feedbackForm(), message: '   ', kind: 'feedback', requestId: newRequestId() });
  check('5 ご意見の本文が空', !f.ok && f.fields, { message: 'required' });
  const c = validateContact({ ...correctionForm(), maker: '', kind: 'correction', requestId: newRequestId() });
  check('5 訂正のメーカー名が空', !c.ok && c.fields, { maker: 'required' });
  check('5 長すぎる本文', (() => { const x = validateContact({ ...feedbackForm(), message: 'あ'.repeat(4001), kind: 'feedback', requestId: newRequestId() }); return !x.ok && x.fields; })(), { message: 'too_long' });
  check('5 選択肢にない値', (() => { const x = validateContact({ ...advertiseForm(), plan: '無料で一番上に', kind: 'advertise', requestId: newRequestId() }); return !x.ok && x.fields; })(), { plan: 'invalid_choice' });
  check('5 種類が不明', validateContact({ kind: 'sales', requestId: newRequestId() }), { ok: false, error: 'invalid_kind' });
  check('5 requestId なし', validateContact({ ...feedbackForm(), kind: 'feedback' }), { ok: false, error: 'invalid_request_id' });
}

/* 6〜9. サーバーの応答ごとの画面側の判定(成功と表示しない) */
check('6 HTTP 400(仕様外の本文)', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fixed(400, { ok: false, error: 'invalid_payload' }) }), { ok: false, reason: 'server' });
check('7 HTTP 429', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fixed(429, { ok: false, error: 'rate_limited' }) }), { ok: false, reason: 'rate_limited' });
check('8 HTTP 500(JSON)', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fixed(500, { ok: false, error: 'server_error' }) }), { ok: false, reason: 'server' });
check('8 HTTP 500(本文が JSON でない)', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fixed(500, 'Internal Server Error') }), { ok: false, reason: 'server' });
check('9 HTTP 200 だが ok=false', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fixed(200, { ok: false, error: 'smtp_send_failed' }) }), { ok: false, reason: 'server' });
check('9 HTTP 200・ok=true だが受付番号なし', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: fixed(200, { ok: true, dryRun: true }) }), { ok: false, reason: 'server' });

/* 10. dryRun(SMTP 未設定) */
{
  const dry = async (): Promise<MailResult> => ({ ok: true, dryRun: true });
  const r = await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId() }, deps({ sendMail: dry }));
  check('10 本番・保存なし・dryRun は失敗(502)', [r.status, r.body.ok], [502, false]);
  const m = memoryStore();
  const r2 = await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId() }, deps({ sendMail: dry, store: m.store }));
  check('10 本番・保存あり・dryRun は受付、通知は失敗として残る', [r2.status, r2.body.ok && r2.body.notified, [...m.docs.values()][0].status, [...m.docs.values()][0].notifyError], [200, false, 'notification_failed', 'smtp_not_configured']);
  const r3 = await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId() }, deps({ sendMail: dry, isProduction: false }));
  check('10 開発では dryRun を通す', [r3.status, r3.body.ok], [200, true]);
}

/* 11. SMTP エラー */
{
  const fail = async (): Promise<MailResult> => ({ ok: false, error: 'ECONNECTION' });
  const r = await submitContact('advertise', newRequestId(), advertiseForm(), { fetchImpl: fetchVia(deps({ sendMail: fail })) });
  check('11 保存なし・SMTP エラーは成功にしない', r, { ok: false, reason: 'server' });
  const m = memoryStore();
  const r2 = await submitContact('advertise', newRequestId(), advertiseForm(), { fetchImpl: fetchVia(deps({ sendMail: fail, store: m.store })) });
  check('11 保存あり・SMTP エラーは受付(問い合わせは残る)', r2.ok && !r2.notified, true);
  check('11 記録は notification_failed', [[...m.docs.values()][0].status, [...m.docs.values()][0].notifyAttempts, [...m.docs.values()][0].notifyError], ['notification_failed', 1, 'ECONNECTION']);
  const thrown = async (): Promise<MailResult> => { throw new Error('boom'); };
  const r3 = await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId() }, deps({ sendMail: thrown }));
  check('11 メール送信が例外でも 502 で返す', r3.status, 502);
  const broken: InboxStore = { createOrGet: async () => { throw new Error('unavailable'); }, update: async () => {}, claimNotify: async () => false };
  const r4 = await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId() }, deps({ store: broken }));
  check('11 保存が落ちてもメールが届けば受付', [r4.status, r4.body.ok], [200, true]);
}

/* 12. ネットワーク切断 */
check('12 通信できない', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch }), { ok: false, reason: 'network' });

/* 13. タイムアウト */
{
  const hang = ((_u: unknown, init?: RequestInit) =>
    new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
  check('13 応答なしは timeout', await submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: hang, timeoutMs: 30 }), { ok: false, reason: 'timeout' });
}

/* 14・15. 連打と、同じ受付 ID での再送 */
{
  const m = memoryStore();
  sent.length = 0;
  const d = deps({ store: m.store });
  const id = newRequestId();
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => submitContact('advertise', id, advertiseForm(), { fetchImpl: fetchVia(d) })));
  check('14 連打 3 回でも受付記録は 1 件', m.docs.size, 1);
  check('14 3 回とも同じ受付番号', a.ok && b.ok && c.ok && a.receiptId === b.receiptId && b.receiptId === c.receiptId, true);
  const again = await handleContact({ ...advertiseForm(), kind: 'advertise', requestId: id }, d);
  check('15 通知済みの受付を再送してもメールは増えない', [again.body.ok && again.body.duplicate, sent.length <= 3], [true, true]);
  const before = sent.length;
  await handleContact({ ...advertiseForm(), kind: 'advertise', requestId: id }, d);
  check('15 通知済みなら再送で通知しない', sent.length, before);

  // 通知に失敗した受付を、同じ ID で再送 → 通知をやり直す
  const m2 = memoryStore();
  let fail = true;
  const flaky = async (mail: Mail): Promise<MailResult> => (fail ? { ok: false, error: 'ETIMEDOUT' } : (sent.push(mail), { ok: true }));
  const d2 = deps({ store: m2.store, sendMail: flaky });
  const id2 = newRequestId();
  const first = await handleContact({ ...advertiseForm(), kind: 'advertise', requestId: id2 }, d2);
  fail = false;
  const second = await handleContact({ ...advertiseForm(), kind: 'advertise', requestId: id2 }, d2);
  const rec = [...m2.docs.values()][0];
  check('15 通知失敗 → 同じ ID で再送すると通知し直す', [first.body.ok && first.body.notified, second.body.ok && second.body.notified, m2.docs.size, rec.status, rec.notifyAttempts], [false, true, 1, 'notification_sent', 2]);
  check('15 受付番号は変わらない', first.body.ok && second.body.ok && first.body.receiptId === second.body.receiptId, true);
}

/* 18. 同時に届いた同じ受付:記録は 1 件、通知も 1 通(2026-12-14 の追加レビューで、通知が 2 回になることが見つかった) */
{
  const slow = (list: Mail[]) => async (mail: Mail): Promise<MailResult> => { await new Promise((r) => setTimeout(r, 20)); list.push(mail); return { ok: true }; };
  for (const n of [2, 5]) {
    const m = memoryStore();
    const mails: Mail[] = [];
    const d = deps({ store: m.store, sendMail: slow(mails) });
    const id = newRequestId();
    const rs = await Promise.all(Array.from({ length: n }, () => handleContact({ ...advertiseForm(), kind: 'advertise', requestId: id }, d)));
    check(`18 同時 ${n} 送信: 記録 1 件・通知 1 通・全部同じ受付番号`, [m.docs.size, mails.length, new Set(rs.map((r) => r.body.ok && r.body.receiptId)).size, rs.every((r) => r.status === 200)], [1, 1, 1, true]);
    check(`18 同時 ${n} 送信: 通知を試した回数は 1`, [...m.docs.values()][0].notifyAttempts, 1);
  }
  // 別のサーバーに同時に届いた場合(同じプロセスの中の待ち合わせが効かない)。保存先の「通知する権利」だけで 1 通にする
  {
    const m = memoryStore();
    const mails: Mail[] = [];
    const id = newRequestId();
    const body = { ...advertiseForm(), kind: 'advertise', requestId: id };
    // 片方が保存と権利の取得まで進んだところへ、もう片方が届く
    const first = handleContact(body, deps({ store: m.store, sendMail: slow(mails), hash: (x) => createHash('sha256').update(x).digest('hex') }));
    await new Promise((r) => setTimeout(r, 5));
    const rec = [...m.docs.values()][0];
    const other: InboxStore = { ...m.store };
    const viaOtherServer = await (await import('../src/lib/contactIntake.ts?other-server')).handleContact(body, deps({ store: other, sendMail: slow(mails) }));
    await first;
    check('18 別サーバーへの同時送信でも通知は 1 通', [mails.length, m.docs.size, viaOtherServer.body.ok && viaOtherServer.body.receiptId === rec.receiptId], [1, 1, true]);
  }
  // 保存先が使えないときも、同じサーバーの中では 1 通
  {
    const mails: Mail[] = [];
    const d = deps({ sendMail: slow(mails) });
    const id = newRequestId();
    const rs = await Promise.all([1, 2, 3].map(() => handleContact({ ...feedbackForm(), kind: 'feedback', requestId: id }, d)));
    check('18 保存先なし・同時 3 送信でも通知は 1 通', [mails.length, rs.every((r) => r.body.ok)], [1, true]);
  }
  // 通知の途中で落ちたまま(通知中が 2 分以上)の受付は、再送で通知し直せる
  {
    const m = memoryStore();
    const mails: Mail[] = [];
    let t = Date.parse('2026-12-14T03:00:00Z');
    const d = deps({ store: m.store, sendMail: slow(mails), now: () => new Date(t) });
    const id = newRequestId();
    await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: id }, d);
    const key = [...m.docs.keys()][0];
    m.docs.set(key, { ...(m.docs.get(key) as InboxRecord), status: 'notification_pending' }); // 通知中のまま落ちた状態を作る
    t += 30_000;
    await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: id }, d);
    check('18 通知中になって 30 秒の受付には重ねて送らない', mails.length, 1);
    t += 120_000;
    await handleContact({ ...feedbackForm(), kind: 'feedback', requestId: id }, d);
    check('18 通知中のまま 2 分以上なら送り直す', [mails.length, m.docs.get(key)?.status], [2, 'notification_sent']);
  }
}

/* 19. 応答が届かなかったあと、内容を直して再送:直した内容が別の受付として残る
      (2026-12-14 の追加レビュー。以前は「受け付けました」と返しながら、保存は最初の内容のままだった) */
{
  const m = memoryStore();
  const mails: Mail[] = [];
  const d = deps({ store: m.store, sendMail: async (mail) => { mails.push(mail); return { ok: true }; } });
  const id = newRequestId(); // フォームは応答が届かなかったとき、同じ印のまま再送する
  // 1 回目: サーバーでは受付成功。応答は通信障害で画面に届かない
  const lost = await handleContact({ ...advertiseForm(), kind: 'advertise', requestId: id, message: '最初の内容' }, d);
  // 担当者が内容を直して再送
  const edited = await submitContact('advertise', id, { ...advertiseForm(), message: '直した内容。掲載したい製品を変更します', company: '株式会社テスト建材(訂正)' }, { fetchImpl: fetchVia(d) });
  const saved = [...m.docs.values()];
  check('19 直した再送は別の受付(記録 2 件)', saved.length, 2);
  check('19 直した内容が保存されている', saved.map((r) => r.fields.message), ['最初の内容', '直した内容。掲載したい製品を変更します']);
  check('19 会社名の訂正も保存されている', saved[1].fields.company, '株式会社テスト建材(訂正)');
  check('19 受付番号は別(画面には直した後の受付番号が出る)', [lost.body.ok && edited.ok && lost.body.receiptId !== edited.receiptId, edited.ok && edited.receiptId === saved[1].receiptId], [true, true]);
  check('19 直した内容も運営に通知される', [mails.length, mails[1].text.includes('直した内容')], [2, true]);
  check('19 2 件は同じ送信の印で結び付く', [saved[0].requestKey === saved[1].requestKey, saved[0].contentHash !== saved[1].contentHash, mails[1].text.includes(`送信の印: ${saved[1].requestKey.slice(0, 8)}`)], [true, true, true]);
  // 直した後の内容をもう一度送っても(応答がまた届かなかった)、3 件目は作らない
  const again = await submitContact('advertise', id, { ...advertiseForm(), message: '直した内容。掲載したい製品を変更します', company: '株式会社テスト建材(訂正)' }, { fetchImpl: fetchVia(d) });
  check('19 直した後の内容の再送は同じ受付', [m.docs.size, mails.length, again.ok && edited.ok && again.receiptId === edited.receiptId], [2, 2, true]);
  // 欄の順番・前後の空白・全角の電話番号の違いは「同じ内容」
  const m3 = memoryStore();
  const d3 = deps({ store: m3.store });
  const id3 = newRequestId();
  await handleContact({ kind: 'advertise', requestId: id3, ...advertiseForm(), phone: '03-1234-5678' }, d3);
  await handleContact({ phone: '０３－１２３４－５６７８', message: ' 製品紹介について相談したい。 ', ...Object.fromEntries(Object.entries(advertiseForm()).filter(([k]) => k !== 'phone' && k !== 'message').reverse()), kind: 'advertise', requestId: id3 }, d3);
  check('19 表記だけの違い(順番・空白・全角)は同じ受付', m3.docs.size, 1);
  // ご意見・訂正でも同じ
  const m4 = memoryStore();
  const d4 = deps({ store: m4.store });
  const id4 = newRequestId();
  await handleContact({ ...correctionForm(), kind: 'correction', requestId: id4 }, d4);
  await handleContact({ ...correctionForm(), kind: 'correction', requestId: id4, correctUrl: 'https://example.com/new-catalog/' }, d4);
  check('19 訂正の連絡も、直した再送は別の受付', [m4.docs.size, [...m4.docs.values()][1].fields.correctUrl], [2, 'https://example.com/new-catalog/']);
}

/* 16. 送信失敗後の入力保持 — 画面側は結果が ok のときだけ入力を消す(ContactForms.tsx)。
      ここでは「失敗の結果に ok:true が紛れない」ことを全経路で確かめる */
{
  const failures = [fixed(400, {}), fixed(429, {}), fixed(500, 'x'), fixed(200, { ok: false }), fixed(200, 'not json'), fixed(204, '')];
  const results = await Promise.all(failures.map((f) => submitContact('feedback', newRequestId(), feedbackForm(), { fetchImpl: f })));
  check('16 失敗の応答はどれも ok:false', results.map((r) => r.ok), [false, false, false, false, false, false]);
}

/* 17. 本文や個人情報がログに残らない */
{
  logs.length = 0;
  const m = memoryStore();
  const secret = { ...advertiseForm(), company: '秘密商事', name: '秘密 花子', email: 'hanako@himitsu.example', phone: '090-1111-2222', message: 'ここだけの相談です' };
  await handleContact({ ...secret, kind: 'advertise', requestId: newRequestId() }, deps({ store: m.store, sendMail: async () => ({ ok: false, error: 'EAUTH' }) }));
  await handleContact({ ...secret, kind: 'advertise', requestId: newRequestId() }, deps());
  const all = logs.join('\n');
  check('17 ログは出ている', logs.length > 0, true);
  check('17 ログに個人情報・本文が無い', ['秘密商事', '秘密 花子', 'hanako', '090-1111-2222', 'ここだけ'].filter((s) => all.includes(s)), []);
}

/* 余分な欄・自動投稿 */
{
  const r = validateContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId(), admin: true, status: 'closed' });
  check('仕様に無い欄は捨てる', r.ok && Object.keys(r.data.fields), ['message']);
  const u = validateContact({ ...feedbackForm(), kind: 'feedback', requestId: newRequestId(), sourcePath: '/calc/condensation/?name=x#y' });
  check('送信元のパスはクエリを落とす', u.ok && u.data.sourcePath, '/calc/condensation/');
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
