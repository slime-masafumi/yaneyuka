/**
 * 建材メーカーの集計(社数・資料の有無)の唯一の定義。
 *
 * 2026-12 まで: 数え方が画面ごとに違い、122 小分類のうち 13 で索引と詳細の社数が食い違っていた。
 *   - 建材トップの索引は「行数」(同じ社が 2 つの群に載ると 2 社)、詳細は「社名の種類数」
 *   - 索引は小分類の ID(内装天井ボード)だけで探し、makers.json は表示名(ボード)で持っている分類があった
 *   - 仮の行「掲載準備中」が 1 社として数えられ、問い合わせ先にも選べた
 * ここで「同じ社は 1 社」「ID でも表示名でも同じ小分類」「仮の行は数えない」にそろえ、
 * 索引・見出し・絞り込み・題・説明文・構造化データ・ホームがすべてここを読む。
 *
 * ⚠️ pages(メーカーが載っている小分類)は意図的に歯抜けにしてある(MakerRows.tsx の注意書き)。
 *    ここから「扱っているはずの分類」を推測して足さないこと。
 */
import makers from '@/data/makers.json';
import { CATEGORY_SUBCATEGORIES, subcategoryLabel } from './materialCategories';
import { linkState, type LinkState } from './makerLinkState';
import { companyKey, isPlaceholderMaker, makerIdOf, normalizeMakerName } from './makerName';

export type MakerRow = {
  name: string;
  pages: string[];
  group: string;
  products: string;
  catalog: string;
  office: string;
  contact: string;
  sample: string;
  cad: string;
};

export const MAKER_SLOTS = ['products', 'catalog', 'office', 'contact', 'sample', 'cad'] as const;
export type MakerSlot = (typeof MAKER_SLOTS)[number];

const DATA = makers as unknown as Record<string, MakerRow[]>;

/** 画面の分類 ID → makers.json のキー */
export const MAKERS_KEY: Readonly<Record<string, string>> = {
  roof: '屋根', 'exterior-wall': '外壁', opening: '開口部', 'external-floor': '外部床', 'exterior-other': '外部その他',
  'internal-floor': '内部床', 'internal-wall': '内装壁材', 'internal-ceiling': '内装天井材', 'internal-other': '内装その他',
  waterproof: '防水', hardware: '金物', furniture: 'ファニチャー', 'electrical-systems': '電気設備',
  'mechanical-systems': '機械設備', 'exterior-infrastructure': '外構', exterior: 'エクステリア',
};
const KEY_TO_CATEGORY: Record<string, string> = Object.fromEntries(Object.entries(MAKERS_KEY).map(([c, k]) => [k, c]));
/** makers.json のキー(屋根)→ 画面の分類 ID(roof) */
export const categoryOfKey = (key: string): string => KEY_TO_CATEGORY[key] ?? '';

export { companyKey, currentMakerName, formerMakerName, isPlaceholderMaker, makerIdOf, normalizeMakerName } from './makerName';

const usable = (u?: string): u is string => Boolean(u && u !== '#' && u.trim() !== '');

/** その行が小分類に載っているか。pages は小分類の ID(alc)か表示名(ボード)のどちらかで入っている */
export function rowInPage(row: Pick<MakerRow, 'pages'>, page: string): boolean {
  return row.pages.includes(page) || row.pages.includes(subcategoryLabel(page));
}

/** 分類(makers.json のキー)の実在メーカーの行 */
export function rowsOfKey(key: string): MakerRow[] {
  return (DATA[key] ?? []).filter((m) => !isPlaceholderMaker(m.name));
}

/** 小分類(+ 群)の行。key は makers.json のキー、page は小分類の ID か表示名 */
export function rowsOfPage(key: string, page: string, group?: string): MakerRow[] {
  return rowsOfKey(key).filter((m) => rowInPage(m, page) && (group === undefined || (m.group || '') === group));
}

export type MakerSummary = {
  id: string;
  name: string;
  /** 資料ごとのリンクの状態。同じ社が複数行あれば、いちばん良い状態 */
  links: Record<MakerSlot, LinkState>;
};

const RANK: Record<LinkState, number> = { verified: 6, available: 5, login_required: 4, needs_review: 3, unreachable: 2, broken: 1, none: 0 };

/** 行をまとめて「同じ社は 1 社」にする */
export function summarize(rows: MakerRow[]): MakerSummary[] {
  const seen = new Map<string, MakerSummary>();
  for (const m of rows) {
    // 社名が変わった社は、現在の名前で 1 社にまとめる(淀川製鋼所の行とヨドコウの行で 2 社に数えない)
    const key = companyKey(m.name);
    const prev = seen.get(key);
    const links = Object.fromEntries(
      MAKER_SLOTS.map((slot) => {
        const state = usable(m[slot]) ? linkState(m[slot]) : 'none';
        const before = prev?.links[slot] ?? 'none';
        return [slot, RANK[state] > RANK[before] ? state : before];
      }),
    ) as Record<MakerSlot, LinkState>;
    seen.set(key, { id: makerIdOf(m.name), name: prev?.name ?? m.name, links });
  }
  return [...seen.values()];
}

/** 資料を「使える」と数えてよい状態(確認済み・検査で異常なし・会員登録が要る)。切れている・確認中は数えない */
export const isOpenable = (s: LinkState): boolean => s === 'verified' || s === 'available' || s === 'login_required';

export type SubStats = { makers: MakerSummary[]; count: number; catalog: number; cad: number; sample: number };

/** 小分類の集計。category は画面の分類 ID(roof)、sub は小分類の ID */
export function subStats(category: string, sub: string): SubStats {
  return statsOf(rowsOfPage(MAKERS_KEY[category] ?? '', sub));
}

export function statsOf(rows: MakerRow[]): SubStats {
  const list = summarize(rows);
  const n = (slot: MakerSlot) => list.filter((m) => isOpenable(m.links[slot])).length;
  return { makers: list, count: list.length, catalog: n('catalog'), cad: n('cad'), sample: n('sample') };
}

/** 分類のメーカー数(同じ社は 1) */
export function categoryMakerCount(category: string): number {
  return summarize(rowsOfKey(MAKERS_KEY[category] ?? '')).length;
}

/** サイト全体の掲載メーカー数(分類をまたいで同じ社は 1。仮の行は入れない) */
export function totalMakerCount(): number {
  return summarize(Object.keys(DATA).flatMap(rowsOfKey)).length;
}

/** 全 122 小分類を回す(テスト・検索の索引用) */
export function eachSub<T>(fn: (category: string, sub: string) => T): T[] {
  return Object.entries(CATEGORY_SUBCATEGORIES).flatMap(([category, subs]) => subs.map((sub) => fn(category, sub)));
}

/**
 * 1 社ぶんの資料へのリンク(比較用)。分類ごとに行が分かれているので、資料ごとにいちばん状態の良いリンクを選ぶ。
 * page を渡すと、その小分類の行のリンクを先に使う(屋根のページで比べているのに外壁のカタログを出さない)。
 */
export function makerLinks(name: string, page?: string): { name: string; pages: string[]; links: Record<MakerSlot, { url: string; state: LinkState }> } | null {
  const key = companyKey(name);
  const rows = Object.keys(DATA).flatMap(rowsOfKey).filter((m) => companyKey(m.name) === key);
  if (!rows.length) return null;
  const ordered = page ? [...rows.filter((m) => rowInPage(m, page)), ...rows.filter((m) => !rowInPage(m, page))] : rows;
  const links = Object.fromEntries(
    MAKER_SLOTS.map((slot) => {
      let best = { url: '', state: 'none' as LinkState };
      for (const m of ordered) {
        if (!usable(m[slot])) continue;
        const state = linkState(m[slot]);
        if (RANK[state] > RANK[best.state]) best = { url: m[slot], state };
      }
      return [slot, best];
    }),
  ) as Record<MakerSlot, { url: string; state: LinkState }>;
  return { name: rows[0].name, pages: [...new Set(rows.flatMap((m) => m.pages))], links };
}
