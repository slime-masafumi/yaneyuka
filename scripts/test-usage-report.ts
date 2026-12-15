// 分類別の利用実績の集計(src/lib/usageReport.ts)を確かめる。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-usage-report.ts
import { buildUsage, compare, csvCell, daysBetween, jstDay, num, periodOf, previousPeriod, type DayDoc, type SubDef } from '../src/lib/usageReport.ts';
import { cleanParams, counterKey, isUntrackedPath } from '../src/lib/trackSpec.ts';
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
const k = counterKey;
const day = (d: string, by: Record<string, number>): DayDoc => ({ day: d, by });
const DAYS: DayDoc[] = [
  day('2027-01-09', { [k('screen_view', { screen: 'home' })]: 99, [k('material_view', { category: 'exterior-wall', sub: 'alc' })]: 99 }),
  day('2027-01-10', {
    [k('screen_view', { screen: 'home' })]: 10,
    [k('screen_view', { screen: '/exterior-wall/alc' })]: 6,
    [k('screen_view', { screen: 'tool:condensation' })]: 4,
    [k('material_view', { category: 'exterior-wall', sub: 'alc' })]: 6,
    [k('material_view', { category: 'exterior-wall' })]: 3,
    [k('maker_catalog_click', { maker: 'm-aaa0001', category: 'exterior-wall', sub: 'alc', resource: 'catalog' })]: 2,
    [k('maker_catalog_click', { maker: 'm-bbb0002', category: 'exterior-wall', sub: 'alc', resource: 'catalog' })]: 1,
    [k('maker_cad_click', { maker: 'm-aaa0001', category: 'exterior-wall', sub: 'alc', resource: 'cad' })]: 1,
    [k('maker_contact_click', { maker: 'm-aaa0001', category: 'exterior-wall', sub: 'ceramic-siding', resource: 'contact' })]: 1,
    [k('maker_compare', { maker: 'm-aaa0001', category: 'exterior-wall', sub: 'alc' })]: 2,
    [k('maker_save', { maker: 'm-aaa0001', category: 'exterior-wall' })]: 5,
    [k('site_search', { term: 'maker' })]: 7,
    [k('search_no_result', {})]: 1,
    [k('advertise_view', {})]: 3,
    [k('advertise_form_start', {})]: 2,
    [k('advertise_form_success', {})]: 1,
  }),
  day('2027-01-11', { [k('screen_view', { screen: 'home' })]: 5, [k('material_view', { category: 'roof', sub: 'metal-roof' })]: 4, [k('maker_product_click', { maker: 'm-ccc0003', category: 'roof', sub: 'metal-roof', resource: 'products' })]: 2 }),
  day('2027-01-12', {}),
];
const P = { from: '2027-01-10', to: '2027-01-12' };

/* 期間の境目 */
{
  const u = buildUsage(DAYS, P, '2027-01-01', SUBS);
  check('期間の外の日(前日)は入れない: ページの閲覧 = 10+6+4+5', u.site?.pageViews, 25);
  check('1 日だけの期間', buildUsage(DAYS, { from: '2027-01-11', to: '2027-01-11' }, '2027-01-01', SUBS).site?.pageViews, 5);
  check('期間の日数(両端を含む)', [daysBetween(P), daysBetween({ from: '2027-01-31', to: '2027-02-01' })], [3, 2]);
  check('同じ日の記録が 2 回渡されても 1 回だけ数える', buildUsage([...DAYS, DAYS[1]], P, '2027-01-01', SUBS).site?.pageViews, 25);
  check('記録のあった日数(空の日は数えない)', u.daysWithData, 2);
}
/* 日本時間の日付の境目 */
check('日本時間の日付: UTC 14:59 は同じ日、15:00 は次の日', [jstDay(new Date('2027-01-09T14:59:59Z')), jstDay(new Date('2027-01-09T15:00:00Z'))], ['2027-01-09', '2027-01-10']);
check('直近 7 日・30 日は今日を含む', [periodOf('last-7', '2027-03-10'), periodOf('last-30', '2027-03-10')], [{ from: '2027-03-04', to: '2027-03-10' }, { from: '2027-02-09', to: '2027-03-10' }]);
check('前月(月の長さ・年またぎ)', [periodOf('prev-month', '2027-03-15'), periodOf('prev-month', '2027-01-03'), periodOf('prev-month', '2028-03-01')], [{ from: '2027-02-01', to: '2027-02-28' }, { from: '2026-12-01', to: '2026-12-31' }, { from: '2028-02-01', to: '2028-02-29' }]);
check('直前の同じ長さの期間', previousPeriod(P), { from: '2027-01-07', to: '2027-01-09' });

/* 未計測と 0 件の区別 */
{
  const none = buildUsage(DAYS, P, '', SUBS);
  check('計測開始日が空 → 全部が未計測(0 ではない)', [none.measured, none.site, none.advertise, none.unmeasuredDays], [null, null, null, 3]);
  check('計測開始日が期間より後 → 未計測', buildUsage(DAYS, P, '2027-01-13', SUBS).site, null);
  const part = buildUsage(DAYS, P, '2027-01-11', SUBS);
  check('期間の途中から計測: 開始日より前の日は入れず、日数を別に持つ', [part.measured, part.unmeasuredDays, part.site?.pageViews], [{ from: '2027-01-11', to: '2027-01-12' }, 1, 5]);
  const zero = buildUsage(DAYS, { from: '2027-01-12', to: '2027-01-12' }, '2027-01-01', SUBS);
  check('計測していて記録の無い日 → 0(未計測ではない)', [zero.site?.pageViews, zero.subs[0].views, num(zero.site?.pageViews)], [0, 0, '0']);
  check('未計測の表記は「未計測」。0 とは書かない', [num(null), num(undefined), num(0), num(1234)], ['未計測', '未計測', '0', '1,234']);
  check('前の期間が未計測なら比べない', [compare(10, null), compare(null, 5), compare(12, 10), compare(3, 0)], [null, null, { diff: 2, rate: 0.2 }, { diff: 3, rate: null }]);
}
/* 分類別と全体の整合・重複の防止 */
{
  const u = buildUsage(DAYS, P, '2027-01-01', SUBS);
  const wall = u.categories.find((c) => c.category === 'exterior-wall')!;
  const alc = u.subs.find((s) => s.slug === 'alc')!;
  check('小分類: ALC の閲覧 6・カタログ 3(2 社の合計)・CAD 1・比較 2', [alc.views, alc.catalog, alc.cad, alc.compare], [6, 3, 1, 2]);
  check('大分類の閲覧 = 分類ページ 3 + 小分類ページ 6', wall.views, 9);
  check('大分類の遷移 = 小分類の合計', [wall.catalog, wall.cad, wall.contact], [3, 1, 1]);
  check('資料箱への保存は大分類だけ(小分類には入れない)', [wall.save, 'save' in alc], [5, false]);
  check('全体の「公式サイトへの遷移」= 大分類の遷移の合計', u.site?.outbound, u.categories.reduce((n, c) => n + c.products + c.catalog + c.cad + c.sample + c.contact + c.office, 0));
  check('全体の「分類ページの閲覧」= 大分類の閲覧の合計', u.site?.materialViews, u.categories.reduce((n, c) => n + c.views, 0));
  check('ページの閲覧は screen_view だけ(同じ画面で出る material_view を足さない)', u.site?.pageViews, 25);
  check('設計ツールの閲覧', u.site?.toolViews, 4);
  check('検索・結果 0 件・広告案内', [u.site?.searches, u.site?.searchNoResult, u.advertise], [7, 1, { views: 3, exampleViews: 0, formStart: 2, formSuccess: 1, formError: 0 }]);
  check('小分類の遷移の合計 ≦ 大分類の遷移', u.subs.filter((s) => s.category === 'exterior-wall').reduce((n, s) => n + s.catalog, 0) <= wall.catalog, true);
  const odd = buildUsage([day('2027-01-10', { [k('material_view', { category: 'exterior-wall', sub: 'unknown-sub' })]: 2, [k('material_view', { category: 'no-such' })]: 1 })], P, '2027-01-01', SUBS);
  check('対応表に無い分類・小分類は数字に入れず、件数だけ知らせる', [odd.unmatched, odd.subs.every((s) => s.views === 0)], [3, true]);
}
/* 出来事ごとの計測開始日 */
{
  const u = buildUsage(DAYS, P, '2027-01-01', SUBS, { maker_product_click: '2027-01-12' });
  check('あとから数え始めた出来事は、開始日より前を入れず、注記に出す', [u.subs.find((s) => s.slug === 'metal-roof')?.products, u.partial], [0, [{ event: 'maker_product_click', since: '2027-01-12' }]]);
}
/* 日本語の小分類 ID と英字の slug の対応(実データ) */
{
  const all = Object.keys(MAKERS_KEY).flatMap((category) => (CATEGORY_SUBCATEGORIES[category] ?? []).map((sub) => ({ category, sub, slug: subSlug(category, sub), label: subcategoryLabel(sub) })));
  check('全 122 小分類に slug があり、英小文字・数字・ハイフンだけ(集計の ID の形)', [all.length, all.filter((s) => !/^[a-z0-9][a-z0-9-]*$/.test(s.slug)).map((s) => s.sub)], [122, []]);
  check('同じ大分類の中で slug が重ならない', all.length - new Set(all.map((s) => `${s.category}/${s.slug}`)).size, 0);
  check('日本語の小分類 ID(窯業サイディング)は英字の slug で集計される', [subSlug('exterior-wall', '窯業サイディング'), cleanParams({ category: 'exterior-wall', sub: subSlug('exterior-wall', '窯業サイディング') }).sub, cleanParams({ sub: '窯業サイディング' }).sub], ['ceramic-siding', 'ceramic-siding', undefined]);
}
/* 除外(拒否・管理者・確認用のアクセスは、記録の時点で除かれる。レポートは記録に無いものを足さない) */
check('各アプリの法的文書・サポートのページは集計の対象外', [isUntrackedPath('/fx-signal-privacy-policy/'), isUntrackedPath('/support/'), isUntrackedPath('/exterior-wall/alc/')], [true, true, false]);
check('自由入力・個人の情報は集計のキーにならない', cleanParams({ category: 'exterior-wall', maker: '山田 太郎', sub: 'taro@example.jp' }), { category: 'exterior-wall' });
check('CSV のセルは引用符で囲み、引用符を重ねる', [csvCell('a"b'), csvCell(12), csvCell(null)], ['"a""b"', '"12"', '""']);

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
