// 1 枚の媒体概要(/advertise/summary/)。2026-12-15
// メーカーの担当者が、社内の検討・稟議に添付するための A4 1 枚。媒体資料(9 枚)の要点だけ。
// ⚠️ 公開してよい情報だけを載せる。アクセス数・契約実績・料金の金額・広告の成果は載せない(決まっていない条件を書かない)。
import Link from 'next/link';
import type { Metadata } from 'next';
import { AD_SIDE_PLACEMENT, AD_SLOTS } from '@/lib/ads';
import { FLOW, PLANS } from '@/data/advertisePlans';
import { screensInGroup } from '@/lib/siteScreens';
import { CATEGORY_SUBCATEGORIES } from '@/lib/materialCategories';
import { totalMakerCount } from '@/lib/makerStats';
import PrintButton from '../media-kit/PrintButton';
import { MAIL, SITE, SheetFoot, Url } from '../media-kit/KitParts';
import '../advertise.css';
import '../media-kit/media-kit.css';

export const metadata: Metadata = {
  title: '媒体概要(1 枚・社内検討用)',
  description: 'yaneyuka の広告掲載の要点を A4 1 枚にまとめた媒体概要です。媒体の内容、掲載位置、掲載メニュー、効果測定、お約束しないことを記載しています。',
  alternates: { canonical: '/advertise/summary/' },
};

const EDITION = '2026-12-15';

export default function SummaryPage() {
  const mats = screensInGroup('material');
  const subs = mats.reduce((n, m) => n + (CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0), 0);
  const paid = PLANS.filter((p) => p.paid && p.available);
  return (
    <div className="yy-adv yy-mkit">
      <div className="yy-mkit__bar">
        <p>
          <Link href="/advertise/">‹ 広告掲載のご案内</Link>
        </p>
        <PrintButton />
        <p className="yy-adv-note">A4 縦で 1 枚です。社内でのご検討・稟議の添付にお使いください。</p>
      </div>

      <section className="yy-mkit__sheet yy-mkit__one">
        <div className="yy-mkit__head">
          <span>yaneyuka</span>
          <h2>媒体概要</h2>
          <em>広告掲載のご案内 — 1 枚版</em>
        </div>
        <div className="yy-mkit__body">
          <table className="yy-mkit__table yy-mkit__table--tight">
            <tbody>
              <tr>
                <th scope="row">媒体</th>
                <td>
                  yaneyuka(ヤネユカ) <Url href={`${SITE}/`} /> — 建材検索・建築設計ツール・設計情報を提供する、建築実務のためのポータルサイト
                </td>
              </tr>
              <tr>
                <th scope="row">運営</th>
                <td>
                  合同会社slime(連絡先 <Url href={`mailto:${MAIL}`} />)
                </td>
              </tr>
              <tr>
                <th scope="row">想定する読者</th>
                <td>建築設計者、設備設計者、施工者、建材を選定・比較する実務者</td>
              </tr>
              <tr>
                <th scope="row">掲載内容</th>
                <td>
                  建材 {mats.length} 分類・{subs} 小分類、掲載メーカー {totalMakerCount()} 社({EDITION} 時点のサイトの掲載内容)。設計ツール、法規・設計情報
                </td>
              </tr>
              <tr>
                <th scope="row">掲載位置</th>
                <td>
                  {AD_SLOTS.sidebar.label}(建材の小分類ページ。{AD_SIDE_PLACEMENT})/ {AD_SLOTS.related.label}(比較表の下)/ {AD_SLOTS.product.label}(1 製品 1 ページ)/ {AD_SLOTS.tool.label} / {AD_SLOTS.article.label}
                </td>
              </tr>
              <tr>
                <th scope="row">掲載メニュー</th>
                <td>
                  {paid.map((p) => p.name).join(' / ')}。メーカー一覧への通常掲載と、掲載情報の訂正は無料
                </td>
              </tr>
              <tr>
                <th scope="row">料金・期間</th>
                <td>掲載場所・期間・製品の数・制作の範囲を伺ったうえで、個別にお見積りします。開始日と終了日を決めて掲載し、終了日を過ぎると自動で掲載を終えます</td>
              </tr>
              <tr>
                <th scope="row">広告の表示</th>
                <td>有料の掲載には必ず「広告｜提供 企業名」を付け、通常のメーカー一覧・検索結果・設計ツールの計算結果と区別します。計算結果や一覧の並びが、広告で変わることはありません</td>
              </tr>
              <tr>
                <th scope="row">効果測定</th>
                <td>表示回数、視認表示(面積の 50% 以上が 1 秒以上)、クリックされた視認表示とクリック率、延べクリック、広告から来た製品ページの閲覧、カタログ・CAD・サンプル窓口・技術相談窓口への遷移を、月ごとにご報告します。資料箱への保存・比較の回数はサイト全体の参考値で、広告ごとの成果には含めません</td>
              </tr>
              <tr>
                <th scope="row">お伝えできないこと</th>
                <td>メーカー側での問い合わせ成立・見積依頼・採用・売上は、当サイトからは確認できません(未計測と記載します)</td>
              </tr>
              <tr>
                <th scope="row">お約束しないこと</th>
                <td>表示回数・クリック数・問い合わせ件数・製品の採用は保証しません</td>
              </tr>
              <tr>
                <th scope="row">個人情報</th>
                <td>集計は日ごとの合計だけを保存し、個人を識別しません。クッキーの案内で「拒否」を選んだ方の閲覧は数えません</td>
              </tr>
              <tr>
                <th scope="row">アクセス数</th>
                <td>この資料には載せていません。確かめられた集計がそろってから、別紙でお伝えします</td>
              </tr>
              <tr>
                <th scope="row">掲載までの流れ</th>
                <td>{FLOW.map((s) => s.title).join(" → ")}</td>
              </tr>
              <tr>
                <th scope="row">詳しい資料</th>
                <td>
                  広告掲載のご案内 <Url href={`${SITE}/advertise/`} /> / 媒体資料(9 枚) <Url href={`${SITE}/advertise/media-kit/`} /> / 月次レポートの見本 <Url href={`${SITE}/advertise/report-sample/`} /> / ご相談 <Url href={`${SITE}/advertise/#contact`} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <SheetFoot edition={EDITION} page={1} total={1} />
      </section>
    </div>
  );
}
