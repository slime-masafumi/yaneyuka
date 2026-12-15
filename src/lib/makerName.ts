/**
 * メーカーの社名まわりの小さな関数(仮の行の判定・表記ゆれ・ID)。
 * makers.json を読まないので、どこからでも軽く使える(集計は src/lib/makerStats.ts)。
 */
import { MAKER_RENAMES } from '../data/makerRenames';

/** 実在の会社ではない仮の行(掲載準備中・見本)。社数に入れず、問い合わせ先にも選ばせない */
const PLACEHOLDER = /^(掲載準備中|準備中|サンプル|見本|テスト|ダミー)|(\(仮\)|（仮）)$/;
export const isPlaceholderMaker = (name: string): boolean => PLACEHOLDER.test(name.trim());

/** 社名の表記ゆれをそろえた照合用の形(株式会社の有無・全角半角・空白・大小文字) */
export function normalizeMakerName(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/株式会社|有限会社|合同会社|\(株\)|\(有\)|㈱|㈲/g, '')
    .replace(/[\s　・･.,，、\-‐－―]/g, '')
    .toLowerCase();
}

/** 現在の社名(社名変更・統合があった社は新しい名前。無ければそのまま)。画面に出す名前 */
export const currentMakerName = (name: string): string => MAKER_RENAMES[name]?.current ?? name;
/** 旧社名(掲載している名前が古いときだけ。画面で小さく添える・検索で当てる) */
export const formerMakerName = (name: string): string => (MAKER_RENAMES[name] ? name : '');
/** 同じ会社かどうかを比べる形。旧名の行と新名の行を 1 社として数えるために使う(ID には使わない) */
export const companyKey = (name: string): string => normalizeMakerName(currentMakerName(name));

/**
 * メーカーの ID(集計のキー。社名から決まる。m- + 英数字 7 文字)。
 * ⚠️ 掲載している名前(makers.json の name)から作る。社名が変わっても ID は変えない
 *    (資料箱・問い合わせの記録・利用集計・ページ内の位置が、この値でつながっている。src/data/makerRenames.ts)。
 */
export function makerIdOf(name: string): string {
  let h = 0x811c9dc5;
  for (const ch of normalizeMakerName(name)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `m-${h.toString(36).padStart(7, '0')}`;
}
