/**
 * サイト内検索(上部の帯・ホーム・建材トップの検索窓)が引く索引。サイトに既にある定義だけから作る。
 *   - メーカー ………………………… makers.json(同じ社は 1 件。仮の行は出さない。src/lib/makerStats.ts)
 *   - 建材 16 分類と 122 小分類 …… siteScreens.ts / materialCategories.ts
 *   - カタログ・CAD ………………… 小分類ごとの「CAD を開けるメーカー」と、メーカーごとの公式カタログ・CAD のページ
 *   - 設計ツール・一般ツール ……… designToolsMenu.ts / generalToolsMenu.ts
 *   - 建築の調べもの ……………… 設計情報の記事と材料情報の章(src/lib/infoLinks.ts)
 *   - その他 ……………………… 情報ページ、広告掲載のご案内、お問い合わせ など
 *
 * 2026-12 に作り直した。それまでは「旭化成建材」「YKK AP」「ALC CAD」「広告掲載」が 0 件だった
 * (メーカー名を索引に入れておらず、空白で区切った語を全部含む項目しか出さなかった)。
 *
 * 記事とメーカーのデータが重いので、このファイルは検索窓に触れたときに import() で読む。
 * 上部の帯などから静的に import しないこと(全ページの配信が重くなる)。
 */
import { ROUTED_SCREENS, screenPath } from './siteScreens';
import { CATEGORY_SUBCATEGORIES, materialSubPath, subcategoryLabel } from './materialCategories';
import { GENERAL_TOOL_MENU } from './generalToolsMenu';
import { DESIGN_TOOL_MENU } from './designToolsMenu';
import { MATERIAL_INFO_SECTIONS, designInfoHref, materialInfoHref } from './infoLinks';
import { toolHref } from './designToolPages';
import { MAKERS_KEY, categoryOfKey, companyKey, currentMakerName, formerMakerName, isOpenable, makerIdOf, normalizeMakerName, rowInPage, rowsOfKey, subStats, type MakerRow } from './makerStats';
import { linkState } from './makerLinkState';
import { designPosts } from '@/data/design-posts';
import type { UserpageTarget } from './userpageUrl';

export type SearchGroup = 'メーカー' | '建材・製品' | 'カタログ・CAD' | '設計ツール' | '建築の調べもの' | 'その他';
export const GROUP_ORDER: SearchGroup[] = ['メーカー', '建材・製品', 'カタログ・CAD', '設計ツール', '建築の調べもの', 'その他'];

/** 集計に送る「検索語の種類」(語そのものは送らない。src/lib/trackSpec.ts の TERM_KINDS) */
export type TermKind = 'maker' | 'category' | 'tool' | 'article' | 'resource' | 'other';

export type SearchEntry = {
  label: string;
  /** 右に小さく出す補足(分類名・根拠条文など) */
  sub: string;
  group: SearchGroup;
  kind: TermKind;
  /** URL で開くもの */
  href?: string;
  /** メーカーの公式サイト(別タブで開く) */
  external?: boolean;
  /** 左カラムから開く画面(URL ではなく MainLayout が開く) */
  target?: UserpageTarget;
  /** 資料の有無などの小さな印(例: 商品 / カタログ / CAD) */
  chips?: string[];
  /** メーカーの項目の下に出す、載っている分類への近道 */
  links?: { label: string; href: string }[];
  /** 照合用(そろえた形)。key = 空白あり / ckey = 空白・記号なし */
  key: string;
  ckey: string;
  /** 名前だけの照合用 */
  lkey: string;
};

/** 全角英数→半角、カタカナ→ひらがな、大文字→小文字 */
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** 空白・ハイフン・中黒・株式会社を落とす(YKK AP = YKKAP = ykk-ap) */
export const compact = (s: string) => normalize(s).replace(/株式会社|有限会社|\(株\)|㈱/g, '').replace(/[\s　\-‐－―・･.,、。()（）/]/g, '');

/**
 * 語の言い換え(入力された語 → 索引で使っている語)。そろえた形(ひらがな・小文字)で書く。
 * 左が入力に含まれていたら、右の語でも探す。
 */
const ALIASES: Array<[RegExp, string]> = [
  [/きゃど|dxf|dwg|jww|ず面でーた/, 'cad'],
  [/びむ|revit|archicad/, 'bim cad'],
  [/ぱんふ|しりょう|資料/, 'かたろぐ'],
  [/見本|色見本/, 'さんぷる'],
  [/厚さ|板厚/, '厚'],
  [/まど|窓/, 'さっし'],
  [/がるば/, 'がるばりうむ'],
  [/へーべる|しぽれっくす|軽量気泡/, 'alc'],
  [/あすろっく|めーす|押出成形/, 'ecp'],
  [/ころにある|からーべすと/, 'すれーと'],
  [/くろす/, '壁紙'],
  [/こーきんぐ/, 'しーりんぐ'],
  [/雨漏り|漏水/, '防水'],
  [/防音/, '遮音'],
  [/せっこうぼーど|石膏ぼーど|ぷらすたーぼーど/, 'ぼーど 石膏'],
  [/といれ|便器/, '衛生機器'],
  [/えあこん/, '空調'],
  [/広告|出稿|協賛|すぽんさー|媒体/, '広告掲載'],
  [/といあわせ|問合せ|問い合わせ|連絡先/, 'お問い合わせ'],
];

/**
 * 探すものの種類を言っているだけの語。これだけでは絞らず、どの見出しを上にするかの手がかりにする。
 * 例:「外壁 メーカー」は「外壁」で探して建材を上に、「換気 計算」は「換気」で探して設計ツールを上に。
 */
const HINTS: Array<[RegExp, SearchGroup]> = [
  [/^(めーかー|会社|企業|製造元)$/, '建材・製品'],
  [/^(計算|算定|算出|検討|判定|つーる|しみゅれーしょん)$/, '設計ツール'],
  [/^(とは|意味|解説|基準|規定|早見表|一覧|比較)$/, '建築の調べもの'],
];
/** 資料の種類を言っている語 → その資料の項目を上にする */
const RESOURCE_WORD = /^(cad|bim|かたろぐ|さんぷる|図面|納まり図)$/;

/** 小分類の別名(索引の語に足す)。makers.json の群の名前は自動で足す */
const SUB_ALIASES: Record<string, string> = {
  alc: 'ALC 軽量気泡コンクリート ヘーベル パネル',
  ecp: 'ECP 押出成形セメント板 アスロック',
  金属屋根: 'ガルバリウム鋼板 GL鋼板 立平葺 横葺 板金',
  折板: '折板屋根 ルーフデッキ',
  スレート: 'コロニアル カラーベスト',
  瓦: '粘土瓦 陶器瓦',
  金属サイディング: 'ガルバリウム 外壁',
  窯業サイディング: '窯業系 外壁',
  'aluminum-sash': '窓 アルミ ビル用サッシ',
  'resin-sash': '窓 樹脂 断熱',
  'wood-sash': '窓 木製',
  内装壁壁紙: 'クロス ビニルクロス',
  内装天井ボード: '石膏ボード 岩綿吸音板 ロックウール吸音板 ジプトーン',
  シート防水: '塩ビシート ゴムシート 防水シート',
  ウレタン防水: '塗膜防水',
  建具金物: 'ドアクローザー 丁番 ヒンジ フロアヒンジ 戸車',
  ハンドル: 'レバーハンドル ドアノブ',
  鍵関係: '錠前 シリンダー 電気錠',
  照明: '照明器具 LED ダウンライト',
  空調機: 'エアコン 換気扇 換気設備 全熱交換器',
  衛生機器: '便器 洗面器 トイレ',
  雨どい: '雨樋 軒樋 竪樋 ルーフドレン',
  手摺: '手すり 笠木 ガラス手摺',
  内装手摺: '手すり',
  外構舗装: 'インターロッキング 舗装材 平板',
  雨水桝: '排水桝 側溝',
  外構グレーチング: '側溝 溝蓋',
};

/** 設計ツールの別名 */
const TOOL_ALIASES: Record<string, string> = {
  condensation: '結露 断熱 断熱材 露点 内部結露 防湿',
  'glass-thickness': 'ガラス 厚 耐風圧 板厚',
  'building-rainwater': '雨樋 雨どい ルーフドレン 軒樋 降雨強度',
  'vent-24h': '換気 換気量 シックハウス 換気回数',
  'vent-occupancy': '換気 換気量 必要換気量 在室人数',
  'vent-fire': '換気 換気量 ガス 厨房',
  'duct-sizing': 'ダクト 換気 風量',
  illumination: '照明 照度 ルクス',
  'elec-capacity': '電気 受電 契約電力 変圧器',
  'trunk-size': '幹線 ケーブル 電圧降下',
  handrail: '手すり 手摺 ガラス手摺',
  'exterior-rainwater': '雨水 側溝 排水 管渠',
  pavement: '舗装 アスファルト',
  'fire-equipment': '消防 消火器 スプリンクラー 自動火災報知設備',
  daylight: '採光 窓 有効採光面積',
  plumbing: '給水 排水 管径',
};

const RESOURCE_CHIP: Array<[keyof Pick<MakerRow, 'products' | 'catalog' | 'cad' | 'sample'>, string]> = [
  ['products', '商品'],
  ['catalog', 'カタログ'],
  ['cad', 'CAD'],
  ['sample', 'サンプル'],
];

type Draft = Omit<SearchEntry, 'key' | 'ckey' | 'lkey'> & { words?: string };
const entry = ({ words = '', ...e }: Draft): SearchEntry => {
  const text = `${e.label} ${e.sub} ${words}`;
  return { ...e, key: normalize(text), ckey: compact(text), lkey: compact(e.label) };
};

let cache: SearchEntry[] | null = null;

export function siteIndex(): SearchEntry[] {
  if (cache) return cache;
  const out: SearchEntry[] = [];
  const materialLabel: Record<string, string> = {};
  for (const s of ROUTED_SCREENS) if (s.group === 'material') materialLabel[s.id] = s.label;

  /* ── メーカー(同じ社は 1 件)── */
  type Agg = { name: string; subs: { category: string; sub: string }[]; rows: MakerRow[]; former: Set<string> };
  const byMaker = new Map<string, Agg>();
  for (const [category, key] of Object.entries(MAKERS_KEY)) {
    for (const row of rowsOfKey(key)) {
      // 社名が変わった社は現在の名前で 1 件にまとめ、旧名でも検索に当たるようにする(src/data/makerRenames.ts)
      const id = companyKey(row.name);
      const agg = byMaker.get(id) ?? byMaker.set(id, { name: row.name, subs: [], rows: [], former: new Set<string>() }).get(id)!;
      if (formerMakerName(row.name)) agg.former.add(row.name);
      agg.rows.push(row);
      for (const sub of CATEGORY_SUBCATEGORIES[category] ?? []) {
        if (rowInPage(row, sub) && !agg.subs.some((s) => s.category === category && s.sub === sub)) agg.subs.push({ category, sub });
      }
    }
  }
  for (const agg of byMaker.values()) {
    if (!agg.subs.length) continue; // どの小分類のページにも出ていない社は、開く先が無い
    const cats = [...new Set(agg.subs.map((s) => materialLabel[s.category]))];
    const anchor = `#${makerIdOf(agg.name)}`;
    const openable = (slot: 'products' | 'catalog' | 'cad' | 'sample') => agg.rows.map((r) => r[slot]).find((u) => isOpenable(linkState(u)));
    const chips = RESOURCE_CHIP.filter(([slot]) => openable(slot)).map(([, label]) => label);
    out.push(
      entry({
        label: currentMakerName(agg.name),
        sub: [...agg.former].length ? `旧 ${[...agg.former].join('・')} · ${cats.join('・')}` : cats.join('・'),
        group: 'メーカー',
        kind: 'maker',
        href: `${materialSubPath(agg.subs[0].category, agg.subs[0].sub)}${anchor}`,
        chips,
        links: agg.subs.slice(0, 5).map((s) => ({ label: subcategoryLabel(s.sub), href: `${materialSubPath(s.category, s.sub)}${anchor}` })),
        words: `メーカー ${[...agg.former].join(' ')} ${agg.subs.map((s) => subcategoryLabel(s.sub)).join(' ')}`,
      }),
    );
    // メーカーの公式のカタログ・CAD(開けるリンクだけ。切れているもの・確認中は出さない)
    for (const [slot, label, words] of [
      ['catalog', 'カタログ', 'カタログ 資料'],
      ['cad', 'CAD', 'CAD BIM 図面 データ'],
    ] as const) {
      const url = openable(slot);
      if (url) out.push(entry({ label: `${currentMakerName(agg.name)} の${label === 'CAD' ? ' CAD' : label}`, sub: 'メーカーの公式サイト', group: 'カタログ・CAD', kind: 'resource', href: url, external: true, words: `${words} ${[...agg.former].join(' ')} ${cats.join(' ')}` }));
    }
  }

  /* ── 建材の分類と小分類 ── */
  for (const s of ROUTED_SCREENS) {
    if (s.group !== 'material') continue;
    out.push(entry({ label: s.label, sub: `建材 · ${CATEGORY_SUBCATEGORIES[s.id]?.length ?? 0} 小分類`, group: '建材・製品', kind: 'category', href: `${screenPath(s.id)}/`, words: 'メーカー一覧 建材' }));
  }
  // 「タイル」「その他」「装飾材」のように、分類をまたいで同じ名前の小分類がある。そのときは分類名を添える
  const labelCount = new Map<string, number>();
  for (const subs of Object.values(CATEGORY_SUBCATEGORIES)) for (const id of subs) labelCount.set(subcategoryLabel(id), (labelCount.get(subcategoryLabel(id)) ?? 0) + 1);
  for (const [cat, subs] of Object.entries(CATEGORY_SUBCATEGORIES)) {
    for (const id of subs) {
      const stats = subStats(cat, id);
      const plain = subcategoryLabel(id);
      const label = (labelCount.get(plain) ?? 0) > 1 ? `${plain}(${materialLabel[cat]})` : plain;
      const groups = [...new Set(rowsOfKey(MAKERS_KEY[cat]).filter((r) => rowInPage(r, id) && r.group).map((r) => r.group))].join(' ');
      const words = `${SUB_ALIASES[id] ?? ''} ${groups} ${materialLabel[cat]} メーカー一覧 基本知識`;
      const href = materialSubPath(cat, id);
      out.push(
        entry({
          label,
          sub: `建材 / ${materialLabel[cat] ?? ''}${stats.count ? ` · ${stats.count} 社` : ''}`,
          group: '建材・製品',
          kind: 'category',
          href,
          chips: stats.count ? ['メーカー一覧', '基本知識', ...(stats.cad ? ['CAD'] : [])] : [],
          words,
        }),
      );
      if (stats.cad) out.push(entry({ label: `${label} の CAD を開けるメーカー`, sub: `${materialLabel[cat]} · ${stats.cad} 社`, group: 'カタログ・CAD', kind: 'resource', href: `${href}?filter=cad`, words: `CAD BIM 図面 データ ${words}` }));
      if (stats.catalog) out.push(entry({ label: `${label} のカタログを開けるメーカー`, sub: `${materialLabel[cat]} · ${stats.catalog} 社`, group: 'カタログ・CAD', kind: 'resource', href: `${href}?filter=catalog`, words: `カタログ 資料 ${words}` }));
      if (stats.sample) out.push(entry({ label: `${label} のサンプル窓口があるメーカー`, sub: `${materialLabel[cat]} · ${stats.sample} 社`, group: 'カタログ・CAD', kind: 'resource', href: `${href}?filter=sample`, words: `サンプル 見本 ${words}` }));
    }
  }
  out.push(entry({ label: '建材メーカー一覧', sub: '16 分類・122 小分類の索引', group: '建材・製品', kind: 'category', href: '/materials/', words: '建材 メーカー 検索 カタログ CAD' }));

  /* ── 設計ツール ── */
  for (const c of DESIGN_TOOL_MENU) {
    for (const t of c.subTabs) {
      const href = toolHref(t.id);
      out.push(
        entry({
          label: t.title && t.title !== t.label ? t.title : t.label,
          sub: `設計ツール / ${c.label}`,
          group: '設計ツール',
          kind: 'tool',
          ...(href ? { href } : { target: { menu: 'design-tools', category: c.id, sub: t.id } }),
          words: `${t.label} ${t.description} ${TOOL_ALIASES[t.id] ?? ''} 計算 ツール`,
        }),
      );
    }
  }
  out.push(entry({ label: '計算ツール一覧', sub: '設計ツール', group: '設計ツール', kind: 'tool', href: '/calc/', words: '計算 設計ツール' }));

  /* ── 建築の調べもの ── */
  out.push(entry({ label: '建築の調べもの', sub: '設計情報・材料情報', group: '建築の調べもの', kind: 'article', href: '/lookup/', words: '法規 用語' }));
  out.push(entry({ label: '用途地域 13 種類', sub: '建蔽率・容積率・高さ', group: '建築の調べもの', kind: 'article', href: '/lookup/zone/' }));
  for (const p of designPosts) {
    out.push(entry({ label: p.title.replace(/^【[^】]*】\s*/, ''), sub: `設計情報 · ${p.category}`, group: '建築の調べもの', kind: 'article', href: designInfoHref(p.id), words: (p.tags ?? []).join(' ') }));
  }
  for (const [cat, list] of Object.entries(MATERIAL_INFO_SECTIONS)) {
    for (const s of list) {
      out.push(entry({ label: s.title, sub: `材料情報 · ${cat} · 早見表`, group: '建築の調べもの', kind: 'article', href: materialInfoHref(s.id) }));
    }
  }

  /* ── その他(情報ページ・一般ツール・案内)── */
  for (const s of ROUTED_SCREENS) {
    if (s.group === 'info') out.push(entry({ label: s.label, sub: '情報', group: 'その他', kind: 'other', href: `${screenPath(s.id)}/` }));
  }
  for (const [menu, label] of [
    ['my-calendar', 'Myカレンダー'],
    ['my-tasks', 'Myタスク'],
    ['team-tasks', 'Teamタスク'],
    ['my-regulations', 'My法規'],
    ['yymail', 'yymail'],
    ['yychat', 'yychat'],
    ['contacts', '担当連絡先'],
  ]) {
    out.push(entry({ label, sub: '一般ツール', group: 'その他', kind: 'other', target: { menu } }));
  }
  for (const t of GENERAL_TOOL_MENU) {
    out.push(entry({ label: t.label, sub: '一般ツール', group: 'その他', kind: 'other', target: { menu: 'general-tools', tool: t.id } }));
  }
  out.push(entry({ label: '物件カルテ', sub: '案件ごとの確認項目', group: 'その他', kind: 'other', href: '/karte/' }));
  out.push(entry({ label: '広告掲載のご案内', sub: 'メーカーの方へ', group: 'その他', kind: 'other', href: '/advertise/', words: '広告掲載 掲載希望 出稿 協賛 料金 媒体資料 メーカーの方へ 製品を掲載' }));
  out.push(entry({ label: '媒体資料', sub: '広告掲載 · 印刷・PDF', group: 'その他', kind: 'other', href: '/advertise/media-kit/', words: '広告掲載 メディアキット' }));
  out.push(entry({ label: '掲載情報の訂正・追加', sub: 'リンク切れの報告・無料', group: 'その他', kind: 'other', href: '/advertise/correction/', words: '訂正 修正 リンク切れ カタログ追加 メーカー情報 お問い合わせ' }));
  out.push(entry({ label: 'ご意見・ご要望(お問い合わせ)', sub: 'yaneyuka へのご連絡', group: 'その他', kind: 'other', target: { menu: 'feedback' }, words: 'お問い合わせ 問い合わせ 連絡 不具合 要望' }));
  out.push(entry({ label: '運営者情報・編集方針・広告掲載方針', sub: '合同会社slime', group: 'その他', kind: 'other', href: '/about/', words: '運営会社 会社概要 編集方針 免責' }));
  out.push(entry({ label: 'プライバシーポリシー', sub: 'yaneyuka', group: 'その他', kind: 'other', href: '/privacy/', words: '個人情報 クッキー' }));

  cache = out;
  return out;
}

export type SearchResult = {
  hits: SearchEntry[];
  /** 語を全部は含まないが近いもの(0 件のときの「もしかして」) */
  suggestions: SearchEntry[];
  /** 当たった項目の種類(集計用。語そのものは送らない) */
  term: TermKind | 'mixed' | 'none';
};

/** 入力を語に分け、言い換えを足す。hint = 探す種類だけを言っている語 */
function parseQuery(query: string) {
  const raw = normalize(query).split(/[\s　]+/).filter(Boolean);
  const words: string[][] = []; // 各語について「この中のどれかに当たればよい」
  const boosts = new Set<SearchGroup>();
  let wantsResource = false;
  for (const w of raw) {
    const alts = [w];
    for (const [re, to] of ALIASES) if (re.test(w)) alts.push(...to.split(' '));
    const hint = HINTS.find(([re]) => alts.some((a) => re.test(a)));
    if (hint) {
      boosts.add(hint[1]);
      continue;
    }
    if (alts.some((a) => RESOURCE_WORD.test(a))) wantsResource = true;
    words.push(alts);
  }
  return { raw, words, boosts, wantsResource };
}

const has = (e: SearchEntry, alts: string[]) => alts.some((a) => e.key.includes(a) || e.ckey.includes(compact(a)));

/** 2 文字ずつの重なり(0〜1)。0 件のときに近い項目を探す */
function overlap(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  let hit = 0;
  let all = 0;
  for (let i = 0; i + 1 < a.length; i++) {
    all++;
    if (b.includes(a.slice(i, i + 2))) hit++;
  }
  return all ? hit / all : 0;
}

/**
 * 探す。
 *   1. 語を全部含む項目(語の言い換えを含む)
 *   2. 無ければ、資料の種類の語(CAD・サンプル)を外してもう一度(例:サンプルの窓口が無い分類の「タイル サンプル」)
 *   3. それでも無ければ 0 件。近い項目を suggestions に入れる
 * 並び: メーカー名に当たったものを先頭に、次に名前の頭で当たったもの、名前に当たったもの、補足に当たったもの。
 */
export function searchSite(query: string, limit = 16): SearchResult {
  const { raw, words, boosts, wantsResource } = parseQuery(query);
  const index = siteIndex();
  const whole = compact(query);
  if (!raw.length) return { hits: [], suggestions: [], term: 'none' };

  const run = (ws: string[][], resourceFirst: boolean): Array<[number, number, SearchEntry]> => {
    const scored: Array<[number, number, SearchEntry]> = [];
    // 語が種類の手がかりだけ(「メーカー」「計算」)のときは、その語そのもので探す
    const use = ws.length ? ws : raw.map((w) => [w]);
    index.forEach((e, i) => {
      if (!use.every((alts) => has(e, alts))) return;
      const first = use[0];
      let score = e.lkey === whole ? 0 : first.some((a) => e.lkey.startsWith(compact(a))) ? 1 : first.some((a) => e.lkey.includes(compact(a))) ? 2 : 3;
      // 語が全部名前に入っているものを上に。名前が入力に近い(余分な字が少ない)ほど上
      if (use.every((alts) => alts.some((a) => e.lkey.includes(compact(a))))) score -= 0.5;
      score += Math.min(Math.max(e.lkey.length - whole.length, 0), 30) / 100;
      // 入力がメーカー名そのもの(または名前の頭)なら、メーカーを先頭へ
      if (e.kind === 'maker' && (e.lkey === whole || e.lkey.startsWith(whole) || whole.startsWith(e.lkey))) score -= 1.5;
      // 資料の種類を言っていないのに「◯◯ の CAD」が上に来ないように
      if (e.kind === 'resource') score += resourceFirst ? -0.6 : 1.2;
      if (boosts.has(e.group)) score -= 1.5;
      scored.push([score, i, e]);
    });
    return scored;
  };

  let scored = run(words, wantsResource);
  // 例:「タイル サンプル」。サンプルの窓口を載せている社が無いので、資料の語を外してタイルを出す
  if (!scored.length && wantsResource) scored = run(words.filter((alts) => !alts.some((a) => RESOURCE_WORD.test(a))), false);
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  // 1 つの見出しが結果を埋めつくさないよう、見出しごとに上限を置く
  const per = new Map<SearchGroup, number>();
  const hits: SearchEntry[] = [];
  for (const [, , e] of scored) {
    const n = per.get(e.group) ?? 0;
    if (n >= (e.group === 'メーカー' ? 4 : 5)) continue;
    per.set(e.group, n + 1);
    hits.push(e);
    if (hits.length >= limit) break;
  }

  let suggestions: SearchEntry[] = [];
  if (!hits.length && whole.length >= 2) {
    suggestions = index
      .map((e) => [overlap(whole, e.lkey), e] as const)
      .filter(([s, e]) => s >= 0.5 && e.kind !== 'resource')
      .sort((a, b) => b[0] - a[0])
      .slice(0, 5)
      .map(([, e]) => e);
  }
  // 集計には、先頭に出た項目の種類だけを送る
  const term: SearchResult['term'] = hits.length ? hits[0].kind : 'none';
  return { hits, suggestions, term };
}
