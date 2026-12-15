// サイト内検索(src/lib/siteIndex.ts)を実データで確かめる。
//   node --import ./scripts/lib/register-ts.mjs scripts/test-site-index.ts
import { searchSite, siteIndex, normalize, compact } from '../src/lib/siteIndex.ts';

let bad = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label}${ok ? '' : ` -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};
const top = (q: string, n = 3) => searchSite(q).hits.slice(0, n).map((h) => `${h.group}:${h.label}`);
const first = (q: string) => searchSite(q).hits[0];
const labels = (q: string) => searchSite(q).hits.map((h) => h.label);

/* 監査(2026-12-14)で 0 件だったもの */
check('旭化成建材 → メーカーが先頭', top('旭化成建材', 1), ['メーカー:旭化成建材']);
check('旭化成建材 の行き先は載っている小分類', first('旭化成建材').href, '/exterior-wall/alc/#' + first('旭化成建材').href!.split('#')[1]);
check('YKK AP → メーカーが先頭', top('YKK AP', 1), ['メーカー:YKK AP']);
check('ALC CAD → ALC の CAD を開けるメーカー', top('ALC CAD', 1), ['カタログ・CAD:ALC の CAD を開けるメーカー']);
check('ALC CAD の行き先は CAD で絞った ALC', first('ALC CAD').href, '/exterior-wall/alc/?filter=cad');
check('広告掲載 → 広告掲載のご案内', top('広告掲載', 1), ['その他:広告掲載のご案内']);
check('断熱材 → 早見表だけでなく結露検討も出る', ['主要断熱材一覧（熱伝導率 λ：W/m･K）', '結露検討'].every((l) => labels('断熱材').includes(l)), true);

/* 表記ゆれ */
for (const q of ['YKKAP', 'ykkap', 'ＹＫＫＡＰ', 'ＹＫＫ ＡＰ', 'ykk ap', 'YKK-AP', 'YKK AP株式会社', '株式会社YKK AP']) check(`表記ゆれ「${q}」`, top(q, 1), ['メーカー:YKK AP']);
for (const q of ['ALC', 'ＡＬＣ', 'alc']) check(`表記ゆれ「${q}」`, top(q, 1), ['建材・製品:ALC']);
for (const q of ['ALC CAD', 'ALC ＣＡＤ', 'alc キャド', 'ALC　cad']) check(`表記ゆれ「${q}」`, first(q)?.href, '/exterior-wall/alc/?filter=cad');
check('ひらがな・カタカナ', top('あるみさっし', 1), ['建材・製品:アルミサッシ']);
check('normalize', [normalize('ＹＫＫ　ＡＰ'), compact('YKK-AP 株式会社'), normalize('キャド')], ['ykk ap', 'ykkap', 'きゃど']);

/* 複数キーワード */
check('ALC カタログ', first('ALC カタログ')?.href, '/exterior-wall/alc/?filter=catalog');
check('旭化成建材 CAD → 公式の CAD ページ(外部)', [first('旭化成建材 CAD')?.label, first('旭化成建材 CAD')?.external], ['旭化成建材 の CAD', true]);
check('屋根 ガルバリウム', labels('屋根 ガルバリウム').some((l) => l === '金属屋根' || l === '屋根その他'), true);
check('防水 シート', top('防水 シート', 1), ['建材・製品:シート防水']);
check('断熱材 熱伝導率', top('断熱材 熱伝導率', 1), ['建築の調べもの:主要断熱材一覧（熱伝導率 λ：W/m･K）']);
check('外壁 メーカー → 外壁材(建材)', top('外壁 メーカー', 1), ['建材・製品:外壁材']);
check('換気 計算 → 設計ツール', searchSite('換気 計算').hits.slice(0, 3).every((h) => h.group === '設計ツール'), true);
check('ガラス 厚さ → ガラス厚計算', labels('ガラス 厚さ').includes('ガラス厚計算'), true);
check('タイル サンプル → サンプルの窓口が無くてもタイル(建材)を先に出す', [first('タイル サンプル')?.group, /タイル/.test(first('タイル サンプル')?.label ?? '')], ['建材・製品', true]);
check('同じ名前の小分類には分類名を添える', labels('タイル').filter((l) => l === 'タイル').length, 0);
check('結露 → 結露検討', labels('結露').includes('結露検討'), true);
check('商品名 → 一般名(ヘーベル → ALC)', labels('ヘーベル').includes('ALC'), true);

/* 結果の中身 */
const ykk = first('YKK AP');
check('メーカーに分類と資料の印が付く', [ykk.sub.includes('開口部') || ykk.sub.includes('外壁材'), (ykk.chips ?? []).length > 0, (ykk.links ?? []).length > 0], [true, true, true]);
check('メーカーは同じ社 1 件', searchSite('YKK AP').hits.filter((h) => h.group === 'メーカー' && h.label === 'YKK AP').length, 1);
check('仮の行(掲載準備中)は出ない', siteIndex().filter((e) => e.label.includes('掲載準備中')).length, 0);
check('切れているリンクを公式資料として出さない', siteIndex().filter((e) => e.external).every((e) => /^https?:\/\//.test(e.href!)), true);
check('1 つの見出しが結果を埋めない', Math.max(...['メーカー', '建材・製品', 'カタログ・CAD'].map((g) => searchSite('タイル').hits.filter((h) => h.group === g).length)) <= 5, true);

/* 0 件 */
const none = searchSite('zzzzqqqq');
check('当たらない語は 0 件', [none.hits.length, none.term], [0, 'none']);
check('打ち間違いには近い候補', searchSite('旭化成建財').suggestions.some((s) => s.label === '旭化成建材'), true);
check('空の入力', searchSite('  ').hits.length, 0);

/* 集計に送るのは種類だけ */
check('検索語の種類', [searchSite('旭化成建材').term, searchSite('zzzzqqqq').term], ['maker', 'none']);

console.log(`   索引 ${siteIndex().length} 件(メーカー ${siteIndex().filter((e) => e.kind === 'maker').length})`);
// 社名変更・統合: 旧名でも新名でも同じ 1 件に当たり、現在の名前で出る(src/data/makerRenames.ts)
for (const [oldName, now] of [['大建工業', 'DAIKEN'], ['淀川製鋼所', 'ヨドコウ'], ['東芝エネルギーシステムズ', '東芝']]) {
  const byOld = searchSite(oldName).hits.filter((h) => h.group === 'メーカー');
  const byNew = searchSite(now).hits.filter((h) => h.group === 'メーカー' && h.label === now);
  check(`旧名「${oldName}」で検索 → 「${now}」が出る`, byOld.some((h) => h.label === now), true);
  check(`新名「${now}」で検索 → 1 件`, byNew.length, 1);
}
check('旧名のままの見出しは出さない', ['大建工業', '淀川製鋼所'].flatMap((n) => searchSite(n).hits.filter((h) => h.group === 'メーカー' && h.label === n)).length, 0);

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
