/**
 * 分類別の利用実績の集計(運営者専用のレポート用)。scripts/usage-report.mjs とテストが読む。
 *
 * もとにするのは /api/track が残す日ごとの合計(site_events_daily/{日付}.by)だけ。個人・端末を識別する値は無い。
 * 新しい Cookie・端末 ID・個人を識別する情報は足していない。
 *
 * 数え方のきまり:
 *   - 閲覧(PV)は「開かれた回数」。人数ではない。人数・職種は出さない(持っていない)
 *   - ページ閲覧数は screen_view だけで数える。建材ページでは screen_view と material_view の両方が出るので、足し合わせない
 *   - 分類の閲覧 = material_view(分類ページ + その小分類ページ)。小分類の閲覧 = 小分類の付いた material_view
 *   - 資料への遷移は「メーカーのサイトへ移った回数」。資料のダウンロード・問い合わせの成立ではない
 *   - 計測を始める前の日は集計に入れない。全部が計測前なら数字は null(レポートは「未計測」と書く)。計測している日の 0 は 0
 *   - 拒否を選んだ方・運営者自身・確認用の環境・機械的なアクセスは、記録の時点で除かれている(src/lib/track.ts・/api/track)
 *
 * @/ の別名や Node 専用の API を使わない(テストが node で直接読む)。
 */
import { parseCounterKey } from './trackSpec';

export type DayDoc = { day: string; by?: Record<string, number> };
/** 小分類の対応表(集計の sub は英字の slug。データの小分類 ID は日本語のこともある) */
export type SubDef = { category: string; categoryLabel: string; sub: string; slug: string; label: string };
export type Period = { from: string; to: string };

export const CLICK_EVENTS = { maker_product_click: 'products', maker_catalog_click: 'catalog', maker_cad_click: 'cad', maker_sample_click: 'sample', maker_contact_click: 'contact', maker_office_click: 'office' } as const;
export type ClickKind = (typeof CLICK_EVENTS)[keyof typeof CLICK_EVENTS];
export type Counts = { views: number; products: number; catalog: number; cad: number; sample: number; contact: number; office: number; compare: number };
const zero = (): Counts => ({ views: 0, products: 0, catalog: 0, cad: 0, sample: 0, contact: 0, office: 0, compare: 0 });

/** 日本時間の日付(YYYY-MM-DD) */
export const jstDay = (date: Date): string => new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const daysBetween = (p: Period): number => Math.round((Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86400_000) + 1;

/** 期間の指定。last-7 / last-30 は今日(日本時間)を含む。prev-month は前の月の 1 日〜末日 */
export function periodOf(preset: 'last-7' | 'last-30' | 'prev-month', today: string): Period {
  if (preset === 'prev-month') {
    const first = `${today.slice(0, 7)}-01`;
    const to = addDays(first, -1);
    return { from: `${to.slice(0, 7)}-01`, to };
  }
  return { from: addDays(today, preset === 'last-7' ? -6 : -29), to: today };
}
/** 同じ長さの、直前の期間 */
export const previousPeriod = (p: Period): Period => ({ from: addDays(p.from, -daysBetween(p)), to: addDays(p.from, -1) });

export type Usage = {
  period: Period;
  /** 集計に入れた範囲(計測を始めた日以降)。無ければ null = 全部が計測前 */
  measured: Period | null;
  /** 期間のうち、計測前で集計に入れていない日数 */
  unmeasuredDays: number;
  /** 記録のあった日数(計測している範囲の中) */
  daysWithData: number;
  site: { pageViews: number; materialViews: number; toolViews: number; searches: number; searchNoResult: number; outbound: number } | null;
  categories: ({ category: string; label: string; save: number } & Counts)[];
  subs: ({ category: string; categoryLabel: string; slug: string; label: string } & Counts)[];
  advertise: { views: number; exampleViews: number; formStart: number; formSuccess: number; formError: number } | null;
  /** 対応表に無い分類・小分類の記録(数え漏れに気づくため) */
  unmatched: number;
  /** 期間の途中から数え始めた出来事(その出来事の数字は、開始日以降のぶんだけ) */
  partial: { event: string; since: string }[];
};

/**
 * 集計する。days は site_events_daily の文書(期間の外の日が混ざっていても、期間と計測開始日で絞る)。
 * measureStart が空 = まだ計測を始めていない → 全部 null(未計測)。
 */
export function buildUsage(days: DayDoc[], period: Period, measureStart: string, subs: SubDef[], eventStart: Readonly<Record<string, string>> = {}): Usage {
  const start = measureStart && measureStart > period.from ? measureStart : period.from;
  const measured = !measureStart || measureStart > period.to ? null : { from: start, to: period.to };
  const total = daysBetween(period);
  const base: Usage = { period, measured, unmeasuredDays: measured ? total - daysBetween(measured) : total, daysWithData: 0, site: null, categories: [], subs: [], advertise: null, unmatched: 0, partial: [] };
  if (!measured) return base;

  const cats = new Map<string, { category: string; label: string; save: number } & Counts>();
  const subMap = new Map<string, { category: string; categoryLabel: string; slug: string; label: string } & Counts>();
  for (const s of subs) {
    if (!cats.has(s.category)) cats.set(s.category, { category: s.category, label: s.categoryLabel, save: 0, ...zero() });
    subMap.set(`${s.category}/${s.slug}`, { category: s.category, categoryLabel: s.categoryLabel, slug: s.slug, label: s.label, ...zero() });
  }
  const site = { pageViews: 0, materialViews: 0, toolViews: 0, searches: 0, searchNoResult: 0, outbound: 0 };
  const advertise = { views: 0, exampleViews: 0, formStart: 0, formSuccess: 0, formError: 0 };
  let unmatched = 0;
  let daysWithData = 0;
  const seen = new Set<string>();
  for (const doc of days) {
    // 同じ日の文書が 2 回渡されても 1 回だけ数える
    if (!doc || doc.day < measured.from || doc.day > measured.to || seen.has(doc.day)) continue;
    seen.add(doc.day);
    const entries = Object.entries(doc.by ?? {});
    if (entries.length) daysWithData++;
    for (const [key, raw] of entries) {
      const n = Number(raw) || 0;
      if (n <= 0) continue;
      const { event, params: p } = parseCounterKey(key);
      // あとから数え始めた出来事は、その開始日より前を入れない
      if (eventStart[event] && doc.day < eventStart[event]) continue;
      if (event === 'screen_view') {
        site.pageViews += n;
        if ((p.screen || '').startsWith('tool:') || p.screen === 'tool-index') site.toolViews += n;
      } else if (event === 'site_search') site.searches += n;
      else if (event === 'search_no_result') site.searchNoResult += n;
      else if (event === 'advertise_view') advertise.views += n;
      else if (event === 'advertise_example_view') advertise.exampleViews += n;
      else if (event === 'advertise_form_start') advertise.formStart += n;
      else if (event === 'advertise_form_success') advertise.formSuccess += n;
      else if (event === 'advertise_form_error') advertise.formError += n;
      else if (event === 'material_view' || event === 'maker_compare' || event === 'maker_save' || event in CLICK_EVENTS) {
        const field: keyof Counts | 'save' = event === 'material_view' ? 'views' : event === 'maker_compare' ? 'compare' : event === 'maker_save' ? 'save' : CLICK_EVENTS[event as keyof typeof CLICK_EVENTS];
        if (event === 'material_view') site.materialViews += n;
        if (event in CLICK_EVENTS) site.outbound += n;
        const cat = p.category ? cats.get(p.category) : undefined;
        if (!cat) {
          unmatched += n;
          continue;
        }
        cat[field] += n;
        if (p.sub && field !== 'save') {
          const sub = subMap.get(`${p.category}/${p.sub}`);
          if (sub) sub[field] += n;
          else unmatched += n;
        }
      }
    }
  }
  const partial = Object.entries(eventStart).filter(([, since]) => since > measured.from && since <= measured.to).map(([event, since]) => ({ event, since }));
  return { ...base, daysWithData, site, advertise, categories: [...cats.values()], subs: [...subMap.values()], unmatched, partial };
}

/** 前の期間との差(どちらかが未計測なら null。レポートは「比較できません」と書く) */
export function compare(now: number | null | undefined, before: number | null | undefined): { diff: number; rate: number | null } | null {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  return { diff: now - before, rate: before > 0 ? (now - before) / before : null };
}

/** 数字の表記。null = 未計測(0 とは書かない) */
export const num = (n: number | null | undefined): string => (n === null || n === undefined ? '未計測' : n.toLocaleString('ja-JP'));

/** CSV の 1 セル(Excel で開ける形) */
export const csvCell = (v: unknown): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
