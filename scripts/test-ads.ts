// 広告の掲載期間・出し分け・視認表示・集計の仕様のテスト。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-ads.ts
import { AD_SIDE_MIN_WIDTH, AD_SP_MAX_WIDTH, adRenderKey, deviceOf, firstLoadable, effectiveStatus, isLive, lintAds, matches, nextBoundary, pickAds, type Ad } from '../src/lib/ads.ts';
import { createImpression, createViewTimer, VIEWABLE_MS, type AdViewEvent } from '../src/lib/adView.ts';
import { AD_ARRIVAL_MS, AD_REF_MAX, AD_REF_TTL_MS, NAV_VIA_TTL_MS, actionVia, addAdRef, arrivalTokenOf, markAdRefUsed, pickAdRef, resolveVia, withArrivalToken, withoutAd } from '../src/lib/adAttribution.ts';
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

/* クリックの数え方:クリック率が 100% を超えない。視認前に押されただけの表示は率に入れない */
{
  const run = (steps: ('view' | 'click')[]) => {
    const n: Record<AdViewEvent, number> = { ad_viewable: 0, ad_click: 0, ad_viewed_click: 0, ad_early_click: 0 };
    const imp = createImpression((e) => n[e]++);
    for (const st of steps) (st === 'view' ? imp.viewable : imp.click)();
    return n;
  };
  check('視認 → クリック 3 回: 視認 1・クリックされた視認 1・延べ 3', run(['view', 'click', 'click', 'click']), { ad_viewable: 1, ad_click: 3, ad_viewed_click: 1, ad_early_click: 0 });
  check('視認だけ(押されない)', run(['view']), { ad_viewable: 1, ad_click: 0, ad_viewed_click: 0, ad_early_click: 0 });
  check('視認前に 2 回押して移動 → 率の分子にも分母にも入らない', run(['click', 'click']), { ad_viewable: 0, ad_click: 2, ad_viewed_click: 0, ad_early_click: 1 });
  // 2026-12-15 の再監査: 以前は「視認前に押し、あとで視認になっただけ」でも、クリックされた視認表示に数えていた
  check('視認前クリック → 視認 → 操作なし: 視認 1・クリックされた視認 0・視認前 1', run(['click', 'view']), { ad_viewable: 1, ad_click: 1, ad_viewed_click: 0, ad_early_click: 1 });
  check('視認前クリック → 視認 → 再クリック: 視認 1・クリックされた視認 1・視認前 1・延べ 2', run(['click', 'view', 'click']), { ad_viewable: 1, ad_click: 2, ad_viewed_click: 1, ad_early_click: 1 });
  check('視認表示の通知が重なっても 1 回', run(['view', 'view', 'click', 'view']), { ad_viewable: 1, ad_click: 1, ad_viewed_click: 1, ad_early_click: 0 });
  // どんな順番でも、クリックされた視認表示 ≦ 視認表示。クリックされた視認表示があるなら、視認のあとに必ずクリックがある
  let wrong = 0;
  for (let seed = 0; seed < 600; seed++) {
    let x = seed * 2654435761 + 1;
    const steps = Array.from({ length: (seed % 9) + 1 }, () => ((x = (x * 1103515245 + 12345) >>> 0) % 3 === 0 ? 'view' : 'click')) as ('view' | 'click')[];
    const n = run(steps);
    const firstView = steps.indexOf('view');
    const clickAfterView = firstView >= 0 && steps.slice(firstView + 1).includes('click');
    const clickBeforeView = (firstView < 0 ? steps : steps.slice(0, firstView)).includes('click');
    if (n.ad_viewed_click !== (clickAfterView ? 1 : 0) || n.ad_early_click !== (clickBeforeView ? 1 : 0) || n.ad_viewed_click > n.ad_viewable || n.ad_click !== steps.filter((x2) => x2 === 'click').length) wrong++;
  }
  check('600 通りの順番で、数え方の定義どおり', wrong, 0);
}

/* 製品ページへ来た経路:広告の成果と、広告と関係のない閲覧・広告に触れたあとの再訪を分ける。
   広告から着いたことは、広告のリンクに付けた 1 回かぎりの合い札(arrival)で確かめる(2026-12-15 (3) の再監査) */
{
  const T = 1_800_000_000_000;
  const MIN = 60_000;
  const b = { product: 'p-1', path: '/products/p-1/', adRef: null, navRef: null, referrer: '', host: 'yaneyuka.com', now: T, arrival: '' };
  const own = 'https://yaneyuka.com/exterior-wall/alc/';
  const K = 'k3f9a71x2';
  /** 押した広告の印(ago ミリ秒前に押した。合い札 K・未使用) */
  const ref = (ago = 12_000, more: Partial<{ used: boolean; n: string; product: string }> = {}) => ({ ad: 'ad-1', campaign: 'cp-1', product: 'p-1', t: T - ago, used: false, n: K, ...more });
  const via = (x: Partial<Parameters<typeof resolveVia>[0]>) => resolveVia({ ...b, ...x }).via;

  // 1・2. 広告のリンクから着いた
  check('① 広告を押して着いた(合い札が合う)→ 広告から', resolveVia({ ...b, adRef: ref(), arrival: K, referrer: own }), { via: 'ad', ad: 'ad-1', campaign: 'cp-1', adAt: T - 12_000 });
  check('② 中クリックで別のタブ(参照元なしでも、合い札が合えば)→ 広告から', via({ adRef: ref(1500), arrival: K }), 'ad');
  // 3〜6. 広告を押したが、移動をやめた(印は未使用のまま残る)。合い札の付いていない URL で来たものは広告の成果にしない
  check('③ 中断 → 10 秒後に URL を直接入力 → 広告の成果 0(広告に触れたあとの訪問)', via({ adRef: ref(10_000) }), 'post-ad');
  check('④ 中断 → 10 秒後にほかのサイトから → 広告の成果 0', via({ adRef: ref(10_000), referrer: 'https://www.other-site.example/' }), 'post-ad');
  check('⑤ 中断 → Google 検索から → 検索エンジン', resolveVia({ ...b, adRef: ref(10_000), referrer: 'https://www.google.com/' }), { via: 'search' });
  check('⑥ 中断 → サイト内検索から → サイト内検索', resolveVia({ ...b, adRef: ref(40_000), navRef: { path: '/products/p-1/', t: T - 3000 }, referrer: own }), { via: 'site-search' });
  check('中断 → サイト内のほかのリンクから同じ製品へ → 広告の成果 0', via({ adRef: ref(10_000), referrer: own }), 'post-ad');
  check('再監査の再現条件(未使用の印・10 秒後・navigate・参照元なし / ほかのサイト)は、どちらも ad にならない', [via({ adRef: ref(10_000), navType: 'navigate', referrer: '' }), via({ adRef: ref(10_000), navType: 'navigate', referrer: 'https://www.other-site.example/' })].includes('ad'), false);
  // 合い札の照合
  check('合い札が違う → 広告からにしない', via({ adRef: ref(), arrival: 'zzzzzzzz', referrer: own }), 'post-ad');
  check('印に合い札が無い(以前の版の印)→ 広告からにしない', via({ adRef: ref(12_000, { n: '' }), arrival: K, referrer: own }), 'post-ad');
  check('押していない(印が無い)のに、合い札の付いた URL で来た → 広告からにしない', via({ arrival: K, referrer: own }), 'internal');
  check('別の製品の広告の合い札は、この製品に使えない', via({ adRef: ref(12_000, { product: 'p-2' }), arrival: K, referrer: own }), 'internal');
  // 7. 同じ到着を 2 回使わない
  check('⑦ 使用済みの印: 同じ合い札の URL をもう一度開いても(写した URL・戻る)広告からにしない', [via({ adRef: ref(12_000, { used: true }), arrival: K, referrer: own }), via({ adRef: ref(12_000, { used: true }), arrival: K, navType: 'back_forward' })], ['post-ad', 'post-ad']);
  check('⑦ 再読み込み・戻る / 進む(URL から合い札は消えている)→ 重複の成果 0', [via({ adRef: ref(12_000, { used: true }), navType: 'reload', referrer: own }), via({ adRef: ref(12_000, { used: true }), navType: 'back_forward', referrer: own })], ['post-ad', 'post-ad']);
  check('広告のクリック 1 回につき、広告からの閲覧は 1 回', [via({ adRef: ref(), arrival: K }), via({ adRef: ref(12_000, { used: true }), arrival: K })], ['ad', 'post-ad']);
  // 10. 時間の境目
  check('⑩ 押してからちょうど 2 分で着いた → 広告 / 2 分 1 ミリ秒 → 広告の成果 0', [via({ adRef: ref(AD_ARRIVAL_MS), arrival: K }), via({ adRef: ref(AD_ARRIVAL_MS + 1), arrival: K })], ['ad', 'post-ad']);
  check('30 分を過ぎた印は、再訪の行にも入れない(広告と関係のない閲覧)', resolveVia({ ...b, adRef: ref(AD_REF_TTL_MS + 1), referrer: own }), { via: 'internal' });
  check('時刻が先の印(端末の時計のずれ・細工)は使わない', resolveVia({ ...b, adRef: ref(-1000), arrival: K }), { via: 'direct' });
  // 広告と関係のない閲覧
  check('検索エンジンから(広告は押していない)', resolveVia({ ...b, referrer: 'https://www.google.co.jp/' }), { via: 'search' });
  check('サイト内検索の結果から', resolveVia({ ...b, navRef: { path: '/products/p-1/', t: T - 3000 }, referrer: own }), { via: 'site-search' });
  check('サイト内のほかのページから / 参照元なし / ほかのサイトから', [via({ referrer: own }), via({}), via({ referrer: 'https://example.com/blog/' })], ['internal', 'direct', 'other']);
  check('サイト内検索の印は、開いた行き先のページでだけ使う・5 分まで', [via({ navRef: { path: '/exterior-wall/alc/', t: T - 3000 }, referrer: own }), via({ navRef: { path: '/products/p-1/', t: T - NAV_VIA_TTL_MS - 1 }, referrer: own })], ['internal', 'internal']);
  check('サイト内検索の結果に出ていた広告を押して着いた(合い札が合う)→ 広告から', via({ adRef: ref(2000), arrival: K, navRef: { path: '/products/p-1/', t: T - 60_000 }, referrer: own }), 'ad');

  // 合い札の読み書き
  check('リンクに合い札を付ける(# の後ろ。パスは変えない)', [withArrivalToken('/products/p-1/', K), withArrivalToken('/products/p-1/', '')], ['/products/p-1/#ad=' + K, '/products/p-1/']);
  check('URL から合い札を読む(形が違うものは読まない)', [arrivalTokenOf('#ad=' + K), arrivalTokenOf(''), arrivalTokenOf('#contact'), arrivalTokenOf('#ad=<script>'), arrivalTokenOf('#ad=' + 'a'.repeat(40))], [K, '', '', '', '']);

  // 資料を開いた時点の経路(ページを開いたときの経路を使い続けない)
  const clickAt = T;
  const view = resolveVia({ ...b, adRef: { ...ref(0), t: clickAt }, arrival: K, referrer: own, now: clickAt + 12_000 }); // 広告を押して 12 秒後に製品ページ
  const at = (sec: number) => actionVia(view, clickAt + sec * 1000).via;
  check('広告から 12 秒後に製品ページ、1900 秒後にカタログ → 広告の成果にしない', [view.via, at(1900)], ['ad', 'post-ad']);
  check('⑩ 資料の期限: 29 分 59 秒 = 広告 / ちょうど 30 分 = 広告 / 30 分 1 秒 = 対象外', [at(29 * 60 + 59), at(30 * 60), at(30 * 60 + 1)], ['ad', 'ad', 'post-ad']);
  check('期限後の操作にも、どの広告に触れたかは残す(別の行で報告するため)', actionVia(view, clickAt + 40 * MIN), { via: 'post-ad', ad: 'ad-1', campaign: 'cp-1', adAt: clickAt });
  check('検索から来たページでの資料は、いつ開いても検索', actionVia({ via: 'search' }, T + 90 * MIN), { via: 'search' });
  check('経路は決まった値だけが集計に通る', [cleanParams({ via: 'ad' }), cleanParams({ via: 'post-ad' }), cleanParams({ via: 'taro@example.jp' })], [{ via: 'ad' }, { via: 'post-ad' }, {}]);
  check('集計のキーに経路と企画が入る(合い札は入らない)', counterKey('product_view', { product: 'p-1', via: 'ad', ad: 'ad-1', campaign: 'cp-1' }), 'product_view|ad=ad-1|campaign=cp-1|product=p-1|via=ad');
  check('合い札は集計に送れない(決まった項目ではない)', cleanParams({ via: 'ad', n: K, arrival: K } as never), { via: 'ad' });

  // 8. 複数のタブ・複数の製品: 印は製品ごとに持ち、合い札も別
  let refs = addAdRef([], { ad: 'ad-1', campaign: 'cp-1', product: 'p-1', t: T - 5000, used: false, n: 'tok1aaaa' }, T);
  refs = addAdRef(refs, { ad: 'ad-2', campaign: 'cp-2', product: 'p-2', t: T - 2000, used: false, n: 'tok2bbbb' }, T);
  check('⑧ 2 つの製品の広告を続けて押しても、先の印が消えない', refs.map((r) => r.product), ['p-1', 'p-2']);
  const open = (p: string, arrival: string) => resolveVia({ ...b, product: p, path: `/products/${p}/`, adRef: refs.find((r) => r.product === p) ?? null, arrival, referrer: own });
  check('⑧ それぞれの製品ページが、それぞれの広告の成果になる', [open('p-1', 'tok1aaaa').ad, open('p-2', 'tok2bbbb').ad], ['ad-1', 'ad-2']);
  check('⑧ 合い札を取り違えたら(p-1 のページに p-2 の合い札)広告からにしない', [open('p-1', 'tok2bbbb').via, open('p-2', 'tok1aaaa').via], ['post-ad', 'post-ad']);
  check('同じ製品の広告をもう一度押したら、記録が 1 件増える(前のクリックの記録は残す)', addAdRef(refs, { ad: 'ad-9', campaign: 'cp-1', product: 'p-1', t: T, used: false, n: 'tok9cccc' }, T).map((r) => `${r.product}:${r.ad}:${r.n}`), ['p-1:ad-1:tok1aaaa', 'p-2:ad-2:tok2bbbb', 'p-1:ad-9:tok9cccc']);
  check('期限切れの印は足すときに捨てる。最大 12 件', [addAdRef([{ ad: 'old', campaign: 'c', product: 'p-0', t: T - AD_REF_TTL_MS - 1 }], ref(0), T).length, Array.from({ length: 12 }, (_, i) => i).reduce((l, i) => addAdRef(l, { ad: 'a', campaign: 'c', product: `q-${i}`, t: T }, T), [] as ReturnType<typeof addAdRef>).length], [1, AD_REF_MAX]);

  // 2026-12-15 (4) の再監査: 同じ製品の広告を続けて押す(記録はクリックごと)
  {
    const c1 = { ad: 'ad-1', campaign: 'cp-1', product: 'p-1', t: T - 3000, used: false, n: 'first111' };
    const c2 = { ad: 'ad-1', campaign: 'cp-1', product: 'p-1', t: T - 2000, used: false, n: 'second22' };
    let two = addAdRef(addAdRef([], c1, T), c2, T);
    check('同じ製品を 2 回押すと、記録は 2 件(最初の記録を消さない)', two.map((r) => r.n), ['first111', 'second22']);
    const arrive = (list: typeof two, arrival: string) => resolveVia({ ...b, adRef: pickAdRef(list, 'p-1', arrival), arrival, referrer: own }).via;
    // 1 回目 → 2 回目の順に着く
    check('1 回目の合い札で着く → 広告から', arrive(two, 'first111'), 'ad');
    let after = markAdRefUsed(two, 'p-1', 'first111');
    check('使用済みにするのは、合った 1 件だけ', after.map((r) => [r.n, r.used]), [['first111', true], ['second22', false]]);
    check('続けて 2 回目の合い札で着く → これも広告から(クリック 2 回・閲覧 2 回)', arrive(after, 'second22'), 'ad');
    // 逆の順
    after = markAdRefUsed(two, 'p-1', 'second22');
    check('逆順: 2 回目が先に着き、あとから 1 回目が着いても、どちらも広告から', [arrive(two, 'second22'), arrive(after, 'first111')], ['ad', 'ad']);
    // 同じ合い札を 2 回
    after = markAdRefUsed(two, 'p-1', 'first111');
    check('同じ合い札を 2 回使っても、広告の成果は 1 回(同じ製品に未使用の別の記録があっても、それを流用しない)', [arrive(two, 'first111'), arrive(after, 'first111')], ['ad', 'post-ad']);
    check('合い札の無い URL で来たとき、未使用の記録が残っていても広告からにしない', arrive(two, ''), 'post-ad');
    // 別の広告・別の企画から同じ製品へ
    const other = { ad: 'ad-7', campaign: 'cp-9', product: 'p-1', t: T - 1000, used: false, n: 'third333' };
    const three = addAdRef(two, other, T);
    check('同じ製品を別の広告・別の企画から開く → それぞれの広告・企画の成果になる', [resolveVia({ ...b, adRef: pickAdRef(three, 'p-1', 'first111'), arrival: 'first111' }), resolveVia({ ...b, adRef: pickAdRef(three, 'p-1', 'third333'), arrival: 'third333' })].map((x) => [x.via, x.ad, x.campaign].join('/')), ['ad/ad-1/cp-1', 'ad/ad-7/cp-9']);
    // 同じリンクを続けて押した(合い札が同じ)→ 記録は 1 件
    check('同じ合い札で 2 回記録しても 1 件(新しい時刻に置き換え)', addAdRef(two, { ...c2, t: T }, T).map((r) => [r.n, r.t === T]), [['first111', false], ['second22', true]]);
    // 違う製品と混ざっても干渉しない
    const mixed = addAdRef(three, { ad: 'ad-2', campaign: 'cp-2', product: 'p-2', t: T - 500, used: false, n: 'p2token1' }, T);
    check('違う製品の記録と混ざっても、製品と合い札の両方が合うものだけを使う', [pickAdRef(mixed, 'p-2', 'first111')?.n, pickAdRef(mixed, 'p-1', 'p2token1')?.n, pickAdRef(mixed, 'p-2', 'p2token1')?.n], ['p2token1', 'third333', 'p2token1']);
    check('違う製品の合い札では広告からにならない', resolveVia({ ...b, product: 'p-2', path: '/products/p-2/', adRef: pickAdRef(mixed, 'p-2', 'first111'), arrival: 'first111', referrer: own }).via, 'post-ad');
    // 上限と期限
    const many = Array.from({ length: 20 }, (_, i) => i).reduce((l, i) => addAdRef(l, { ad: 'a', campaign: 'c', product: 'p-1', t: T - i, n: 'tok' + String(i).padStart(5, '0') }, T), [] as ReturnType<typeof addAdRef>);
    check('同じ製品を何度押しても、記録は上限まで(古いものから捨てる)', [many.length, many[many.length - 1].n], [AD_REF_MAX, 'tok00019']);
    check('30 分を過ぎた記録は、足すときに捨てる', addAdRef([{ ...c1, t: T - AD_REF_TTL_MS - 1 }], c2, T).map((r) => r.n), ['second22']);
    // 複数回押したあとに拒否 → 再同意: 記録は全部消えているので、どの合い札でも広告からにならない
    check('拒否で記録を全部捨てたあとは、どの合い札で来ても広告の成果にならない', ['first111', 'second22', 'third333'].map((n) => resolveVia({ ...b, adRef: pickAdRef([], 'p-1', n), arrival: n, referrer: own }).via), ['internal', 'internal', 'internal']);
  }

  // 9. 拒否 → 同じページのまま再同意: 拒否の前の広告の接触を引き継がない
  const fallback = resolveVia({ ...b, adRef: null, referrer: own }).via;
  const afterDeny = withoutAd(view, fallback);
  check('⑨ 拒否したら、開いたときの「広告から」の判定を外す', [view.via, afterDeny], ['ad', { via: 'internal' }]);
  check('⑨ 再同意のあとで開いた資料は、広告の成果にも再訪にもならない', actionVia(afterDeny, T + 60_000), { via: 'internal' });
  check('再訪(post-ad)の判定も外す。検索から来た判定はそのまま', [withoutAd({ via: 'post-ad', ad: 'ad-1', campaign: 'cp-1', adAt: T }, 'direct'), withoutAd({ via: 'search' }, 'direct')], [{ via: 'direct' }, { via: 'search' }]);
}

/* 端末別の配信・掲載期間またぎ(2026-12-15 (2) の再監査) */
{
  // 端末別の配信
  const pcOnly: Ad = { ...base, id: 'pc-only', devices: ['pc'] };
  const spOnly: Ad = { ...base, id: 'sp-only', devices: ['sp'] };
  const both: Ad = { ...base, id: 'both', devices: ['pc', 'sp'], priority: -1 };
  const at = new Date(Date.parse(base.startAt) + 1000);
  const ctx = { slot: base.slots[0], category: base.categories[0], subcategory: base.subcategories[0] };
  const ids = (device: 'pc' | 'sp') => pickAds([pcOnly, spOnly, both], { ...ctx, device }, at, 5).map((a) => a.id);
  check('PC 限定の広告は、スマートフォンでは選ばれない', ids('sp'), ['sp-only', 'both']);
  check('スマートフォン限定の広告は、PC では選ばれない', ids('pc'), ['pc-only', 'both']);
  check('端末の境目: 767px までスマートフォン、768px から PC', [deviceOf(360), deviceOf(AD_SP_MAX_WIDTH), deviceOf(AD_SP_MAX_WIDTH + 1), deviceOf(1280), deviceOf(1920)], ['sp', 'sp', 'pc', 'pc', 'pc']);
  check('端末の区分と、協賛枠が表の横に出る幅(1366px)は別の値', [AD_SP_MAX_WIDTH, AD_SIDE_MIN_WIDTH, deviceOf(AD_SIDE_MIN_WIDTH - 1)], [767, 1366, 'pc']);

  // 画像の読み込みに失敗した原稿(2026-12-15 (4) の再監査: 前の広告の「失敗」が、替わった広告に引き継がれていた)
  const kPc = adRenderKey(pcOnly, 'sidebar');
  check('原稿の単位は、広告 ID・枠・原稿 ID・画像', [kPc, adRenderKey({ ...pcOnly, image: '/y.jpg' }, 'sidebar') === kPc, adRenderKey({ ...pcOnly, creativeId: 'cr-2' }, 'sidebar') === kPc, adRenderKey(pcOnly, 'tool') === kPc, adRenderKey(spOnly, 'sidebar') === kPc], ['pc-only|sidebar|cr-1|/x.jpg', false, false, false, false]);
  check('PC 用の画像が失敗 → スマートフォン用の広告は別の原稿なので出る', firstLoadable([spOnly, both], 'sidebar', new Set([kPc]))?.id, 'sp-only');
  check('スマートフォン用が失敗 → PC 用は出る', firstLoadable([pcOnly, both], 'sidebar', new Set([adRenderKey(spOnly, 'sidebar')]))?.id, 'pc-only');
  check('失敗した原稿は出さず、次の候補を出す', firstLoadable([pcOnly, both], 'sidebar', new Set([kPc]))?.id, 'both');
  check('候補が全部失敗 → 何も出さない(枠は掲載の案内に替える)', firstLoadable([pcOnly], 'sidebar', new Set([kPc])), null);
  check('画像を差し替えた原稿は、前の失敗を引き継がない', firstLoadable([{ ...pcOnly, image: '/new.jpg' }], 'sidebar', new Set([kPc]))?.id, 'pc-only');
  check('別の枠での失敗は、この枠に持ち込まない', firstLoadable([pcOnly], 'sidebar', new Set([adRenderKey(pcOnly, 'tool')]))?.id, 'pc-only');

  // ページを開いたまま掲載期間をまたぐ
  const start = Date.parse('2027-01-10T00:00:00+09:00');
  const end = Date.parse('2027-02-10T00:00:00+09:00');
  const w: Ad = { ...base, id: 'window', startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() };
  const live = (t: number) => pickAds([w], { ...ctx, device: 'pc' }, new Date(t), 1).length;
  check('開始の 1 ミリ秒前は出ない・開始の時刻から出る・終了の 1 ミリ秒前まで出る・終了の時刻から出ない', [live(start - 1), live(start), live(end - 1), live(end)], [0, 1, 1, 0]);
  check('次に状態が変わる時刻: 開始前 → 開始 / 掲載中 → 終了 / 終了後 → なし', [nextBoundary([w], new Date(start - 5000)), nextBoundary([w], new Date(start)), nextBoundary([w], new Date(end))], [start, end, null]);
  check('停止中・掲載見本の広告の期間は、選び直しの時刻に使わない', [nextBoundary([{ ...w, status: 'paused' }], new Date(start - 1)), nextBoundary([{ ...w, sample: true }], new Date(start - 1))], [null, null]);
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
