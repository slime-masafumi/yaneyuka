// 媒体資料(/advertise/media-kit/)。2026-12
// ブラウザでそのまま読め、A4 で印刷・PDF 保存できる(ブラウザの「印刷」→「PDF に保存」)。
// 会員登録や個人情報の入力は要らない。公開してよい情報だけを載せる(アクセス数・導入社数・実績は載せない)。
import Link from 'next/link';
import type { Metadata } from 'next';
import { AD_SLOTS } from '@/lib/ads';
import { FLOW, PLANS } from '@/data/advertisePlans';
import { screensInGroup } from '@/lib/siteScreens';
import { CATEGORY_SUBCATEGORIES } from '@/lib/materialCategories';
import { TOOL_PAGES } from '@/lib/designToolPages';
import { totalMakerCount } from '@/lib/makerStats';
import PrintButton from './PrintButton';
import '../advertise.css';
import './media-kit.css';

export const metadata: Metadata = {
  title: '媒体資料(広告掲載のご案内)',
  description: 'yaneyuka の媒体資料。サービス概要、想定利用者、掲載位置、掲載メニュー、効果測定、掲載の流れを A4 で印刷・PDF 保存できます。',
  alternates: { canonical: '/advertise/media-kit/' },
};

/** 資料の版(内容を改めたら日付を変える) */
const EDITION = '2026-12-15';

function Sheet({ no, title, children }: { no: string; title: string; children: React.ReactNode }) {
  return (
    <section className="yy-mkit__sheet">
      <div className="yy-mkit__head">
        <span>{no}</span>
        <h2>{title}</h2>
        <em>yaneyuka 媒体資料</em>
      </div>
      <div className="yy-mkit__body">{children}</div>
      <footer>
        <span>合同会社slime — info@yaneyuka.com</span>
        <span>{EDITION} 版</span>
      </footer>
    </section>
  );
}

export default function MediaKitPage() {
  const mats = screensInGroup('material');
  const subs = mats.reduce((n, m) => n + (CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0), 0);
  return (
    <div className="yy-adv yy-mkit">
      <div className="yy-mkit__bar">
        <p>
          <Link href="/advertise/">‹ 広告掲載のご案内</Link>
        </p>
        <PrintButton />
        <p className="yy-adv-note">A4 縦で 9 枚です。「印刷」から PDF として保存できます。</p>
      </div>

      <section className="yy-mkit__sheet yy-mkit__cover">
        <p className="yy-adv-kicker">MEDIA KIT — {EDITION}</p>
        <h1>
          yaneyuka
          <br />
          媒体資料
        </h1>
        <p className="yy-mkit__coverlede">建材を探す。設計を進める。— 建築実務のためのポータルサイト</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/image/mat/exterior-wall.jpg" alt="" width={1200} height={800} />
        <dl>
          <div>
            <dt>運営</dt>
            <dd>合同会社slime</dd>
          </div>
          <div>
            <dt>URL</dt>
            <dd>https://yaneyuka.com/</dd>
          </div>
          <div>
            <dt>お問い合わせ</dt>
            <dd>info@yaneyuka.com / https://yaneyuka.com/advertise/</dd>
          </div>
        </dl>
      </section>

      <Sheet no="01" title="サービス概要">
        <p>yaneyuka(ヤネユカ)は、建材メーカーの検索、建築設計の計算ツール、法規・材料の調べものを 1 つのサイトで提供する、建築実務のためのポータルサイトです。主な機能は無料・登録なしで利用できます。</p>
        <table className="yy-mkit__table">
          <tbody>
            <tr>
              <th scope="row">建材メーカー一覧</th>
              <td>
                {mats.length} 分類・{subs} 小分類。掲載 {totalMakerCount()} 社(通常掲載・無料)。小分類ごとに商品情報・カタログ・CAD・問い合わせ窓口を 1 つの表で比較
              </td>
            </tr>
            <tr>
              <th scope="row">設計ツール</th>
              <td>結露検討、ガラス厚、採光、換気量、ダクト径、照度、電気容量、雨水排水など {TOOL_PAGES.length + 1} 本の計算ツールを単体ページで公開。根拠条文と計算式を併記</td>
            </tr>
            <tr>
              <th scope="row">建築の調べもの</th>
              <td>設計情報の記事、材料の早見表(ガラス・断熱材・外壁材・鋼材・配管など)、用途地域の解説</td>
            </tr>
            <tr>
              <th scope="row">資料の保存</th>
              <td>メーカー資料箱、最大 5 社を選んでの依頼文作成(各社の公式窓口へ案内)、物件カルテ</td>
            </tr>
            <tr>
              <th scope="row">そのほか</th>
              <td>建築ニュース、新製品情報、イベント・コンペ情報、添景・CAD 素材</td>
            </tr>
          </tbody>
        </table>
        <p className="yy-adv-note">数字は {EDITION} 時点のサイトの掲載内容です。アクセス数は、確かめられた集計がそろってから別紙でお伝えします(本資料には載せていません)。</p>
      </Sheet>

      <Sheet no="02" title="想定利用者と利用シーン">
        <h3>想定している利用者</h3>
        <p>建築士、設計事務所の意匠・構造・設備の担当者、インテリアデザイナー、施工管理者、工務店・建設会社の担当者、建築を学ぶ学生。</p>
        <p className="yy-adv-note">職種ごとの人数・割合は調査していないため、掲載していません。</p>
        <h3>利用シーン</h3>
        <ol className="yy-mkit__scene">
          <li>
            <b>調べる</b>設計上の疑問(結露、換気量、ガラス厚、法規の数値など)を検索し、解説や計算ツールにたどり着く
          </li>
          <li>
            <b>計算する</b>条件を入れて結果を確認する
          </li>
          <li>
            <b>材料を比べる</b>関係する建材の分類で、複数メーカーの資料を見比べる
          </li>
          <li>
            <b>資料を開く</b>メーカーのカタログ・CAD・技術資料を公式サイトで確認する
          </li>
          <li>
            <b>控える・問い合わせる</b>候補を資料箱に残し、必要ならメーカーの窓口へ進む
          </li>
        </ol>
        <p>広告は、この流れを助ける位置にだけ置きます。検索結果・計算結果・法規の判定・通常掲載の並び順は、広告の有無で変わりません。</p>
      </Sheet>

      <Sheet no="03" title="掲載位置">
        <table className="yy-mkit__table">
          <thead>
            <tr>
              <th scope="col">掲載場所</th>
              <th scope="col">表示位置</th>
              <th scope="col">状況</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(AD_SLOTS) as (keyof typeof AD_SLOTS)[]).map((id, i) => (
              <tr key={id}>
                <th scope="row">
                  {String.fromCharCode(65 + i)}　{AD_SLOTS[id].label}
                </th>
                <td>{AD_SLOTS[id].note}</td>
                <td>{id === 'new-products' ? '準備中' : '提供中'}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">G　施工事例紹介</th>
              <td>特集・タイアップ記事</td>
              <td>準備中</td>
            </tr>
          </tbody>
        </table>
        <h3>表示のきまり</h3>
        <ul>
          <li>有料の掲載には、見出しの近くに「広告｜提供 企業名」を必ず表示します。</li>
          <li>ポップアップ、自動で切り替わる広告、画面を覆う固定広告、点滅する広告は使いません。</li>
          <li>計算結果のすぐ上や、計算結果の枠の中には広告を置きません。</li>
          <li>スマートフォンでは、メーカー比較表や本文より先に広告を置きません。</li>
        </ul>
      </Sheet>

      <Sheet no="04" title="製品掲載の見本">
        <p>製品紹介ページ(1 製品 1 ページ)に載せられる項目です。ご提供いただいた項目だけを表示し、空欄は出しません。</p>
        <div className="yy-mkit__cols">
          <ul>
            <li>メーカー名・製品名・シリーズ名</li>
            <li>製品の概要・用途・対応工法</li>
            <li>製品写真・施工事例写真・素材の拡大写真</li>
            <li>断面図・標準納まり図</li>
            <li>材質・寸法・厚さ・重量・色・仕上げ</li>
          </ul>
          <ul>
            <li>認定情報(番号と根拠資料)</li>
            <li>公式カタログ・CAD・BIM・仕様書</li>
            <li>施工要領書・技術資料</li>
            <li>サンプル請求・技術相談の窓口</li>
            <li>情報の提供元・最終確認日</li>
          </ul>
        </div>
        <p>
          見本ページ: https://yaneyuka.com/products/sample-alc-panel/ (架空の製品です)
          <br />
          掲載イメージ: https://yaneyuka.com/advertise/#examples
        </p>
        <p className="yy-adv-note">写真・図・技術資料はメーカーからご提供いただいたものだけを使います。性能値や認定番号は、根拠資料で確かめられるものだけを掲載します。</p>
      </Sheet>

      <Sheet no="05" title="掲載メニュー">
        <table className="yy-mkit__table">
          <thead>
            <tr>
              <th scope="col">メニュー</th>
              <th scope="col">内容</th>
              <th scope="col">料金</th>
            </tr>
          </thead>
          <tbody>
            {PLANS.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  {p.name}
                  {!p.available && '(準備中)'}
                </th>
                <td>
                  {p.summary}
                  <br />
                  {p.items.join(' / ')}
                </td>
                <td>{p.price ?? '個別にお見積り'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="yy-adv-note">料金は、掲載場所・期間・制作の範囲を伺ったうえで個別にお見積りします。通常掲載と掲載情報の訂正は無料です。</p>
      </Sheet>

      <Sheet no="06" title="効果測定">
        <table className="yy-mkit__table">
          <thead>
            <tr>
              <th scope="col">指標</th>
              <th scope="col">数え方</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">表示回数</th>
              <td>広告の画像まで読み込まれた回数。同じページ表示・同じ枠・同じ原稿で 1 回</td>
            </tr>
            <tr>
              <th scope="row">視認表示の回数</th>
              <td>広告の面積の 50% 以上が、前面のタブで連続 1 秒以上見えた回数(当サイトの基準)</td>
            </tr>
            <tr>
              <th scope="row">クリック率</th>
              <td>クリックされた視認表示(視認表示になったあとで 1 回以上押された表示)÷ 視認表示の回数。100% を超えません。視認表示が 0 のときは率を出しません</td>
            </tr>
            <tr>
              <th scope="row">延べクリック・視認前クリック</th>
              <td>押された回数(右クリックは数えません)と、視認表示の条件を満たす前に押された表示の数。率とは別に報告</td>
            </tr>
            <tr>
              <th scope="row">製品ページ・資料への遷移</th>
              <td>来た経路(広告から / 広告に触れたあとの再訪 / 検索エンジン / サイト内検索 / そのほか)で分け、カタログ・CAD・サンプル窓口・技術相談窓口を別々に集計。広告の成果は、広告を押してそのまま来た閲覧と、押してから 30 分以内の資料への遷移だけ</td>
            </tr>
            <tr>
              <th scope="row">保存・比較</th>
              <td>資料箱への保存、比較に選ばれた回数(検討の参考値)</td>
            </tr>
            <tr>
              <th scope="row">未計測</th>
              <td>メーカー側での問い合わせ成立・見積依頼・採用・売上。当サイトからは確認できないため「未計測」と記載し、クリック数から推定しません</td>
            </tr>
          </tbody>
        </table>
        <p>除外するアクセス: 運営者自身の閲覧、確認用の環境、検索エンジンなどの機械的なアクセス、画像の読み込みに失敗した表示、背面のタブでの表示、クッキーの案内で「拒否」を選んだ方の閲覧。</p>
        <p className="yy-adv-note">集計は日ごとの合計だけを保存します。個人を識別する情報、検索に入力された語、物件や顧客の情報は集計に送りません。</p>
      </Sheet>

      <Sheet no="07" title="掲載の流れ">
        <ol className="yy-mkit__flow">
          {FLOW.map((s, i) => (
            <li key={s.title}>
              <span>STEP {String(i + 1).padStart(2, '0')}</span>
              <b>{s.title}</b>
              {s.text}
            </li>
          ))}
        </ol>
      </Sheet>

      <Sheet no="08" title="お問い合わせ">
        <table className="yy-mkit__table">
          <tbody>
            <tr>
              <th scope="row">運営会社</th>
              <td>合同会社slime</td>
            </tr>
            <tr>
              <th scope="row">サイト</th>
              <td>yaneyuka — https://yaneyuka.com/</td>
            </tr>
            <tr>
              <th scope="row">掲載のご相談</th>
              <td>https://yaneyuka.com/advertise/#contact</td>
            </tr>
            <tr>
              <th scope="row">掲載情報の訂正(無料)</th>
              <td>https://yaneyuka.com/advertise/correction/</td>
            </tr>
            <tr>
              <th scope="row">メール</th>
              <td>info@yaneyuka.com</td>
            </tr>
            <tr>
              <th scope="row">方針</th>
              <td>編集方針・広告掲載方針 https://yaneyuka.com/about/</td>
            </tr>
          </tbody>
        </table>
      </Sheet>
    </div>
  );
}
