// 新製品の記事の種類分け(src/lib/productKind.ts)。  node scripts/test-product-kind.ts
import { productKind, isProductNews } from '../src/lib/productKind.ts';

let bad = 0;
const check = (title: string, want: string, desc = '') => {
  const got = productKind(title, desc);
  if (got !== want) bad++;
  console.log(`${got === want ? 'ok ' : 'NG '} ${want.padEnd(9)} ${title}${got === want ? '' : ` -> ${got}`}`);
};
// 監査(2026-12-14)で新製品の先頭に出ていた、製品ではない記事の型
check('工場・倉庫の雨どい洗浄サービスを開始', 'corporate');
check('〇〇ホーム、不動産業へ参入', 'corporate');
check('建材メーカー△△、新工場に 30 億円の設備投資', 'corporate');
check('製造工場の壁面をアートに 地域の学生と共同制作', 'corporate');
check('〇〇、グッドデザイン賞を受賞', 'corporate');
check('住宅設備に関する意識調査の結果を公開', 'corporate');
check('〇〇ショールーム 大阪にオープン', 'corporate');
check('価格改定のお知らせ', 'corporate');
// 製品
check('高断熱サッシ「〇〇」を新発売', 'sale');
check('新製品 金属サイディング「△△」発売のお知らせ', 'new');
check('外壁材「〇〇」に新色 3 色を追加', 'color');
check('フローリング「〇〇」新シリーズを 4 月より発売', 'series');
check('システムキッチン「〇〇」をモデルチェンジ', 'spec');
check('内窓「〇〇」を 2027 年春に発売予定', 'upcoming');
check('2027 年版 総合カタログを発刊', 'catalog');
check('〇〇ビルに外装パネルが採用されました(施工事例)', 'case');
check('屋根材「〇〇」受注開始', 'sale');
check('換気扇の新型モデルを発売', 'new');
// 企業の語と製品の語が両方ある → 製品(新工場で作った新製品の発売など)
check('新工場で生産する新製品「〇〇」を発売', 'new');
// 題に手がかりが無い
check('〇〇株式会社からのお知らせ', 'corporate');
check('高耐久の床材について', 'new', '高耐久の床材「〇〇」を新発売しました。');
console.log(isProductNews('corporate') || isProductNews('case') || !isProductNews('color') ? 'NG  isProductNews' : 'ok  isProductNews');
console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
