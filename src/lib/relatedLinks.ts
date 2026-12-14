/**
 * 設計ツール・調べもの(記事・早見表)から、関係する建材と資料へのつながり。2026-12
 *
 * 検索から来る人の 8 割以上は、計算ツールと調べものに着く(2026-11〜12 の集計)。
 * そこから「次に確認する資料」へ進めるように、ツール・記事ごとに 3〜5 件だけ出す。
 * 関係の薄いものは並べない。広告の有無に関係なく出す(契約中の広告があれば、同じ欄の最後に広告と分かる形で足す)。
 *
 * 建材 → ツール・調べものの向き(建材ページの右列)は src/lib/materialLinks.ts。
 * 逆向き(ツール・記事 → 建材)は、そこから自動で作り、小分類まで指すものだけここに手で書く。
 *
 * ⚠️ 計算結果が特定の製品を保証・認定・推奨しているように読める文言を書かない。
 *    「◯◯に適合する製品」ではなく「◯◯のメーカーを比べる」。
 */
import { MATERIAL_LINKS } from './materialLinks';
import { CATEGORY_ROUTES, CATEGORY_SUBCATEGORIES, materialSubPath, subcategoryLabel } from './materialCategories';
import { SCREEN_LABEL } from './siteScreens';
import { findMaterialSection, materialInfoHref } from './infoLinks';
import { toolHref, toolPage } from './designToolPages';

export type RelatedLink = { href: string; label: string; note: string; kind: 'material' | 'table' | 'tool' | 'article' };

type Mat = [category: string, sub?: string];
type Spec = { materials: Mat[]; sections?: string[]; tools?: string[] };

/** 設計ツール(designToolsMenu の ID)→ 関係する建材の小分類・早見表・ほかのツール */
const TOOL_RELATED: Record<string, Spec> = {
  condensation: { materials: [['exterior-wall', 'alc'], ['exterior-wall', '窯業サイディング'], ['opening', 'resin-sash']], sections: ['section-11', 'section-6'], tools: ['glass-thickness'] },
  'glass-thickness': { materials: [['opening', 'aluminum-sash'], ['opening', 'resin-sash']], sections: ['section-1'], tools: ['handrail'] },
  'building-rainwater': { materials: [['exterior-other', '雨どい'], ['roof', '金属屋根'], ['waterproof', 'シート防水']], sections: ['section-6', 'section-44'] },
  'vent-24h': { materials: [['mechanical-systems', '空調機']], sections: ['section-28'], tools: ['vent-occupancy', 'duct-sizing'] },
  'vent-occupancy': { materials: [['mechanical-systems', '空調機']], sections: ['section-28'], tools: ['vent-24h', 'duct-sizing'] },
  'vent-fire': { materials: [['mechanical-systems', '空調機'], ['mechanical-systems', 'キッチン']], sections: ['section-28'], tools: ['duct-sizing'] },
  'duct-sizing': { materials: [['mechanical-systems', '空調機']], sections: ['section-26', 'section-27'], tools: ['duct-insulation'] },
  'duct-insulation': { materials: [['mechanical-systems', '空調機']], sections: ['section-27', 'section-26'], tools: ['duct-sizing'] },
  'duct-outlet': { materials: [['mechanical-systems', '空調機']], sections: ['section-26'], tools: ['duct-sizing'] },
  'aircon-home': { materials: [['mechanical-systems', '空調機']], sections: ['section-28'] },
  'aircon-business': { materials: [['mechanical-systems', '空調機']], sections: ['section-28'] },
  plumbing: { materials: [['mechanical-systems', '水栓'], ['mechanical-systems', '衛生機器']], sections: ['section-25', 'section-47'] },
  illumination: { materials: [['electrical-systems', '照明'], ['electrical-systems', '外構照明']], sections: ['section-35'] },
  'elec-capacity': { materials: [['electrical-systems', 'スイッチコンセント'], ['electrical-systems', '発電機']], sections: ['section-33', 'section-34'], tools: ['trunk-size'] },
  'trunk-size': { materials: [['electrical-systems', 'スイッチコンセント']], sections: ['section-33', 'section-34'], tools: ['elec-capacity'] },
  handrail: { materials: [['exterior-other', '手摺'], ['internal-other', '内装手摺']], sections: ['section-1', 'section-8'], tools: ['glass-thickness'] },
  'exterior-rainwater': { materials: [['exterior-infrastructure', '雨水桝'], ['exterior-infrastructure', '外構グレーチング'], ['exterior-infrastructure', '外構舗装']], sections: ['section-25'], tools: ['pavement'] },
  pavement: { materials: [['exterior-infrastructure', '外構舗装'], ['exterior-infrastructure', '縁石']], tools: ['exterior-rainwater', 'slope-calc'] },
  'slope-calc': { materials: [['exterior-infrastructure', '外構舗装'], ['external-floor', 'external-tile']], tools: ['exterior-rainwater'] },
  daylight: { materials: [['opening', 'aluminum-sash'], ['opening', 'resin-sash']], sections: ['section-1'], tools: ['glass-thickness'] },
  'color-palette': { materials: [['exterior-wall', 'paint'], ['internal-wall', '内装壁壁紙']], sections: ['section-9'], tools: ['jpma-search'] },
  'jpma-search': { materials: [['exterior-wall', 'paint']], sections: ['section-9'], tools: ['color-palette'] },
  'plant-selection': { materials: [['exterior', 'エクステリア緑化'], ['internal-other', '内装緑化']] },
  'density-list': { materials: [], sections: ['section-23', 'section-15'], tools: ['load-calc'] },
  'load-calc': { materials: [], sections: ['section-23'], tools: ['density-list', 'beam'] },
};

/** 材料情報の章(早見表)→ 関係する建材の小分類。章 ID は src/lib/infoLinks.ts */
const SECTION_RELATED: Record<string, Mat[]> = {
  'section-1': [['opening', 'aluminum-sash'], ['opening', 'resin-sash']],
  'section-3': [['internal-floor', 'フローリング'], ['internal-wall', '内装壁壁紙']],
  'section-43': [['internal-floor', 'フローリング'], ['internal-floor', 'ビニールタイル'], ['internal-floor', 'カーペット']],
  'section-4': [['exterior-wall', 'tile'], ['internal-wall', '内装壁タイル'], ['exterior-wall', 'plaster']],
  'section-5': [['internal-wall', '内装壁化粧板'], ['internal-ceiling', '内装天井ボード']],
  'section-42': [['internal-ceiling', '内装天井ボード']],
  'section-6': [['exterior-wall', 'alc'], ['exterior-wall', '窯業サイディング'], ['roof', '金属屋根']],
  'section-44': [['waterproof', 'ウレタン防水'], ['waterproof', 'シート防水'], ['waterproof', 'アスファルト防水']],
  'section-7': [['internal-ceiling', '内装天井ボード'], ['internal-ceiling', '内装天井機能性']],
  'section-8': [['exterior-wall', 'metal-panel'], ['internal-wall', '内装壁金属板']],
  'section-9': [['exterior-wall', 'paint']],
  'section-11': [['exterior-wall', 'alc'], ['exterior-wall', '金属サイディング'], ['opening', 'resin-sash']],
  'section-25': [['mechanical-systems', '水栓'], ['mechanical-systems', '衛生機器']],
  'section-26': [['mechanical-systems', '空調機']],
  'section-28': [['mechanical-systems', '空調機']],
  'section-35': [['electrical-systems', '照明']],
};

const matLink = ([category, sub]: Mat): RelatedLink | null => {
  if (sub) {
    if (!CATEGORY_SUBCATEGORIES[category]?.includes(sub)) return null;
    return { href: materialSubPath(category, sub), label: `${subcategoryLabel(sub)}のメーカーを比べる`, note: `${SCREEN_LABEL[category]} · カタログ・CAD`, kind: 'material' };
  }
  if (!CATEGORY_ROUTES[category]) return null;
  return { href: `${CATEGORY_ROUTES[category]}/`, label: `${SCREEN_LABEL[category]}のメーカーを比べる`, note: '建材 · カタログ・CAD', kind: 'material' };
};
const tableLink = (id: string): RelatedLink | null => {
  const s = findMaterialSection(id);
  return s ? { href: materialInfoHref(id), label: s.title.replace(/（.*?）/g, ''), note: '材料の早見表', kind: 'table' } : null;
};
const toolLink = (id: string): RelatedLink | null => {
  const t = toolPage(id);
  const href = toolHref(id);
  return t && href ? { href, label: t.title, note: '設計ツール', kind: 'tool' } : id === 'glass-thickness' ? { href: '/calc/glass-thickness/', label: '必要ガラス厚の計算', note: '設計ツール', kind: 'tool' } : null;
};
const uniq = (list: (RelatedLink | null)[], limit: number) => {
  const seen = new Set<string>();
  return list.filter((l): l is RelatedLink => Boolean(l) && !seen.has(l!.href) && Boolean(seen.add(l!.href))).slice(0, limit);
};

/** materialLinks.ts(建材 → ツール)を逆に引いた、ツール → 建材の分類 */
function categoriesOfTool(tool: string): Mat[] {
  return Object.entries(MATERIAL_LINKS)
    .filter(([, link]) => link.tools.some((t) => t.sub === tool))
    .map(([category]) => [category] as Mat);
}

/** 設計ツールの「この後に確認する資料」。早見表 → 建材 → ほかのツールの順に最大 5 件 */
export function relatedForTool(tool: string): RelatedLink[] {
  const spec = TOOL_RELATED[tool];
  const mats = spec?.materials.length ? spec.materials : categoriesOfTool(tool);
  return uniq([...(spec?.sections ?? []).slice(0, 2).map(tableLink), ...mats.slice(0, 3).map(matLink), ...(spec?.tools ?? []).slice(0, 1).map(toolLink)], 5);
}

/** 設計情報の記事 → 関係する建材(materialLinks.ts の info.posts を逆に引く) */
export function relatedForPost(postId: string): RelatedLink[] {
  const cats = Object.entries(MATERIAL_LINKS).filter(([, link]) => link.info.posts.includes(postId));
  const tools = [...new Set(cats.flatMap(([, link]) => link.tools.map((t) => t.sub)))];
  return uniq([...cats.slice(0, 3).map(([category]) => matLink([category])), ...tools.slice(0, 2).map(toolLink)], 5);
}

/** 材料情報の章(早見表)→ 関係する建材とツール */
export function relatedForSection(sectionId: string): RelatedLink[] {
  const direct = SECTION_RELATED[sectionId] ?? [];
  const cats = Object.entries(MATERIAL_LINKS).filter(([, link]) => link.info.sections.includes(sectionId));
  const mats: Mat[] = direct.length ? direct : cats.map(([category]) => [category] as Mat);
  const tools = Object.entries(TOOL_RELATED).filter(([, s]) => s.sections?.includes(sectionId)).map(([id]) => id);
  return uniq([...mats.slice(0, 3).map(matLink), ...tools.slice(0, 2).map(toolLink)], 5);
}

/** 設定の誤り(無い小分類・無い章・無いツール)を探す。テスト用 */
export function lintRelated(): string[] {
  const out: string[] = [];
  const mat = (where: string, m: Mat) => {
    if (!matLink(m)) out.push(`${where}: 建材 ${m.join('/')} が無い`);
  };
  for (const [tool, spec] of Object.entries(TOOL_RELATED)) {
    if (!toolLink(tool)) out.push(`ツール ${tool} が無い`);
    spec.materials.forEach((m) => mat(`ツール ${tool}`, m));
    (spec.sections ?? []).forEach((s) => !tableLink(s) && out.push(`ツール ${tool}: 章 ${s} が無い`));
    (spec.tools ?? []).forEach((t) => !toolLink(t) && out.push(`ツール ${tool}: ツール ${t} が無い`));
  }
  for (const [sec, mats] of Object.entries(SECTION_RELATED)) {
    if (!tableLink(sec)) out.push(`章 ${sec} が無い`);
    mats.forEach((m) => mat(`章 ${sec}`, m));
  }
  return out;
}
