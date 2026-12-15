// メーカー集計のテスト。  node --import ./scripts/lib/register-ts.mjs scripts/test-maker-stats.ts
// 全 122 小分類で、索引(建材トップ)・詳細(見出しと表)・題と構造化データが同じ社数になることを確かめる。
import fs from 'node:fs';
import makers from '../src/data/makers.json' with { type: 'json' };
import { CATEGORY_SUBCATEGORIES, subcategoryLabel } from '../src/lib/materialCategories.ts';
import { MAKERS_KEY, categoryMakerCount, eachSub, isPlaceholderMaker, makerIdOf, normalizeMakerName, rowsOfPage, statsOf, subStats, summarize, totalMakerCount, rowsOfKey } from '../src/lib/makerStats.ts';

let bad = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};
type Row = { name: string; pages: string[]; group: string };
const DATA = makers as unknown as Record<string, Row[]>;

check('小分類は 122', eachSub(() => 1).length, 122);
check('分類は 16', Object.keys(MAKERS_KEY).length, 16);
check('makers.json のキーは全部どれかの分類', Object.keys(DATA).filter((k) => !Object.values(MAKERS_KEY).includes(k)), []);

// 1. 索引と詳細が全小分類で一致する。
//    索引 = subStats(分類 ID, 小分類 ID)。詳細の見出し = mak_*.tsx が渡す page(ID か表示名)で数える
const mismatch: string[] = [];
eachSub((category, sub) => {
  const key = MAKERS_KEY[category];
  const index = subStats(category, sub).count;
  const byId = statsOf(rowsOfPage(key, sub)).count;
  // 群ごとの表(MakerRows)に出る社を全部足して、同じ社を 1 つにした数
  const groups = [...new Set(rowsOfPage(key, sub).map((m) => m.group || ''))];
  const fromTables = summarize(groups.flatMap((g) => rowsOfPage(key, sub, g))).length;
  if (index !== byId || index !== fromTables) mismatch.push(`${category}/${sub}: 索引 ${index} / ID ${byId} / 表 ${fromTables}`);
});
check('全 122 小分類で索引と詳細の社数が一致', mismatch, []);

// 1b. 建材テンプレート(mak_*.tsx)が見出しに渡している page(ID のことも表示名のこともある)で数えても、索引と同じ
{
  const dir = 'src/components/content/leftcolumn-menu';
  const off: string[] = [];
  let pairs = 0;
  for (const file of fs.readdirSync(dir).filter((f) => /^mak_.*\.tsx$/.test(f))) {
    const src = fs.readFileSync(`${dir}/${file}`, 'utf8');
    for (const m of src.matchAll(/<MakerCount category="([^"]+)" page="([^"]+)" \/>/g)) {
      const [, key, page] = m;
      const category = Object.keys(MAKERS_KEY).find((c) => MAKERS_KEY[c] === key)!;
      const sub = (CATEGORY_SUBCATEGORIES[category] || []).find((id) => id === page || subcategoryLabel(id) === page);
      pairs++;
      // siding は左メニューに無い旧画面(金属・窯業サイディングに分かれた)。索引には出ない
      if (!sub && page === 'siding') continue;
      if (!sub) { off.push(`${file}: ${key}/${page} に当たる小分類が無い`); continue; }
      const head = statsOf(rowsOfPage(key, page)).count;
      if (head !== subStats(category, sub).count) off.push(`${file}: ${page} 見出し ${head} / 索引 ${subStats(category, sub).count}`);
    }
  }
  check(`テンプレートの見出し ${pairs} か所が索引と同じ社数`, off, []);
}

// 2. 以前ずれていた分類(監査 2026-12-14)
const n = (c: string, s: string) => subStats(c, s).count;
// 2026-12-15 (4): 屋根材 64 行を公式ページで確かめ、金具だけ・樹脂だけ・瓦の形でない行を外した
check('金属屋根(行 14 → 12 社)', n('roof', '金属屋根'), 12);
check('瓦(行 13 → 13 社)', n('roof', '瓦'), 13);
check('重量シャッター(行 16 → 14 社)', n('opening', 'heavy-shutter'), 14);
check('庇オーニング(行 31 → 26 社)', n('exterior-other', '庇オーニング'), 26);
check('カーペット(行 11 → 9 社)', n('internal-floor', 'カーペット'), 9);
check('内装天井ボード(索引に出ていなかった。2026-12-15 (5) の分類確認で、石膏ボードを自社で作っていない 2 社を外して 4 社)', n('internal-ceiling', '内装天井ボード'), 4);
// 2026-12-15: ALC パネル本体の製造・販売を公式ページで確かめられた 3 社だけ(src/data/maker-classification-review.json)
check('ALC は 3 社', n('exterior-wall', 'alc'), 3);

// 3. 仮の行は数えない・選べない
check('掲載準備中は仮の行', ['掲載準備中', '旭化成建材', 'YKK AP'].map(isPlaceholderMaker), [true, false, false]);
check('仮の行はどの集計にも出ない', eachSub((c, s) => subStats(c, s).makers.filter((m) => isPlaceholderMaker(m.name)).length).reduce((a, b) => a + b, 0), 0);
const raw = new Set(Object.values(DATA).flat().map((m) => m.name));
check('全体の社数 = 社名の種類 − 仮の行 − 表記ゆれ', totalMakerCount() <= raw.size - 1, true);
console.log(`   全体 ${totalMakerCount()} 社(社名の種類 ${raw.size})`);

// 4. 同じ社は 1 社(表記ゆれ)
check('株式会社の有無・全角半角・空白をそろえる', ['YKK AP', 'ＹＫＫ ＡＰ', 'ykkap', 'YKK AP株式会社'].map(normalizeMakerName), ['ykkap', 'ykkap', 'ykkap', 'ykkap']);
check('ID は社名から決まり、表記ゆれでも同じ', makerIdOf('YKK AP') === makerIdOf('ＹＫＫＡＰ') && /^m-[a-z0-9]{7}$/.test(makerIdOf('旭化成建材')), true);
const ids = new Map<string, string>();
const clash: string[] = [];
for (const name of raw) {
  const id = makerIdOf(name);
  const had = ids.get(id);
  if (had && normalizeMakerName(had) !== normalizeMakerName(name)) clash.push(`${had} / ${name}`);
  ids.set(id, name);
}
check('別の社が同じ ID にならない', clash, []);
// 表記ゆれで同じ社と判定された組(確認用に出す)
const byNorm = new Map<string, Set<string>>();
for (const name of raw) (byNorm.get(normalizeMakerName(name)) ?? byNorm.set(normalizeMakerName(name), new Set()).get(normalizeMakerName(name))!).add(name);
const variants = [...byNorm.values()].filter((s) => s.size > 1).map((s) => [...s].join(' = '));
console.log(`   表記ゆれで 1 社にまとめた組: ${variants.length ? variants.join(' / ') : 'なし'}`);

// 5. 分類の社数は、その分類の小分類の社を全部合わせた数以上(小分類に載せていない行もある)
for (const category of Object.keys(CATEGORY_SUBCATEGORIES)) {
  const inSubs = summarize(CATEGORY_SUBCATEGORIES[category].flatMap((s) => rowsOfPage(MAKERS_KEY[category], s))).length;
  if (categoryMakerCount(category) < inSubs) check(`${category} の社数`, categoryMakerCount(category), `>= ${inSubs}`);
}
check('分類の社数は小分類の合計以上', true, true);

// 6. 資料の数は社数を超えない
check('カタログ・CAD の社数 ≦ 社数', eachSub((c, s) => { const t = subStats(c, s); return t.catalog <= t.count && t.cad <= t.count && t.sample <= t.count; }).every(Boolean), true);
check('行は実在メーカーだけ', Object.values(MAKERS_KEY).flatMap(rowsOfKey).some((m) => isPlaceholderMaker(m.name)), false);

// 7. 社名変更・統合(src/data/makerRenames.ts)。2026-12-15
{
  const { companyKey, currentMakerName, formerMakerName } = await import('../src/lib/makerName.ts');
  const { summarize } = await import('../src/lib/makerStats.ts');
  check('画面に出すのは現在の社名', ['淀川製鋼所', '大建工業', '東芝エネルギーシステムズ', '旭トステム外装', 'オーウェンスコーニングジャパン', '旭化成建材'].map(currentMakerName), ['ヨドコウ', 'DAIKEN', '東芝', 'LIXIL', 'オーウェンスコーニング・アジアパシフィック', '旭化成建材']);
  check('旧名を添えるのは、掲載している名前が古い行だけ', [formerMakerName('淀川製鋼所'), formerMakerName('ヨドコウ'), formerMakerName('旭化成建材')], ['淀川製鋼所', '', '']);
  // ID は掲載している名前から作る(資料箱・問い合わせの記録・集計・ページ内の位置を切らない)。値を固定して、うっかり変えたら落ちるようにする
  const legacy = (name: string) => { let h = 0x811c9dc5; for (const ch of normalizeMakerName(name)) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0; } return `m-${h.toString(36).padStart(7, '0')}`; };
  check('社名が変わっても ID は変えない(旧名から作った値のまま)', ['淀川製鋼所', '大建工業', '旭トステム外装'].map(makerIdOf), ['淀川製鋼所', '大建工業', '旭トステム外装'].map(legacy));
  check('旧名の行と新名の行は 1 社に数える', summarize([{ name: '淀川製鋼所', pages: [], group: '', products: '', catalog: '', office: '', contact: '', sample: '', cad: '' }, { name: 'ヨドコウ', pages: [], group: '', products: '', catalog: '', office: '', contact: '', sample: '', cad: '' }]).length, 1);
  check('DAIKEN(旧 大建工業)と、別の会社のダイケンは別に数える', companyKey('大建工業') === companyKey('ダイケン'), false);
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
