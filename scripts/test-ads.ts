// 広告の掲載期間・出し分け・視認表示・集計の仕様のテスト。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-ads.ts
import { effectiveStatus, isLive, lintAds, matches, pickAds, type Ad } from '../src/lib/ads.ts';
import { createImpression, createViewTimer, VIEWABLE_MS, type AdViewEvent } from '../src/lib/adView.ts';
import { AD_REF_TTL_MS, NAV_VIA_TTL_MS, resolveVia } from '../src/lib/adAttribution.ts';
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

/* クリックの数え方:クリック率が 100% を超えない(2026-12-14 の追加レビュー。以前は視認表示 1 回・クリック延べで割っていた) */
{
  const run = (steps: ('view' | 'click')[]) => {
    const n: Record<AdViewEvent, number> = { ad_viewable: 0, ad_click: 0, ad_viewed_click: 0, ad_early_click: 0 };
    const imp = createImpression((e) => n[e]++);
    for (const st of steps) (st === 'view' ? imp.viewable : imp.click)();
    return n;
  };
  check('視認表示のあと 3 回押す → 視認表示 1・クリックされた視認表示 1・延べ 3', run(['view', 'click', 'click', 'click']), { ad_viewable: 1, ad_click: 3, ad_viewed_click: 1, ad_early_click: 0 });
  check('視認表示だけ(押されない)', run(['view']), { ad_viewable: 1, ad_click: 0, ad_viewed_click: 0, ad_early_click: 0 });
  check('視認前に 2 回押して移動 → 率の分子にも分母にも入らない', run(['click', 'click']), { ad_viewable: 0, ad_click: 2, ad_viewed_click: 0, ad_early_click: 1 });
  check('視認前に押し、あとで視認表示になった → 視認前 1、クリックされた視認表示 1', run(['click', 'view', 'click']), { ad_viewable: 1, ad_click: 2, ad_viewed_click: 1, ad_early_click: 1 });
  check('視認表示の通知が重なっても 1 回', run(['view', 'view', 'click', 'view']), { ad_viewable: 1, ad_click: 1, ad_viewed_click: 1, ad_early_click: 0 });
  // どんな順番でも、クリックされた視認表示 ≦ 視認表示(= クリック率は 100% 以下)
  let over = 0;
  for (let seed = 0; seed < 400; seed++) {
    let x = seed * 2654435761 + 1;
    const steps = Array.from({ length: (seed % 9) + 1 }, () => ((x = (x * 1103515245 + 12345) >>> 0) % 3 === 0 ? 'view' : 'click')) as ('view' | 'click')[];
    const n = run(steps);
    if (n.ad_viewed_click > n.ad_viewable || n.ad_viewable > 1 || n.ad_viewed_click > 1 || n.ad_early_click > 1) over++;
  }
  check('400 通りの順番で、クリックされた視認表示が視認表示を超えない', over, 0);
}

/* 製品ページへ来た経路:広告の成果と、広告と関係のない閲覧を分ける */
{
  const T = 1_800_000_000_000;
  const base = { product: 'p-1', path: '/products/p-1/', adRef: null, navRef: null, referrer: '', host: 'yaneyuka.com', now: T };
  const ad = { ad: 'ad-1', campaign: 'cp-1', product: 'p-1', t: T - 60_000 };
  check('広告を押して来た', resolveVia({ ...base, adRef: ad, referrer: 'https://yaneyuka.com/exterior-wall/alc/' }), { via: 'ad', ad: 'ad-1', campaign: 'cp-1' });
  check('検索エンジンから(広告は押していない)', resolveVia({ ...base, referrer: 'https://www.google.co.jp/' }), { via: 'search' });
  check('Yahoo から', resolveVia({ ...base, referrer: 'https://search.yahoo.co.jp/search?p=x' }).via, 'search');
  check('サイト内検索の結果から', resolveVia({ ...base, navRef: { path: '/products/p-1/', t: T - 3000 }, referrer: 'https://yaneyuka.com/' }), { via: 'site-search' });
  check('サイト内のほかのページから', resolveVia({ ...base, referrer: 'https://yaneyuka.com/exterior-wall/alc/' }), { via: 'internal' });
  check('参照元なし(ブックマーク・URL を直接)', resolveVia(base), { via: 'direct' });
  check('ほかのサイトから', resolveVia({ ...base, referrer: 'https://example.com/blog/' }), { via: 'other' });
  check('別の製品の広告を押したあとで、この製品を検索から開いた → 広告経由にしない', resolveVia({ ...base, adRef: { ...ad, product: 'p-2' }, referrer: 'https://www.google.com/' }), { via: 'search' });
  check('広告を押してから 30 分を過ぎた → 広告経由にしない', resolveVia({ ...base, adRef: { ...ad, t: T - AD_REF_TTL_MS - 1 }, referrer: 'https://yaneyuka.com/' }), { via: 'internal' });
  check('時刻が先の印(端末の時計のずれ・細工)は使わない', resolveVia({ ...base, adRef: { ...ad, t: T + 1000 } }), { via: 'direct' });
  check('サイト内検索の印は、開いた行き先のページでだけ使う', resolveVia({ ...base, navRef: { path: '/exterior-wall/alc/', t: T - 3000 }, referrer: 'https://yaneyuka.com/exterior-wall/alc/' }), { via: 'internal' });
  check('サイト内検索の印は 5 分まで', resolveVia({ ...base, navRef: { path: '/products/p-1/', t: T - NAV_VIA_TTL_MS - 1 }, referrer: 'https://yaneyuka.com/' }), { via: 'internal' });
  check('経路は決まった値だけが集計に通る', [cleanParams({ via: 'ad' }), cleanParams({ via: 'taro@example.jp' })], [{ via: 'ad' }, {}]);
  check('集計のキーに経路と企画が入る', counterKey('product_view', { product: 'p-1', via: 'ad', ad: 'ad-1', campaign: 'cp-1' }), 'product_view|ad=ad-1|campaign=cp-1|product=p-1|via=ad');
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
  const listeners: Record<string, (() => void)[]> = {};
  g.window = { __yyTrack: sink, addEventListener(type: string, fn: () => void) { (listeners[type] ||= []).push(fn); } };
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
  // 拒否する前にためた出来事は、拒否した瞬間に捨てる(2026-12-14 の追加レビュー。以前は拒否後の送信に残っていた)
  loc.pathname = '/exterior-wall/alc/';
  const at = sink.length;
  track('ad_impression', { ad: 'ad-9', slot: 'sidebar', creative: 'cr-9' });
  track('ad_viewable', { ad: 'ad-9', slot: 'sidebar', creative: 'cr-9' });
  store.set('consent:v1', JSON.stringify({ status: 'deny' })); // 「拒否する」を押した
  listeners['yy-consent']?.forEach((fn) => fn());
  store.delete('consent:v1'); // (確認のため)あとで同意に戻しても、捨てたものは戻らない
  flushNow();
  check('拒否の前にためた広告の表示は、拒否後に送られない', sink.slice(at).filter((x) => x.p.ad === 'ad-9').length, 0);
  // 拒否の合図(イベント)が届かなくても、送る直前の確認で止まる
  const at2 = sink.length;
  track('ad_impression', { ad: 'ad-8', slot: 'sidebar', creative: 'cr-8' });
  store.set('consent:v1', JSON.stringify({ status: 'deny' })); // 別のタブで拒否された
  for (const fn of listeners.pagehide ?? []) fn(); // ページを離れるときの送信
  store.delete('consent:v1');
  flushNow();
  check('送る直前にも拒否を確かめる(別のタブでの拒否)', sink.slice(at2).filter((x) => x.p.ad === 'ad-8').length, 0);
  loc.pathname = '/advertise/';
  track('advertise_view', { email: 'a@b.jp', name: '山田' } as never);
  flushNow();
  check('個人情報を渡しても送られない', JSON.stringify(sink).includes('a@b.jp') || JSON.stringify(sink).includes('山田'), false);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
