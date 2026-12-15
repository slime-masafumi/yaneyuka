/**
 * 分類別の利用実績の集計(運営者専用のレポート用)。scripts/usage-report.mjs とテストが読む。
 *
 * もとにするのは /api/track が残す日ごとの文書(site_events_daily/{日付})だけ。個人・端末を識別する値は無い。
 * 新しい Cookie・端末 ID・個人を識別する情報は足していない。
 *
 * ■ 保存の形(src/app/api/track/route.ts)と、ここでの読み方
 *   ev: { 出来事: 回数 }           … 全部の出来事の合計。**合計はここから読む**
 *   by: { '出来事|キー=値|…': 回数 } … 内訳。内訳を残す出来事(画面・分類・資料への遷移・検索など)で、付ける値があるときだけ入る
 *   - 広告案内の 5 つ(advertise_view ほか)は内訳を残さない出来事なので、ev にしか無い
 *   - 同じ出来事が ev と by の両方にあっても、足し合わせない(by は ev の内訳)
 *   - ev にその出来事が無い文書(以前の形)だけ、by の合計で補う
 *   2026-12-15 まで: by だけを読んでいて、広告案内の 5 つが何件あっても 0 と出ていた。
 *   テストも「by に広告案内の記録がある」という、実際には作られない形のデータで通していた。
 *
 * ■ 数え方のきまり
 *   - 閲覧は「開かれた回数」。人数ではない。人数・職種は出さない(持っていない)
 *   - ページの閲覧は screen_view の合計。建材ページでは screen_view と material_view の両方が出るので、足し合わせない
 *   - 検索の回数 = 結果のあった検索(site_search)+ 結果 0 件の検索(search_no_result)。画面はどちらか片方を送る
 *   - 小分類の数字は 2 つを分ける(material_view に付く画面 ID で見分ける):
 *       専用ページの閲覧 … その小分類の URL(/exterior-wall/alc/)を開いた回数
 *       メーカー一覧の表示 … 大分類の入口(/exterior-wall/)を開いたときの最初の表示などを含む、その小分類の一覧が出た回数
 *     大分類の入口を開くと、最初の小分類(外壁材なら ALC)の一覧が出るので、一覧の表示 ≧ 専用ページの閲覧 になる
 *   - 資料への遷移は「メーカーのサイトへ移った回数」。資料のダウンロード・問い合わせの成立ではない
 *   - 製品紹介ページ(/products/…)での資料への遷移は、分類の ID が付かない。分類別には入れず、「製品紹介ページ経由」に分ける
 *   - 計測を始める前の日は集計に入れない。計測していない数字は null(レポートは「未計測」と書く)。計測している日の 0 は 0
 *   - 拒否を選んだ方・運営者自身・確認用の環境・機械的なアクセスは、記録の時点で除かれている(src/lib/track.ts・/api/track)
 *
 * @/ の別名や Node 専用の API を使わない(テストが node で直接読む)。
 */
import { parseCounterKey } from './trackSpec';

export type DayDoc = { day: string; ev?: Record<string, number>; by?: Record<string, number> };
/** 小分類の対応表(集計の sub は英字の slug。データの小分類 ID は日本語のこともある) */
export type SubDef = { category: string; categoryLabel: string; sub: string; slug: string; label: string };
export type Period = { from: string; to: string };

export const CLICK_EVENTS = { maker_product_click: 'products', maker_catalog_click: 'catalog', maker_cad_click: 'cad', maker_sample_click: 'sample', maker_contact_click: 'contact', maker_office_click: 'office' } as const;
export type ClickKind = (typeof CLICK_EVENTS)[keyof typeof CLICK_EVENTS];
const CLICK_NAMES = Object.keys(CLICK_EVENTS) as (keyof typeof CLICK_EVENTS)[];
/** 数字の欄。null = 未計測(その出来事を、この期間は数えていない) */
type N = number | null;
export type Clicks = Record<ClickKind, N>;
export type SubUsage = { category: string; categoryLabel: string; slug: string; label: string; pageViews: N; listViews: N; entryViews: N; compare: N } & Clicks;
export type CategoryUsage = { category: string; label: string; views: N; entryViews: N; compare: N; save: N } & Clicks;

/** 日本時間の日付(YYYY-MM-DD) */
export const jstDay = (date: Date): string => new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const daysBetween = (p: Period): number => Math.round((Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86400_000) + 1;
/** 実在する日付か(2026-02-30 のような日を通さない) */
export const isRealDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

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

/**
 * コマンドの期間の指定を読む。誤った指定は、黙って既定(直近 30 日)にせず、エラーにする。
 * 何も指定が無いときだけ直近 30 日。
 */
export function parsePeriodArgs(a: { from?: string; to?: string; last?: string; prevMonth?: boolean }, today: string): { period: Period } | { error: string } {
  const given = [a.from || a.to ? 'range' : '', a.last ? 'last' : '', a.prevMonth ? 'prev' : ''].filter(Boolean);
  if (given.length > 1) return { error: '期間の指定は 1 つだけにしてください(--from と --to / --last / --prev-month)' };
  let period: Period;
  if (a.from || a.to) {
    if (!a.from || !a.to) return { error: '--from と --to は両方指定してください' };
    if (!isRealDay(a.from) || !isRealDay(a.to)) return { error: `日付は実在する YYYY-MM-DD で指定してください(${!isRealDay(a.from) ? a.from : a.to})` };
    period = { from: a.from, to: a.to };
  } else if (a.last) {
    if (a.last !== '7' && a.last !== '30') return { error: `--last は 7 か 30 です(${a.last} は指定できません)` };
    period = periodOf(a.last === '7' ? 'last-7' : 'last-30', today);
  } else period = periodOf(a.prevMonth ? 'prev-month' : 'last-30', today);
  if (period.from > period.to) return { error: `開始日(${period.from})が終了日(${period.to})より後です` };
  if (period.from > today) return { error: `開始日(${period.from})が今日(${today})より先です。まだ記録がありません` };
  if (period.to > today) return { error: `終了日(${period.to})が今日(${today})より先です。今日までの日付で指定してください` };
  return { period };
}

/** レポートに使う出来事 */
const SITE_EVENTS = ['screen_view', 'material_view', 'site_search', 'search_no_result', ...CLICK_NAMES, 'maker_compare', 'maker_save'] as const;
const ADVERTISE_EVENTS = ['advertise_view', 'advertise_example_view', 'advertise_form_start', 'advertise_form_success', 'advertise_form_error'] as const;
export const USAGE_EVENTS: readonly string[] = [...SITE_EVENTS, ...ADVERTISE_EVENTS];

export type Usage = {
  period: Period;
  /** 集計に入れた範囲(全体の計測開始日以降)。無ければ null = 全部が計測前 */
  measured: Period | null;
  /** 期間のうち、計測前で集計に入れていない日数 */
  unmeasuredDays: number;
  /** 記録のあった日数(計測している範囲の中) */
  daysWithData: number;
  /** 期間に今日が入っている(今日のぶんは途中までの暫定の数字) */
  provisional: boolean;
  /**
   * 出来事ごとの、この期間で数えた範囲の初日。null = この期間は未計測。
   * 期間の初日より後なら、その出来事は期間の途中から数えている。
   */
  eventFrom: Record<string, string | null>;
  site: { pageViews: N; materialViews: N; toolViews: N; searches: N; searchNoResult: N; outbound: N };
  categories: CategoryUsage[];
  subs: SubUsage[];
  /** 製品紹介ページ(/products/…)での資料への遷移。分類の ID が付かないので、分類別には入っていない */
  productPage: Clicks;
  advertise: { views: N; exampleViews: N; formStart: N; formSuccess: N; formError: N };
  /** 対応表に無い分類・小分類の ID が付いた記録(分類の ID を変えたときなど。数字には入れていない) */
  unmatched: number;
  /** 小分類の一覧の表示のうち、画面 ID が付いていない記録(専用ページの閲覧かどうかを見分けられない) */
  screenless: number;
};

/**
 * 集計する。days は site_events_daily の文書(期間の外の日が混ざっていても、期間と計測開始日で絞る)。
 *   measureStart … 全体の計測開始日。空 = まだ計測を始めていない → 数字は全部 null(未計測)
 *   eventStart   … あとから数え始めた出来事の開始日(その日より前は、その出来事だけ入れない)
 *   today        … 今日(日本時間)。期間に含まれていれば暫定の印を付ける
 * 計測していなくても、大分類・小分類の並び(122 小分類)はそのまま返す(数字が null になるだけ)。
 */
export function buildUsage(days: DayDoc[], period: Period, measureStart: string, subs: SubDef[], eventStart: Readonly<Record<string, string>> = {}, today = ''): Usage {
  const measured = !measureStart || measureStart > period.to ? null : { from: measureStart > period.from ? measureStart : period.from, to: period.to };
  const total = daysBetween(period);
  // 出来事ごとの、数え始め(全体の開始日と、その出来事の開始日の遅いほう)
  const eventFrom: Record<string, string | null> = {};
  for (const e of USAGE_EVENTS) {
    const start = [measureStart, eventStart[e] || ''].filter(Boolean).sort().pop() || '';
    eventFrom[e] = !measured || !start || start > period.to ? null : start > period.from ? start : period.from;
  }
  const on = (e: string, day: string) => eventFrom[e] !== null && day >= (eventFrom[e] as string) && day <= period.to;

  const cats = new Map<string, Record<string, number>>();
  const catDef = new Map<string, string>();
  const subMap = new Map<string, Record<string, number>>();
  for (const s of subs) {
    catDef.set(s.category, s.categoryLabel);
    if (!cats.has(s.category)) cats.set(s.category, {});
    subMap.set(`${s.category}/${s.slug}`, {});
  }
  const add = (o: Record<string, number>, k: string, n: number) => {
    o[k] = (o[k] || 0) + n;
  };
  const ev: Record<string, number> = {};
  const productPage: Record<string, number> = {};
  let toolViews = 0;
  let unmatched = 0;
  let screenless = 0;
  let daysWithData = 0;
  const seen = new Set<string>();
  for (const doc of days) {
    // 同じ日の文書が 2 回渡されても 1 回だけ数える
    if (!doc || !measured || doc.day < measured.from || doc.day > measured.to || seen.has(doc.day)) continue;
    seen.add(doc.day);
    const by = Object.entries(doc.by ?? {}).map(([key, raw]) => ({ ...parseCounterKey(key), n: Number(raw) || 0 })).filter((x) => x.n > 0);
    if (Object.keys(doc.ev ?? {}).length || by.length) daysWithData++;
    // 合計: ev から。ev にその出来事が無い文書(以前の形)だけ、by の合計で補う。両方あっても足さない
    for (const e of USAGE_EVENTS) {
      if (!on(e, doc.day)) continue;
      const fromEv = doc.ev?.[e];
      const n = fromEv !== undefined ? Number(fromEv) || 0 : by.filter((x) => x.event === e).reduce((s, x) => s + x.n, 0);
      if (n > 0) add(ev, e, n);
    }
    // 内訳: by から
    for (const { event, params: p, n } of by) {
      if (!on(event, doc.day)) continue;
      if (event === 'screen_view') {
        if ((p.screen || '').startsWith('tool:') || p.screen === 'tool-index') toolViews += n;
        continue;
      }
      const isClick = event in CLICK_EVENTS;
      if (event !== 'material_view' && event !== 'maker_compare' && event !== 'maker_save' && !isClick) continue;
      const field = event === 'material_view' ? 'views' : event === 'maker_compare' ? 'compare' : event === 'maker_save' ? 'save' : CLICK_EVENTS[event as keyof typeof CLICK_EVENTS];
      if (!p.category) {
        // 製品紹介ページでの資料への遷移は、分類ではなく製品の ID が付く。分類の ID の誤りとは別に数える
        if (isClick && p.product) add(productPage, field, n);
        else unmatched += n;
        continue;
      }
      const cat = cats.get(p.category);
      if (!cat) {
        unmatched += n;
        continue;
      }
      add(cat, field, n);
      const entry = p.screen === `/${p.category}`;
      if (event === 'material_view' && entry) add(cat, 'entryViews', n);
      if (!p.sub || field === 'save') continue;
      const sub = subMap.get(`${p.category}/${p.sub}`);
      if (!sub) {
        unmatched += n;
        continue;
      }
      if (event !== 'material_view') {
        add(sub, field, n);
        continue;
      }
      add(sub, 'listViews', n);
      if (!p.screen) screenless += n;
      else if (p.screen === `/${p.category}/${p.sub}`) add(sub, 'pageViews', n);
      else if (entry) add(sub, 'entryViews', n);
    }
  }
  /** その出来事を数えていれば数字(無ければ 0)、数えていなければ null */
  const val = (events: string | readonly string[], n: number | undefined): N => ([events].flat().every((e) => eventFrom[e] !== null) ? n || 0 : null);
  const clicks = (o: Record<string, number>): Clicks => Object.fromEntries(CLICK_NAMES.map((e) => [CLICK_EVENTS[e], val(e, o[CLICK_EVENTS[e]])])) as Clicks;
  return {
    period,
    measured,
    unmeasuredDays: measured ? total - daysBetween(measured) : total,
    daysWithData,
    provisional: Boolean(today && period.to >= today && period.from <= today),
    eventFrom,
    site: {
      pageViews: val('screen_view', ev.screen_view),
      materialViews: val('material_view', ev.material_view),
      toolViews: val('screen_view', toolViews),
      searches: val(['site_search', 'search_no_result'], (ev.site_search || 0) + (ev.search_no_result || 0)),
      searchNoResult: val('search_no_result', ev.search_no_result),
      outbound: val(CLICK_NAMES, CLICK_NAMES.reduce((s, e) => s + (ev[e] || 0), 0)),
    },
    categories: [...cats.entries()].map(([category, o]) => ({ category, label: catDef.get(category) || category, views: val('material_view', o.views), entryViews: val('material_view', o.entryViews), compare: val('maker_compare', o.compare), save: val('maker_save', o.save), ...clicks(o) })),
    subs: subs.map((s) => {
      const o = subMap.get(`${s.category}/${s.slug}`) || {};
      return { category: s.category, categoryLabel: s.categoryLabel, slug: s.slug, label: s.label, pageViews: val('material_view', o.pageViews), listViews: val('material_view', o.listViews), entryViews: val('material_view', o.entryViews), compare: val('maker_compare', o.compare), ...clicks(o) };
    }),
    productPage: clicks(productPage),
    advertise: { views: val('advertise_view', ev.advertise_view), exampleViews: val('advertise_example_view', ev.advertise_example_view), formStart: val('advertise_form_start', ev.advertise_form_start), formSuccess: val('advertise_form_success', ev.advertise_form_success), formError: val('advertise_form_error', ev.advertise_form_error) },
    unmatched,
    screenless,
  };
}

/** 期間の途中から数え始めた出来事(注記に出す) */
export const partialEvents = (u: Usage): { event: string; since: string }[] => (u.measured ? Object.entries(u.eventFrom).filter(([, from]) => from !== null && from > (u.measured as Period).from).map(([event, since]) => ({ event, since: since as string })) : []);
/** その出来事を、期間の全部の日で数えているか(前の期間と比べてよい条件) */
export const fullyMeasured = (u: Usage, events: string | readonly string[]): boolean => [events].flat().every((e) => u.eventFrom[e] === u.period.from);

/**
 * 前の期間との差。どちらかが未計測、または計測の条件が違う(片方が期間の途中から)なら null(レポートは「比較できません」と書く)。
 * 今日を含む期間は、暫定の数字どうしになるので呼ぶ側が注記する。
 */
export function compare(now: Usage, before: Usage | null, events: string | readonly string[], pick: (u: Usage) => N | undefined): { diff: number; rate: number | null } | null {
  if (!before || !fullyMeasured(now, events) || !fullyMeasured(before, events)) return null;
  const a = pick(now);
  const b = pick(before);
  if (a === null || a === undefined || b === null || b === undefined) return null;
  return { diff: a - b, rate: b > 0 ? (a - b) / b : null };
}

/** 数字の表記。null = 未計測(0 とは書かない) */
export const num = (n: number | null | undefined): string => (n === null || n === undefined ? '未計測' : n.toLocaleString('ja-JP'));

/** CSV の 1 セル(Excel で開ける形) */
export const csvCell = (v: unknown): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
