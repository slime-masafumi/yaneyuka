// 広告の掲載期間・出し分け・視認表示・集計の仕様のテスト。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-ads.ts
import { effectiveStatus, isLive, lintAds, matches, pickAds, type Ad } from '../src/lib/ads.ts';
import { createViewTimer, VIEWABLE_MS } from '../src/lib/adView.ts';
import { cleanParams, counterKey, isTrackEvent, isUntrackedPath, parseCounterKey, screenIdOf } from '../src/lib/trackSpec.ts';
import { ADS } from '../src/data/ads.ts';
import { SAMPLE_ADS } from '../src/data/adSamples.ts';
import { PLANS } from '../src/data/advertisePlans.ts';
import { PRODUCTS, SAMPLE_PRODUCTS } from '../src/data/products.ts';
import { lintRelated, relatedForTool } from '../src/lib/relatedLinks.ts';

let bad = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};

const base: Ad = {
  id: 'ad-1', advertiserId: 'adv-1', campaignId: 'cp-1', productId: '', creativeId: 'cr-1', slots: ['sidebar', 'tool'],
  company: 'テスト社', productName: '製品', title: '題', description: '説明', image: '/x.jpg', imageAlt: '写真', imageWidth: 1200, imageHeight: 800,
  href: '/products/x/', linkKind: 'detail', categories: ['exterior-wall'], subcategories: ['alc'], tools: [], posts: [],
  startAt: '2027-01-10T00:00:00+09:00', endAt: '2027-02-09T00:00:00+09:00', status: 'active', priority: 0, devices: ['pc', 'sp'], verifiedAt: '2027-01-05',
};
const at = (s: string) => new Date(s);

/* 掲載期間 */
check('開始の 1 秒前は出ない', isLive(base, at('2027-01-09T23:59:59+09:00')), false);
check('開始の時刻から出る', isLive(base, at('2027-01-10T00:00:00+09:00')), true);
check('期間の中', isLive(base, at('2027-01-20T12:00:00+09:00')), true);
check('終了の 1 秒前まで出る', isLive(base, at('2027-02-08T23:59:59+09:00')), true);
check('終了の時刻で出なくなる', isLive(base, at('2027-02-09T00:00:00+09:00')), false);
for (const status of ['draft', 'preview', 'scheduled', 'paused', 'expired'] as const) check(`状態 ${status} は期間内でも出ない`, isLive({ ...base, status }, at('2027-01-20T00:00:00+09:00')), false);
check('掲載見本は本番の枠に出ない', isLive({ ...base, sample: true }, at('2027-01-20T00:00:00+09:00')), false);
check('日付が読めない広告は出ない', isLive({ ...base, endAt: 'あとで' }, at('2027-01-20T00:00:00+09:00')), false);
check('期間から見た状態', [effectiveStatus(base, at('2027-01-01T00:00:00+09:00')), effectiveStatus(base, at('2027-01-20T00:00:00+09:00')), effectiveStatus(base, at('2027-03-01T00:00:00+09:00')), effectiveStatus({ ...base, status: 'paused' }, at('2027-01-20T00:00:00+09:00'))], ['scheduled', 'active', 'expired', 'paused']);

/* 出し分け */
const NOW = at('2027-01-20T00:00:00+09:00');
check('枠と分類と小分類が合えば出る', pickAds([base], { slot: 'sidebar', category: 'exterior-wall', subcategory: 'alc' }, NOW).length, 1);
check('小分類が違えば出ない', pickAds([base], { slot: 'sidebar', category: 'exterior-wall', subcategory: 'ecp' }, NOW).length, 0);
check('分類が違えば出ない', pickAds([base], { slot: 'sidebar', category: 'roof', subcategory: 'alc' }, NOW).length, 0);
check('枠が違えば出ない', pickAds([base], { slot: 'article', category: 'exterior-wall', subcategory: 'alc' }, NOW).length, 0);
check('条件が 1 つも無い広告はどこにも出ない', matches({ ...base, categories: [], subcategories: [] }, { slot: 'sidebar', category: 'roof' }), false);
check('設計ツールの条件', pickAds([{ ...base, categories: [], subcategories: [], tools: ['condensation'] }], { slot: 'tool', tool: 'condensation' }, NOW).length, 1);
check('建材とツールの条件を両方持つ広告は、建材ページにもツールにも出る', [pickAds([{ ...base, tools: ['condensation'] }], { slot: 'sidebar', category: 'exterior-wall', subcategory: 'alc' }, NOW).length, pickAds([{ ...base, tools: ['condensation'] }], { slot: 'tool', tool: 'condensation' }, NOW).length], [1, 1]);
check('ツールの条件が無い広告は、ツールの枠に出ない', pickAds([base], { slot: 'tool', tool: 'condensation' }, NOW).length, 0);
check('ほかの設計ツールには出ない', pickAds([{ ...base, categories: [], subcategories: [], tools: ['condensation'] }], { slot: 'tool', tool: 'glass-thickness' }, NOW).length, 0);
check('スマホだけの広告は PC に出ない', pickAds([{ ...base, devices: ['sp'] }], { slot: 'sidebar', category: 'exterior-wall', subcategory: 'alc', device: 'pc' }, NOW).length, 0);
const three = [{ ...base, id: 'b', priority: 1 }, { ...base, id: 'c', priority: 5 }, { ...base, id: 'a', priority: 1 }];
const order = () => pickAds(three, { slot: 'sidebar', category: 'exterior-wall', subcategory: 'alc' }, NOW, 3).map((a) => a.id);
check('並びは優先度 → ID。開くたびに変わらない', [order(), order()], [['c', 'a', 'b'], ['c', 'a', 'b']]);
check('1 枠に 1 本', pickAds(three, { slot: 'sidebar', category: 'exterior-wall', subcategory: 'alc' }, NOW).map((a) => a.id), ['c']);

/* データの検査 */
check('本番の広告データに誤りが無い', lintAds(ADS), []);
check('掲載見本のデータに誤りが無い', lintAds(SAMPLE_ADS), []);
check('掲載見本は全部 sample の印つき', SAMPLE_ADS.every((a) => a.sample && a.status !== 'active'), true);
check('本番の広告に見本が混ざっていない', ADS.filter((a) => a.sample).length, 0);
check('誤ったデータを見つける', lintAds([{ ...base, id: 'AD 1', company: ' ', imageAlt: '', startAt: '2027-03-01T00:00:00+09:00', href: 'http://x', slots: [] }]).length, 6);
check('本番の製品に見本が混ざっていない', [PRODUCTS.filter((p) => p.sample).length, SAMPLE_PRODUCTS.every((p) => p.sample)], [0, true]);
check('料金は確定するまで公開しない(null = 個別にお見積り)', PLANS.filter((p) => p.paid && p.price !== null).map((p) => p.id), []);

/* 視認表示: 面積 50% 以上・前面のタブ・連続 1 秒・1 回だけ */
function clock() {
  let now = 0;
  let seq = 0;
  const jobs = new Map<number, { at: number; fn: () => void }>();
  return {
    timers: { set: (fn: () => void, ms: number) => { jobs.set(++seq, { at: now + ms, fn }); return seq; }, clear: (id: unknown) => { jobs.delete(id as number); } },
    tick(ms: number) {
      now += ms;
      for (const [id, j] of [...jobs]) if (j.at <= now) { jobs.delete(id); j.fn(); }
    },
  };
}
{
  const c = clock();
  let n = 0;
  const t = createViewTimer(() => n++, c.timers);
  t.update(0.6, true);
  c.tick(VIEWABLE_MS - 1);
  check('1 秒に足りなければ数えない', n, 0);
  c.tick(1);
  check('50% 以上が 1 秒見えたら 1 回', n, 1);
  t.update(0, true);
  t.update(1, true);
  c.tick(5000);
  check('同じ表示では 2 回数えない', n, 1);
}
{
  const c = clock();
  let n = 0;
  const t = createViewTimer(() => n++, c.timers);
  t.update(0.49, true);
  c.tick(3000);
  check('49% では数えない', n, 0);
  t.update(0.8, false);
  c.tick(3000);
  check('背面のタブでは数えない', n, 0);
  t.update(0.8, true);
  c.tick(600);
  t.update(0.2, true); // 途中で隠れた
  c.tick(600);
  check('途中で隠れたら数え直す(合計 1.2 秒でも連続でなければ数えない)', n, 0);
  t.update(0.8, true);
  c.tick(600);
  t.update(0.8, false); // タブを切り替えた
  c.tick(600);
  check('途中でタブを離れたら数えない', n, 0);
  t.update(0.8, true);
  c.tick(1000);
  check('戻ってきて連続 1 秒で数える', n, 1);
}

/* 集計に入れてよい値(個人情報・自由入力は通らない) */
check('ID の形だけを通す', cleanParams({ ad: 'ad-1', slot: 'sidebar', maker: 'm-1a2b3c4', category: 'exterior-wall', sub: 'alc', resource: 'catalog' }), { category: 'exterior-wall', sub: 'alc', maker: 'm-1a2b3c4', ad: 'ad-1', slot: 'sidebar', resource: 'catalog' });
check('氏名・メール・電話・物件名・本文・検索語は落ちる', cleanParams({ name: '山田 太郎', email: 'a@b.jp', phone: '03-1234-5678', project: 'A 邸新築工事', message: '相談', q: '旭化成建材', maker: '旭化成建材', sub: '金属屋根', screen: '/?name=山田', term: '旭化成建材' }), {});
check('メールアドレスの形は ID として通らない', cleanParams({ ad: 'taro@example.jp', campaign: 'a b', creative: 'A-1' }), {});
check('資料の種類・検索語の種類は決まった値だけ', cleanParams({ resource: 'password', term: 'maker', from: 'calc' }), { resource: undefined, from: 'calc', term: 'maker' });
check('知らない出来事は受け付けない', [isTrackEvent('ad_click'), isTrackEvent('ad_click; drop'), isTrackEvent('user_email')], [true, false, false]);
check('集計のキーは往復できる', parseCounterKey(counterKey('ad_click', { ad: 'ad-1', slot: 'sidebar', resource: 'catalog' })), { event: 'ad_click', params: { ad: 'ad-1', slot: 'sidebar', resource: 'catalog' } });

/* 同じ機能は同じ画面 ID */
check('トップから開いた結露検討と単体ページは同じ ID', [screenIdOf('/', '?m=design-tools&c=detail-design&s=condensation'), screenIdOf('/calc/condensation/')], ['tool:condensation', 'tool:condensation']);
check('ホーム・建材・記事・製品', [screenIdOf('/'), screenIdOf('/exterior-wall/alc/'), screenIdOf('/lookup/post/7/'), screenIdOf('/products/sample-alc-panel/')], ['home', '/exterior-wall/alc', 'post:7', 'product:sample-alc-panel']);
check('URL に紛れた文字は画面 ID にならない', [screenIdOf('/', '?m=<script>'), screenIdOf('/案件/山田邸/')], ['home', 'other']);
check('各アプリの法的文書・サポートは数えない', ['/fx-signal-privacy-policy/', '/support/', '/measurebox-terms/', '/dayline-app-privacy-policy-en/', '/world-folkbook-support/', '/app-config/x.json'].map(isUntrackedPath), [true, true, true, true, true, true]);
check('サイト本体のページは数える', ['/', '/exterior-wall/alc/', '/advertise/', '/privacy/', '/calc/condensation/'].map(isUntrackedPath), [false, false, false, false, false]);

/* ツール → 建材のつながり */
check('関連の設定に誤りが無い', lintRelated(), []);
check('結露検討 → 早見表と建材(3〜5 件)', [relatedForTool('condensation').length >= 3 && relatedForTool('condensation').length <= 5, relatedForTool('condensation').some((l) => l.kind === 'material'), relatedForTool('condensation').some((l) => l.kind === 'table')], [true, true, true]);
check('関係の薄いツールには出さない', relatedForTool('fire-equipment'), []);

/* ブラウザ側の送信(src/lib/track.ts):重複・除外 */
{
  const store = new Map<string, string>([['yy-track-debug', '1']]);
  const sink: { e: string; p: Record<string, string> }[] = [];
  const g = globalThis as Record<string, unknown>;
  const loc = { pathname: '/exterior-wall/alc/', search: '', hostname: 'localhost' };
  g.window = { __yyTrack: sink, addEventListener() {} };
  g.location = loc;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  g.document = { addEventListener() {}, visibilityState: 'visible' };
  Object.defineProperty(g, 'navigator', { value: {}, configurable: true });
  const { track } = await import('../src/lib/track.ts');
  const flushNow = () => { for (let i = 0; i < 25; i++) track('maker_compare', { maker: 'm-0000000' }); }; // 20 件たまると送る
  const p = { ad: 'ad-1', slot: 'sidebar', creative: 'cr-1' };
  track('ad_impression', p, { once: true });
  track('ad_impression', p, { once: true }); // 再描画
  track('ad_viewable', p, { once: true });
  track('ad_viewable', p, { once: true });
  track('ad_click', p);
  flushNow();
  const n = (e: string) => sink.filter((x) => x.e === e).length;
  check('同じ表示・同じ枠・同じ原稿の表示は 1 回', [n('ad_impression'), n('ad_viewable'), n('ad_click')], [1, 1, 1]);
  check('画面 ID が付く', sink.find((x) => x.e === 'ad_click')?.p.screen, '/exterior-wall/alc');
  loc.pathname = '/roof/metal-roof/';
  track('ad_impression', p, { once: true });
  flushNow();
  check('別のページ表示では改めて 1 回', n('ad_impression'), 2);
  const before = sink.length;
  store.set('consent:v1', JSON.stringify({ status: 'deny' }));
  track('ad_click', p);
  flushNow();
  check('クッキーの案内で「拒否」を選んだ人のぶんは送らない', sink.length, before);
  store.delete('consent:v1');
  store.set('yy-visit-skip', '1');
  track('ad_click', p);
  flushNow();
  check('管理者として一度ログインした端末は数えない', sink.length, before);
  store.delete('yy-visit-skip');
  loc.pathname = '/fx-signal-privacy-policy/';
  track('ad_click', p);
  flushNow();
  check('各アプリの法的文書のページでは数えない', sink.length, before);
  loc.pathname = '/advertise/';
  track('advertise_view', { email: 'a@b.jp', name: '山田' } as never);
  flushNow();
  check('個人情報を渡しても送られない', JSON.stringify(sink).includes('a@b.jp') || JSON.stringify(sink).includes('山田'), false);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
