// 月次の広告掲載レポートの見本(/advertise/report-sample/)。2026-12-15
// ⚠️ 数値はすべて架空。実際の掲載・アクセス・成果ではない。紙面のどの表にも「見本(架空の数値)」を付ける。
//    実際のレポートは scripts/ad-report.mjs が同じ項目・同じ数え方で作る。項目を変えたら両方を直す。
import Link from 'next/link';
import type { Metadata } from 'next';
import PrintButton from '../media-kit/PrintButton';
import '../advertise.css';
import '../media-kit/media-kit.css';

export const metadata: Metadata = {
  title: '月次レポートの見本(広告掲載)',
  description: '広告を掲載いただいた企業へ毎月お渡しするレポートの見本です。数値はすべて架空で、項目と数え方をご確認いただくためのものです。',
  alternates: { canonical: '/advertise/report-sample/' },
  // 架空の数値を、実績として検索結果に出さない
  robots: { index: false, follow: true },
};

const Sample = () => <p className="yy-mkit__sample">見本 — 数値はすべて架空です</p>;

/** 経路ごとの行(架空)。[閲覧, カタログ, CAD, サンプル窓口, 技術相談窓口] */
const ROUTES: { label: string; kind: string; main?: boolean; n: [number, number, number, number, number] }[] = [
  { label: 'この広告から', kind: '広告の成果', main: true, n: [25, 6, 3, 1, 1] },
  { label: '広告に触れたあとの再訪・30 分を過ぎた操作', kind: '参考', n: [7, 2, 1, 0, 0] },
  { label: '検索エンジンから', kind: '参考', n: [41, 5, 2, 0, 1] },
  { label: 'サイト内検索から', kind: '参考', n: [12, 3, 1, 0, 0] },
  { label: 'そのほか', kind: '参考', n: [18, 2, 0, 0, 0] },
];

function Sheet({ no, title, children }: { no: string; title: string; children: React.ReactNode }) {
  return (
    <section className="yy-mkit__sheet">
      <div className="yy-mkit__head">
        <span>{no}</span>
        <h2>{title}</h2>
        <em>広告掲載レポート(見本)</em>
      </div>
      <div className="yy-mkit__body">{children}</div>
      <footer>
        <span>合同会社slime — info@yaneyuka.com</span>
        <span>見本 — 数値はすべて架空</span>
      </footer>
    </section>
  );
}

export default function ReportSamplePage() {
  return (
    <div className="yy-adv yy-mkit">
      <div className="yy-mkit__bar">
        <p>
          <Link href="/advertise/">‹ 広告掲載のご案内</Link>
        </p>
        <PrintButton />
        <p className="yy-adv-note">A4 縦で 2 枚です。掲載企業へ毎月お渡しするレポートの見本で、数値はすべて架空です。</p>
      </div>

      <Sheet no="01" title="広告掲載レポート(月次)">
        <Sample />
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">掲載企業</th>
              <td>見本建材株式会社(架空の企業です)</td>
            </tr>
            <tr>
              <th scope="row">対象期間</th>
              <td>20XX 年 ○ 月 1 日 〜 末日(日本時間)</td>
            </tr>
            <tr>
              <th scope="row">掲載内容</th>
              <td>建材ページの協賛枠(外壁材 / ALC)1 枠 + 製品紹介ページ 1 製品</td>
            </tr>
            <tr>
              <th scope="row">集計の開始日</th>
              <td>期間の初日より前(期間の全日を計測)。開始日より前の日がある月は、その日を「未計測」と書き、合計に入れません</td>
            </tr>
          </tbody>
        </table>

        <h3>1. 広告の表示とクリック</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <thead>
            <tr>
              <th scope="col">掲載位置</th>
              <th scope="col" className="num">表示</th>
              <th scope="col" className="num">視認表示</th>
              <th scope="col" className="num">クリックされた視認表示</th>
              <th scope="col" className="num">クリック率</th>
              <th scope="col" className="num">延べクリック</th>
              <th scope="col" className="num">視認前クリック</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">建材ページの協賛枠(ALC)</th>
              <td className="num">1,240</td>
              <td className="num">820</td>
              <td className="num">23</td>
              <td className="num">2.8%</td>
              <td className="num">31</td>
              <td className="num">4</td>
            </tr>
          </tbody>
        </table>
        <ul>
          <li>表示 = 広告の画像まで読み込まれた回数。視認表示 = 面積の 50% 以上が前面のタブで連続 1 秒以上見えた回数(当サイトの基準)</li>
          <li>クリック率 = クリックされた視認表示 ÷ 視認表示(23 ÷ 820)。同じ表示を何度押しても 1 と数えるので、100% を超えません</li>
          <li>延べクリックは押された回数(左クリック・中クリック・キーボードの Enter)。右クリックは数えません</li>
          <li>視認前クリック = 視認表示の条件を満たす前に押された表示の数。クリック率には入れません</li>
        </ul>

        <h3>2. 製品紹介ページの閲覧と、資料への遷移</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <thead>
            <tr>
              <th scope="col">来た経路</th>
              <th scope="col" className="num">閲覧</th>
              <th scope="col" className="num">カタログ</th>
              <th scope="col" className="num">CAD</th>
              <th scope="col" className="num">サンプル窓口</th>
              <th scope="col" className="num">技術相談窓口</th>
            </tr>
          </thead>
          <tbody>
            {ROUTES.map((r) => (
              <tr key={r.label} className={r.main ? 'is-main' : undefined}>
                <th scope="row">
                  {r.label}({r.kind})
                </th>
                {r.n.map((v, i) => (
                  <td key={i} className="num">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="yy-adv-note">広告の成果としてお読みいただけるのは、色を付けた「この広告から」の行だけです。ほかの行は、広告と関係なく製品ページが見られた数で、参考としてお出ししています。</p>
      </Sheet>

      <Sheet no="02" title="数え方と、お伝えできないこと">
        <Sample />
        <h3>経路の分け方</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">この広告から</th>
              <td>閲覧 = 広告を押して、そのまま製品紹介ページへ来たもの(広告のクリック 1 回につき 1 回)。資料への遷移 = そのページで、広告を押してから 30 分以内に開かれたもの</td>
            </tr>
            <tr>
              <th scope="row">広告に触れたあとの再訪・30 分を過ぎた操作</th>
              <td>広告を押したあと 30 分以内に、再読み込み・戻る / 進む・別のタブ・URL の直接入力で開き直した閲覧と、30 分を過ぎてから開かれた資料。広告の成果には入れません</td>
            </tr>
            <tr>
              <th scope="row">検索エンジン・サイト内検索</th>
              <td>広告に触れたあとでも、検索から来た閲覧はこちらに入れます(新しい入口を優先)</td>
            </tr>
          </tbody>
        </table>

        <h3>未計測(当サイトからは確認できないもの)</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">問い合わせの成立・見積依頼</th>
              <td>未計測。窓口のページを開いた数(上の表)までが当サイトで数えられる範囲です</td>
            </tr>
            <tr>
              <th scope="row">カタログ・CAD の実際のダウンロード</th>
              <td>未計測。メーカーのサイトへ移ったあとの操作は分かりません</td>
            </tr>
            <tr>
              <th scope="row">製品の採用・売上</th>
              <td>未計測。クリック数からの推定もしません</td>
            </tr>
          </tbody>
        </table>

        <h3>集計から除いているアクセス</h3>
        <ul>
          <li>運営者自身の閲覧、確認用の環境、検索エンジンなどの機械的なアクセス</li>
          <li>画像の読み込みに失敗した表示、背面のタブでの表示</li>
          <li>クッキーの案内で「拒否」を選んだ方の閲覧(拒否の前に端末に残っていた分も送りません)</li>
        </ul>

        <h3>このレポートの読み方</h3>
        <ul>
          <li>「0」は、数えていて 0 回だったこと。「未計測」は、数えていない・数えられないこと。両者を混ぜません</li>
          <li>集計は日ごとの合計だけを保存します。個人を識別する情報、検索に入力された語、物件や顧客の情報は含みません</li>
          <li>表示回数・クリック数・問い合わせ件数の保証はしていません</li>
        </ul>
        <p className="yy-adv-note">この紙面は項目と数え方をご確認いただくための見本です。企業名・期間・数値はすべて架空で、実際の掲載実績ではありません。</p>
      </Sheet>
    </div>
  );
}
