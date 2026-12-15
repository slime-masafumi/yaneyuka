// 分類別の利用実績の集計(src/lib/usageReport.ts)を確かめる。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-usage-report.ts
//
// ⚠️ 記録の形を手で書かない。/api/track と同じ処理(src/lib/trackTally.ts の tally)に出来事を通して、保存される形(ev と by)を作る。
//    2026-12-15: 手で書いた「by に広告案内の記録がある」データで通していて、実際の記録(ev にしか無い)では全部 0 になる不具合を見逃した。
// API → エミュレーターへの保存 → コマンドの出力までの通しは scripts/test-usage-e2e.mjs。
import { buildUsage, compare, csvCell, daysBetween, fullyMeasured, isRealDay, jstDay, num, parsePeriodArgs, partialEvents, periodOf, previousPeriod, type DayDoc, type SubDef } from '../src/lib/usageReport.ts';
import { BOT, DETAILED, MAX_EVENTS, tally } from '../src/lib/trackTally.ts';
import { TRACK_EVENTS, cleanParams, isUntrackedPath } from '../src/lib/trackSpec.ts';
import { MAKERS_KEY } from '../src/lib/makerStats.ts';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel, subSlug } from '../src/lib/materialCategories.ts';

let bad = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};
const SUBS: SubDef[] = [
  { category: 'exterior-wall', categoryLabel: '外壁材', sub: 'alc', slug: 'alc', label: 'ALC' },
  { category: 'exterior-wall', categoryLabel: '外壁材', sub: '窯業サイディング', slug: 'ceramic-siding', label: '窯業サイディング' },
  { category: 'roof', categoryLabel: '屋根材', sub: '金属屋根', slug: 'metal-roof', label: '金属屋根' },
];
const IDS = { ads: new Set(['ad-1']), products: new Set(['p-1']) };
type Ev = { e: string; p?: Record<string, string> };
const times = (n: number, e: Ev): Ev[] => Array.from({ length: n }, () => e);
/** API と同じ処理で、1 日ぶんの文書を作る(30 件ずつ送ったものとして足し合わせる) */
function day(d: string, events: Ev[]): DayDoc {
  const doc: DayDoc = { day: d, ev: {}, by: {} };
  for (let i = 0; i < events.length; i += MAX_EVENTS) {
    const t = tally(events.slice(i, i + MAX_EVENTS), IDS);
    for (const [k, n] of Object.entries(t.ev)) doc.ev![k] = (doc.ev![k] || 0) + n;
    for (const [k, n] of Object.entries(t.by)) doc.by![k] = (doc.by![k] || 0) + n;
  }
  return doc;
}
const M = 'm-aaa0001';
const P = { from: '2027-01-10', to: '2027-01-12' };
const DAYS: DayDoc[] = [
  day('2027-01-09', [...times(99, { e: 'screen_view', p: { screen: 'home' } }), ...times(99, { e: 'material_view', p: { screen: '/exterior-wall/alc', category: 'exterior-wall', sub: 'alc' } })]),
  day('2027-01-10', [
    ...times(10, { e: 'screen_view', p: { screen: 'home' } }),
    ...times(6, { e: 'screen_view', p: { screen: '/exterior-wall/alc' } }),
    ...times(4, { e: 'screen_view', p: { screen: 'tool:condensation' } }),
    ...times(4, { e: 'material_view', p: { screen: '/exterior-wall/alc', category: 'exterior-wall', sub: 'alc' } }),
    ...times(3, { e: 'material_view', p: { screen: '/exterior-wall', category: 'exterior-wall', sub: 'alc' } }),
    ...times(2, { e: 'material_view', p: { screen: '/exterior-wall/ceramic-siding', category: 'exterior-wall', sub: 'ceramic-siding' } }),
    ...times(2, { e: 'maker_catalog_click', p: { screen: '/exterior-wall/alc', maker: M, category: 'exterior-wall', sub: 'alc', resource: 'catalog' } }),
    { e: 'maker_catalog_click', p: { maker: 'm-bbb0002', category: 'exterior-wall', sub: 'alc', resource: 'catalog' } },
    { e: 'maker_cad_click', p: { maker: M, category: 'exterior-wall', sub: 'alc', resource: 'cad' } },
    { e: 'maker_contact_click', p: { maker: M, category: 'exterior-wall', sub: 'ceramic-siding', resource: 'contact' } },
    ...times(2, { e: 'maker_compare', p: { maker: M, category: 'exterior-wall', sub: 'alc' } }),
    ...times(5, { e: 'maker_save', p: { maker: M, category: 'exterior-wall' } }),
    // 製品紹介ページでの資料への遷移(分類の ID は付かない)
    { e: 'maker_catalog_click', p: { screen: 'product:p-1', product: 'p-1', resource: 'catalog', via: 'search' } },
    // 検索: 結果あり 1 回 + 結果 0 件 3 回(画面は、どちらか片方を送る)
    { e: 'site_search', p: { term: 'maker' } },
    ...times(3, { e: 'search_no_result', p: { term: 'none' } }),
    // 広告案内(内訳を残さない出来事。ev にだけ入る)
    ...times(3, { e: 'advertise_view', p: { screen: '/advertise' } }),
    ...times(2, { e: 'advertise_example_view', p: { screen: '/advertise' } }),
    ...times(2, { e: 'advertise_form_start', p: { screen: '/advertise' } }),
    { e: 'advertise_form_success', p: { screen: '/advertise' } },
    { e: 'advertise_form_error', p: { screen: '/advertise' } },
  ]),
  day('2027-01-11', [...times(5, { e: 'screen_view', p: { screen: 'home' } }), ...times(4, { e: 'material_view', p: { screen: '/roof/metal-roof', category: 'roof', sub: 'metal-roof' } }), ...times(2, { e: 'maker_product_click', p: { maker: 'm-ccc0003', category: 'roof', sub: 'metal-roof', resource: 'products' } })]),
  { day: '2027-01-12', ev: {}, by: {} },
];
const use = (p = P, start = '2027-01-01', eventStart: Record<string, string> = {}, today = '') => buildUsage(DAYS, p, start, SUBS, eventStart, today);

/* 保存の形(API と同じ処理が作るもの)*/
{
  const d = DAYS[1];
  check('広告案内の 5 つは ev にだけ入り、by には入らない(内訳を残さない出来事)', [d.ev!.advertise_view, d.ev!.advertise_example_view, d.ev!.advertise_form_start, d.ev!.advertise_form_success, d.ev!.advertise_form_error, Object.keys(d.by!).filter((k) => k.startsWith('advertise_')).length], [3, 2, 2, 1, 1, 0]);
  check('内訳を残す出来事は、ev(合計)と by(内訳)の両方に入る', [d.ev!.material_view, Object.entries(d.by!).filter(([k]) => k.startsWith('material_view|')).reduce((n, [, v]) => n + v, 0)], [9, 9]);
  check('レポートが読む広告案内の 5 つは、内訳を残す出来事に入っていない(だから ev から読む)', ['advertise_view', 'advertise_example_view', 'advertise_form_start', 'advertise_form_success', 'advertise_form_error'].filter((e) => DETAILED.has(e as never)), []);
}

/* 再監査の再現: 広告案内 5 種を各 1 件 → 各 1。複数件も */
{
  const one = buildUsage([day('2027-01-10', (['advertise_view', 'advertise_example_view', 'advertise_form_start', 'advertise_form_success', 'advertise_form_error'] as const).map((e) => ({ e, p: { screen: '/advertise' } })))], P, '2027-01-01', SUBS);
  check('広告案内 5 種を各 1 件 → レポートも各 1(以前は全部 0)', one.advertise, { views: 1, exampleViews: 1, formStart: 1, formSuccess: 1, formError: 1 });
  check('複数件(閲覧 3・見本 2・入力開始 2・成功 1・エラー 1)', use().advertise, { views: 3, exampleViews: 2, formStart: 2, formSuccess: 1, formError: 1 });
  // 以前の形(by にしか無い)・両方にある文書
  const legacy: DayDoc = { day: '2027-01-10', by: { advertise_view: 4, 'material_view|category=exterior-wall|sub=alc|screen=/exterior-wall/alc': 2 } };
  const lu = buildUsage([legacy], P, '2027-01-01', SUBS);
  check('ev の無い以前の形の文書は、by の合計で補う', [lu.advertise.views, lu.site.materialViews], [4, 2]);
  const both: DayDoc = { day: '2027-01-10', ev: { advertise_view: 4, material_view: 2 }, by: { advertise_view: 4, 'material_view|category=exterior-wall|sub=alc|screen=/exterior-wall/alc': 2 } };
  const bu = buildUsage([both], P, '2027-01-01', SUBS);
  check('ev と by の両方に同じ出来事があっても、足し合わせない', [bu.advertise.views, bu.site.materialViews, bu.subs[0].listViews], [4, 2, 2]);
}

/* 検索: 結果あり 1 + 結果 0 件 3 = 4 回 */
check('検索の回数 = 結果あり + 結果 0 件(1 + 3 = 4)。うち結果 0 件は 3', [use().site.searches, use().site.searchNoResult], [4, 3]);

/* 小分類の閲覧: 専用ページと、一覧の表示(大分類の入口での最初の表示を含む)を分ける */
{
  const u = use();
  const alc = u.subs.find((s) => s.slug === 'alc')!;
  const wall = u.categories.find((c) => c.category === 'exterior-wall')!;
  check('ALC: 専用ページの閲覧 4 / メーカー一覧の表示 7 / うち大分類の入口での最初の表示 3', [alc.pageViews, alc.listViews, alc.entryViews], [4, 7, 3]);
  check('再監査の再現: /exterior-wall/ と /exterior-wall/alc/ を各 1 回 → 専用ページ 1・一覧の表示 2', (() => { const x = buildUsage([day('2027-01-10', [{ e: 'material_view', p: { screen: '/exterior-wall', category: 'exterior-wall', sub: 'alc' } }, { e: 'material_view', p: { screen: '/exterior-wall/alc', category: 'exterior-wall', sub: 'alc' } }])], P, '2027-01-01', SUBS).subs[0]; return [x.pageViews, x.listViews, x.entryViews]; })(), [1, 2, 1]);
  check('大分類: 分類の表示 9・うち入口ページ 3', [wall.views, wall.entryViews], [9, 3]);
  check('画面の ID が無い以前の記録は、専用ページに入れず、件数を知らせる', (() => { const x = buildUsage([{ day: '2027-01-10', ev: { material_view: 5 }, by: { 'material_view|category=exterior-wall|sub=alc': 5 } }], P, '2027-01-01', SUBS); return [x.subs[0].pageViews, x.subs[0].listViews, x.screenless]; })(), [0, 5, 5]);
  check('小分類: カタログ 3(2 社の合計)・CAD 1・比較 2', [alc.catalog, alc.cad, alc.compare], [3, 1, 2]);
  check('資料箱への保存は大分類だけ', [wall.save, 'save' in alc], [5, false]);
  // 全体と分類別の整合
  const sum = (f: (c: (typeof u.categories)[number]) => number | null) => u.categories.reduce((n, c) => n + (f(c) || 0), 0);
  const perCat = sum((c) => (c.products || 0) + (c.catalog || 0) + (c.cad || 0) + (c.sample || 0) + (c.contact || 0) + (c.office || 0));
  const viaProduct = Object.values(u.productPage).reduce((n: number, v) => n + (v || 0), 0);
  check('製品紹介ページでの資料への遷移は「製品紹介ページ経由」に分け、分類の誤りには数えない', [u.productPage.catalog, u.unmatched], [1, 0]);
  check('全体の「公式サイトへの遷移」= 分類別の合計 + 製品紹介ページ経由(カタログ 3 + CAD 1 + 問い合わせ 1 + 商品 2 + 製品ページ経由 1)', [u.site.outbound, perCat + viaProduct], [8, 8]);
  check('全体の「分類ページの表示」= 大分類の表示の合計', [u.site.materialViews, sum((c) => c.views)], [13, 13]);
  check('小分類の一覧の表示の合計 ≦ 大分類の表示', u.subs.filter((s) => s.category === 'exterior-wall').reduce((n, s) => n + (s.listViews || 0), 0) <= (wall.views || 0), true);
  check('ページの閲覧は screen_view の合計(同じ画面で出る material_view を足さない)', u.site.pageViews, 25);
  check('設計ツールの閲覧', u.site.toolViews, 4);
  const odd = buildUsage([day('2027-01-10', [{ e: 'material_view', p: { screen: '/exterior-wall/x', category: 'exterior-wall', sub: 'unknown-sub' } }, { e: 'material_view', p: { screen: '/no-such', category: 'no-such' } }])], P, '2027-01-01', SUBS);
  check('対応表に無い分類・小分類は分類別に入れず、件数だけ知らせる(全体の合計には入る)', [odd.unmatched, odd.subs.every((s) => s.listViews === 0), odd.site.materialViews], [2, true, 2]);
}

/* 期間の境目 */
{
  check('期間の外の日(前日)は入れない', use().site.pageViews, 25);
  check('1 日だけの期間', use({ from: '2027-01-11', to: '2027-01-11' }).site.pageViews, 5);
  check('期間の日数(両端を含む)', [daysBetween(P), daysBetween({ from: '2027-01-31', to: '2027-02-01' })], [3, 2]);
  check('同じ日の記録が 2 回渡されても 1 回だけ数える', buildUsage([...DAYS, DAYS[1]], P, '2027-01-01', SUBS).site.pageViews, 25);
  check('記録のあった日数(空の日は数えない)', use().daysWithData, 2);
}
/* 日本時間の日付・期間の指定 */
check('日本時間の日付: UTC 14:59 は同じ日、15:00 は次の日', [jstDay(new Date('2027-01-09T14:59:59Z')), jstDay(new Date('2027-01-09T15:00:00Z'))], ['2027-01-09', '2027-01-10']);
check('直近 7 日・30 日は今日を含む', [periodOf('last-7', '2027-03-10'), periodOf('last-30', '2027-03-10')], [{ from: '2027-03-04', to: '2027-03-10' }, { from: '2027-02-09', to: '2027-03-10' }]);
check('前月(月の長さ・年またぎ)', [periodOf('prev-month', '2027-03-15'), periodOf('prev-month', '2027-01-03'), periodOf('prev-month', '2028-03-01')], [{ from: '2027-02-01', to: '2027-02-28' }, { from: '2026-12-01', to: '2026-12-31' }, { from: '2028-02-01', to: '2028-02-29' }]);
check('直前の同じ長さの期間', previousPeriod(P), { from: '2027-01-07', to: '2027-01-09' });
check('実在しない日付を通さない', [isRealDay('2027-02-30'), isRealDay('2027-13-01'), isRealDay('2027-2-3'), isRealDay('2028-02-29'), isRealDay('2027-02-28')], [false, false, false, true, true]);
{
  const T = '2027-03-10';
  const err = (a: Parameters<typeof parsePeriodArgs>[0]) => 'error' in parsePeriodArgs(a, T);
  check('指定なし → 直近 30 日', parsePeriodArgs({}, T), { period: { from: '2027-02-09', to: '2027-03-10' } });
  check('誤った指定を、黙って直近 30 日にしない(エラー)', [err({ last: '14' }), err({ last: 'abc' }), err({ from: '2027-03-01' }), err({ to: '2027-03-01' }), err({ from: '2027-02-30', to: '2027-03-01' }), err({ from: '2027-03-05', to: '2027-03-01' }), err({ from: '2027-03-01', to: '2027-03-05', last: '7' })], [true, true, true, true, true, true, true]);
  check('未来の期間はエラー(開始日が先・終了日が先)', [err({ from: '2027-03-11', to: '2027-03-12' }), err({ from: '2027-03-01', to: '2027-03-11' })], [true, true]);
  check('今日までの期間は通る', parsePeriodArgs({ from: '2027-03-01', to: '2027-03-10' }, T), { period: { from: '2027-03-01', to: '2027-03-10' } });
}

/* 未計測と 0 件の区別 */
{
  const none = use(P, '');
  check('計測開始日が空 → 全部の数字が未計測(null)。0 ではない', [none.measured, none.site.pageViews, none.advertise.views, none.unmeasuredDays], [null, null, null, 3]);
  check('未計測でも、小分類・大分類の並びはそのまま(数字だけ null)', [none.subs.length, none.categories.length, none.subs[0].label, none.subs[0].pageViews, none.subs[0].catalog, none.categories[0].views], [3, 2, 'ALC', null, null, null]);
  check('計測開始日が期間より後 → 未計測', [use(P, '2027-01-13').site.pageViews, use(P, '2027-01-13').subs.length], [null, 3]);
  const part = use(P, '2027-01-11');
  check('期間の途中から計測: 開始日より前の日は入れず、日数を別に持つ', [part.measured, part.unmeasuredDays, part.site.pageViews], [{ from: '2027-01-11', to: '2027-01-12' }, 1, 5]);
  const zero = use({ from: '2027-01-12', to: '2027-01-12' });
  check('計測していて記録の無い日 → 0(未計測ではない)', [zero.site.pageViews, zero.subs[0].pageViews, zero.advertise.views, num(zero.site.pageViews)], [0, 0, 0, '0']);
  check('未計測の表記は「未計測」。0 とは書かない', [num(null), num(undefined), num(0), num(1234)], ['未計測', '未計測', '0', '1,234']);
}
/* 出来事ごとの計測開始日 */
{
  const later = use(P, '2027-01-01', { maker_catalog_click: '2027-01-20' });
  check('数え始めが期間より後の出来事は、その指標だけ未計測(0 ではない)。ほかは数える', [later.subs[0].catalog, later.categories[0].catalog, later.productPage.catalog, later.subs[0].cad, later.site.pageViews], [null, null, null, 1, 25]);
  check('その出来事を含む合計(公式サイトへの遷移)も未計測', later.site.outbound, null);
  const mid = use(P, '2027-01-01', { maker_product_click: '2027-01-12' });
  check('期間の途中から数え始めた出来事は、開始日より前を入れず、注記に出す', [mid.subs.find((s) => s.slug === 'metal-roof')?.products, partialEvents(mid)], [0, [{ event: 'maker_product_click', since: '2027-01-12' }]]);
}
/* 前の期間との比較 */
{
  const now = use({ from: '2027-01-11', to: '2027-01-12' });
  const before = use({ from: '2027-01-09', to: '2027-01-10' });
  check('どちらも全部の日を計測していれば比べる', compare(now, before, 'screen_view', (u) => u.site.pageViews), { diff: 5 - 119, rate: (5 - 119) / 119 });
  check('前の期間が計測前 → 比べない', compare(use(P, '2027-01-10'), buildUsage(DAYS, previousPeriod(P), '2027-01-10', SUBS), 'screen_view', (u) => u.site.pageViews), null);
  check('前の期間の途中から計測 → 条件が違うので比べない', compare(use(P, '2027-01-08'), buildUsage(DAYS, previousPeriod(P), '2027-01-08', SUBS), 'screen_view', (u) => u.site.pageViews), null);
  check('その指標だけ途中から数えている → その指標は比べない(ほかは比べる)', [compare(use(P, '2027-01-01', { maker_catalog_click: '2027-01-11' }), buildUsage(DAYS, previousPeriod(P), '2027-01-01', SUBS, { maker_catalog_click: '2027-01-11' }), 'maker_catalog_click', (u) => u.subs[0].catalog), fullyMeasured(use(P, '2027-01-01', { maker_catalog_click: '2027-01-11' }), 'screen_view')], [null, true]);
  check('前が 0 のときは率を出さない', compare(use(), buildUsage([], previousPeriod(P), '2027-01-01', SUBS), 'screen_view', (u) => u.site.pageViews), { diff: 25, rate: null });
}
/* 今日を含む期間は暫定 */
check('期間に今日が入っていれば暫定の印。過ぎた期間には付けない', [use(P, '2027-01-01', {}, '2027-01-12').provisional, use(P, '2027-01-01', {}, '2027-01-13').provisional], [true, false]);

/* 記録の時点での除外(機械的なアクセス・知らない出来事・登録の無い ID)。拒否・運営者・確認用の環境はブラウザ側(src/lib/track.ts)で送らない */
{
  check('機械的なアクセスの User-Agent は数えない(API が受け取った時点で捨てる)', ['Googlebot/2.1', 'HeadlessChrome/131', 'curl/8.0', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537.36'].map((ua) => BOT.test(ua)), [true, true, true, false]);
  const t = tally([{ e: 'no_such_event' }, { e: 'ad_click', p: { ad: 'not-registered' } }, { e: 'product_view', p: { product: 'not-registered' } }, { e: 'maker_catalog_click', p: { maker: '山田 太郎' } }, { e: 'advertise_view' }], IDS);
  check('知らない出来事・登録の無い広告 / 製品の ID は数えない。自由入力の値は落とす', [t.counted, t.ev, Object.keys(t.by)], [2, { maker_catalog_click: 1, advertise_view: 1 }, []]);
  check('1 回の送信は 30 件まで', tally(times(50, { e: 'advertise_view' }), IDS).counted, 30);
  check('各アプリの法的文書・サポートのページは集計の対象外', [isUntrackedPath('/fx-signal-privacy-policy/'), isUntrackedPath('/support/'), isUntrackedPath('/exterior-wall/alc/')], [true, true, false]);
  check('自由入力・個人の情報は集計のキーにならない', cleanParams({ category: 'exterior-wall', maker: '山田 太郎', sub: 'taro@example.jp' }), { category: 'exterior-wall' });
}
/* レポートが読む出来事は、どれも API が受け付ける出来事(名前のずれを防ぐ) */
{
  const { USAGE_EVENTS } = await import('../src/lib/usageReport.ts');
  check('レポートが読む出来事は、全部 API の仕様にある', USAGE_EVENTS.filter((e) => !(TRACK_EVENTS as readonly string[]).includes(e)), []);
  const made = day('2027-01-10', USAGE_EVENTS.map((e) => ({ e, p: { screen: '/x', category: 'exterior-wall', sub: 'alc', maker: M, resource: 'catalog', term: 'maker' } })));
  check('レポートが読む出来事は、API を通すと全部 ev に 1 件ずつ入る(保存の形と読み方が合っている)', USAGE_EVENTS.filter((e) => made.ev![e] !== 1), []);
}
/* 日本語の小分類 ID と英字の slug の対応(実データ) */
{
  const all = Object.keys(MAKERS_KEY).flatMap((category) => (CATEGORY_SUBCATEGORIES[category] ?? []).map((sub) => ({ category, sub, slug: subSlug(category, sub), label: subcategoryLabel(sub) })));
  check('全 122 小分類に slug があり、英小文字・数字・ハイフンだけ(集計の ID の形)', [all.length, all.filter((s) => !/^[a-z0-9][a-z0-9-]*$/.test(s.slug)).map((s) => s.sub)], [122, []]);
  check('同じ大分類の中で slug が重ならない', all.length - new Set(all.map((s) => `${s.category}/${s.slug}`)).size, 0);
  check('日本語の小分類 ID(窯業サイディング)は英字の slug で集計される', [subSlug('exterior-wall', '窯業サイディング'), cleanParams({ sub: '窯業サイディング' }).sub], ['ceramic-siding', undefined]);
  const real = all.map((s) => ({ ...s, categoryLabel: s.category }));
  const none = buildUsage([], P, '', real);
  check('実データ: 未計測でも 122 小分類・16 大分類がそろう', [none.subs.length, none.categories.length, none.subs.every((s) => s.listViews === null)], [122, 16, true]);
}
check('CSV のセルは引用符で囲み、引用符を重ねる', [csvCell('a"b'), csvCell(12), csvCell(null)], ['"a""b"', '"12"', '""']);

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
