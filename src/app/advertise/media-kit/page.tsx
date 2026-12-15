// 媒体資料(/advertise/media-kit/)。2026-12
// ブラウザでそのまま読め、A4 で印刷・PDF 保存できる(ブラウザの「印刷」→「PDF に保存」)。
// 会員登録や個人情報の入力は要らない。公開してよい情報だけを載せる(アクセス数・導入社数・実績・未決定の料金は載せない)。
//
// 画面の写真(2・4・5 枚目)と QR コードは scripts/make-media-kit-assets.mjs が作る(本番のビルドを開いて撮る)。
// 写真に写る広告は掲載見本(架空の会社・製品)。サイトの見た目を変えたら撮り直す。
import Link from 'next/link';
import type { Metadata } from 'next';
import { AD_SIDE_PLACEMENT, AD_SLOTS } from '@/lib/ads';
import { FLOW, PLANS } from '@/data/advertisePlans';
import { REPORT_SAMPLE } from '@/data/reportSample';
import shots from '@/data/mediaKitShots.json';
import { screensInGroup } from '@/lib/siteScreens';
import { CATEGORY_SUBCATEGORIES } from '@/lib/materialCategories';
import { CALC_TOOL_COUNT, WORKSPACE_TOOLS } from '@/lib/designToolPages';
import { totalMakerCount } from '@/lib/makerStats';
import PrintButton from './PrintButton';
import { MAIL, SITE, SheetFoot, ShotFigure, Url, type Shot } from './KitParts';
import '../advertise.css';
import './media-kit.css';

export const metadata: Metadata = {
  title: '媒体資料(広告掲載のご案内)',
  description: 'yaneyuka の媒体資料。サービス概要、想定利用者、掲載位置の画面、製品紹介ページの見本、掲載メニュー、月次レポートの見本、掲載の流れを A4 で印刷・PDF 保存できます。',
  alternates: { canonical: '/advertise/media-kit/' },
};

/** 資料の版(内容を改めたら日付を変える) */
const EDITION = '2026-12-15';
const TOTAL = 9;
const SHOTS = shots as unknown as Record<'home' | 'alcPc' | 'alcNote' | 'alcSp' | 'product', Shot>;
const SAMPLE_NOTE = '写真の中の広告・製品は掲載見本です(架空の会社・架空の製品)。';

function Sheet({ page, title, children }: { page: number; title: string; children: React.ReactNode }) {
  return (
    <section className="yy-mkit__sheet">
      <div className="yy-mkit__head">
        <span>{String(page).padStart(2, '0')}</span>
        <h2>{title}</h2>
        <em>yaneyuka 媒体資料</em>
      </div>
      <div className="yy-mkit__body">{children}</div>
      <SheetFoot edition={EDITION} page={page} total={TOTAL} />
    </section>
  );
}

export default function MediaKitPage() {
  const mats = screensInGroup('material');
  const subs = mats.reduce((n, m) => n + (CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0), 0);
  const R = REPORT_SAMPLE;
  return (
    <div className="yy-adv yy-mkit">
      <div className="yy-mkit__bar">
        <p>
          <Link href="/advertise/">‹ 広告掲載のご案内</Link>
        </p>
        <PrintButton />
        <p className="yy-adv-note">A4 縦で {TOTAL} 枚です。「印刷」から PDF として保存できます。</p>
      </div>

      {/* 1 表紙 */}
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
        <p className="yy-mkit__concept">設計者が材料を比べ、計算し、資料を開く。その流れの中で、御社の製品情報・カタログ・CAD・技術相談窓口へ案内します。</p>
        <dl>
          <div>
            <dt>運営</dt>
            <dd>合同会社slime</dd>
          </div>
          <div>
            <dt>URL</dt>
            <dd>
              <Url href={`${SITE}/`} />
            </dd>
          </div>
          <div>
            <dt>お問い合わせ</dt>
            <dd>
              <Url href={`mailto:${MAIL}`} /> / <Url href={`${SITE}/advertise/`} />
            </dd>
          </div>
        </dl>
        <SheetFoot edition={EDITION} page={1} total={TOTAL} />
      </section>

      {/* 2 サービス概要とトップ画面 */}
      <Sheet page={2} title="サービス概要">
        <p>yaneyuka(ヤネユカ)は、建材メーカーの検索、建築設計の計算ツール、法規・材料の調べものを 1 つのサイトで提供する、建築実務のためのポータルサイトです。主な機能は無料・登録なしで利用できます。</p>
        <ShotFigure shot={SHOTS.home} alt="yaneyuka のトップ画面" caption="トップ画面(PC)" className="yy-mkit__shot--wide" />
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">建材メーカー一覧</th>
              <td>
                {mats.length} 分類・{subs} 小分類。掲載 {totalMakerCount()} 社(通常掲載・無料)。小分類ごとに商品情報・カタログ・CAD・問い合わせ窓口を 1 つの表で比較
              </td>
            </tr>
            <tr>
              <th scope="row">設計ツール</th>
              <td>結露検討、ガラス厚、採光、換気量、ダクト径、照度、電気容量、雨水排水など {CALC_TOOL_COUNT} 本の計算ツールを公開。根拠条文と計算式を併記</td>
            </tr>
            <tr>
              <th scope="row">建築の調べもの</th>
              <td>設計情報の記事、材料の早見表(ガラス・断熱材・外壁材・鋼材・配管など)、用途地域の解説</td>
            </tr>
            <tr>
              <th scope="row">資料の保存</th>
              <td>
                メーカー資料箱、最大 5 社を選んでの依頼文作成(各社の公式窓口へ案内)。物件を管理する機能 {WORKSPACE_TOOLS.length} 種({WORKSPACE_TOOLS.map((t) => t.label).join('・')})
              </td>
            </tr>
            <tr>
              <th scope="row">そのほか</th>
              <td>建築ニュース、新製品情報、イベント・コンペ情報、添景・CAD 素材</td>
            </tr>
          </tbody>
        </table>
        <p className="yy-adv-note">数字は {EDITION} 時点のサイトの掲載内容です。アクセス数は、確かめられた集計がそろってから別紙でお伝えします(本資料には載せていません)。</p>
      </Sheet>

      {/* 3 想定利用者と利用の流れ */}
      <Sheet page={3} title="想定利用者と、設計者の利用の流れ">
        <h3>想定している利用者</h3>
        <p>建築士、設計事務所の意匠・構造・設備の担当者、インテリアデザイナー、施工管理者、工務店・建設会社の担当者、建築を学ぶ学生。</p>
        <p className="yy-adv-note">職種ごとの人数・割合は調査していないため、掲載していません。</p>
        <h3>設計者の利用の流れと、広告が出る場所</h3>
        <ol className="yy-mkit__journey">
          <li>
            <span>01</span>
            <b>調べる</b>
            <p>設計上の疑問(結露、換気量、ガラス厚、法規の数値など)を検索し、解説や計算ツールにたどり着く</p>
            <em>{AD_SLOTS.article.label}</em>
          </li>
          <li>
            <span>02</span>
            <b>計算する</b>
            <p>条件を入れて結果を確認する</p>
            <em>{AD_SLOTS.tool.label}(計算結果とは別の欄)</em>
          </li>
          <li>
            <span>03</span>
            <b>材料を比べる</b>
            <p>関係する建材の小分類で、複数メーカーの資料を 1 つの表で見比べる</p>
            <em>
              {AD_SLOTS.sidebar.label} / {AD_SLOTS.related.label}
            </em>
          </li>
          <li>
            <span>04</span>
            <b>資料を開く</b>
            <p>製品の仕様を確かめ、メーカーのカタログ・CAD・技術資料を公式サイトで開く</p>
            <em>{AD_SLOTS.product.label}</em>
          </li>
          <li>
            <span>05</span>
            <b>控える・問い合わせる</b>
            <p>候補を資料箱に残し、必要ならメーカーの窓口へ進む</p>
            <em>メーカーの公式窓口へ(当サイトは仲介しません)</em>
          </li>
        </ol>
        <p>広告は、この流れを助ける位置にだけ置きます。検索結果・計算結果・法規の判定・通常掲載の並び順は、広告の有無で変わりません。</p>
        <h3>表示のきまり</h3>
        <ul>
          <li>有料の掲載には、見出しの近くに「広告｜提供 企業名」を必ず表示します。</li>
          <li>ポップアップ、自動で切り替わる広告、画面を覆う固定広告、点滅する広告は使いません。</li>
          <li>計算結果のすぐ上や、計算結果の枠の中には広告を置きません。</li>
          <li>メーカー比較表や本文より先に広告を置きません(表の横に置けない幅の画面では、表の下に出します)。</li>
        </ul>
      </Sheet>

      {/* 4 掲載位置(画面の写真) */}
      <Sheet page={4} title="掲載位置 — 建材ページの協賛枠">
        <p>建材の小分類ページ(例: 外壁材 / ALC)。{AD_SIDE_PLACEMENT}に出ます。</p>
        <div className="yy-mkit__shots">
          <div className="yy-mkit__shotcol">
            <ShotFigure shot={SHOTS.alcPc} alt="PC の建材ページ。メーカー比較表の横に協賛枠" caption="PC(幅 1440px)— 表の横" />
            <ShotFigure shot={SHOTS.alcNote} alt="幅の狭いノート PC の建材ページ。メーカー比較表の下に協賛枠" caption="狭いノート PC・タブレット(幅 1280px)— 表の下" />
          </div>
          <ShotFigure shot={SHOTS.alcSp} alt="スマートフォンの建材ページ。メーカー比較表の下に協賛枠" caption="スマートフォン(幅 390px)— 表の下" className="yy-mkit__shot--sp" />
        </div>
        <p className="yy-adv-note">{SAMPLE_NOTE}</p>
        <table className="yy-mkit__table yy-mkit__table--tight">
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
                <td>{id === 'sidebar' ? '建材の分類・小分類ページ(上の写真)' : AD_SLOTS[id].note}</td>
                <td className="yy-mkit__nowrap">{id === 'new-products' ? '準備中' : '提供中'}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">G　施工事例紹介</th>
              <td>特集・タイアップ記事</td>
              <td className="yy-mkit__nowrap">準備中</td>
            </tr>
          </tbody>
        </table>
      </Sheet>

      {/* 5 製品紹介ページの見本 */}
      <Sheet page={5} title="製品紹介ページの見本">
        <div className="yy-mkit__split">
          <ShotFigure shot={SHOTS.product} alt="製品紹介ページの見本(架空の製品)" caption="製品紹介ページ(1 製品 1 ページ)" />
          <div>
            <p>ご提供いただいた項目だけを表示し、空欄は出しません。</p>
            <h3>載せられる項目</h3>
            <ul>
              <li>メーカー名・製品名・シリーズ名</li>
              <li>製品の概要・用途・対応工法</li>
              <li>製品写真・施工事例写真・素材の拡大写真</li>
              <li>断面図・標準納まり図</li>
              <li>材質・寸法・厚さ・重量・色・仕上げ</li>
              <li>認定情報(番号と根拠資料)</li>
              <li>公式カタログ・CAD・BIM・仕様書</li>
              <li>施工要領書・技術資料</li>
              <li>サンプル請求・技術相談の窓口</li>
              <li>情報の提供元・最終確認日</li>
            </ul>
            <p>
              見本ページ
              <br />
              <Url href={`${SITE}/products/sample-alc-panel/`} />
            </p>
          </div>
        </div>
        <p className="yy-adv-note">
          {SAMPLE_NOTE}
          写真・図・技術資料はメーカーからご提供いただいたものだけを使います。性能値や認定番号は、根拠資料で確かめられるものだけを掲載します。
        </p>
      </Sheet>

      {/* 6 掲載メニューと料金 */}
      <Sheet page={6} title="掲載メニューと料金">
        <table className="yy-mkit__table yy-mkit__plans">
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
                  {!p.available && <em>準備中</em>}
                </th>
                <td>
                  {p.summary}
                  <ul>
                    {p.items.map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                  </ul>
                </td>
                <td className="yy-mkit__price">{p.price ?? '個別にお見積り'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>料金と掲載期間</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">料金</th>
              <td>掲載場所・期間・制作の範囲を伺ったうえで、個別にお見積りします。通常掲載と掲載情報の訂正は無料です</td>
            </tr>
            <tr>
              <th scope="row">掲載期間</th>
              <td>開始日と終了日をご相談のうえ決めます。終了日を過ぎると自動で掲載を終えます</td>
            </tr>
            <tr>
              <th scope="row">内容の変更</th>
              <td>リンク切れや誤りの訂正は随時行います。写真や文面の差し替えの条件は、お見積りの際に取り決めます</td>
            </tr>
            <tr>
              <th scope="row">お約束しないこと</th>
              <td>表示回数・クリック数・問い合わせ件数・製品の採用は保証しません</td>
            </tr>
          </tbody>
        </table>
      </Sheet>

      {/* 7 月次レポートの見本 */}
      <Sheet page={7} title="月次レポートの見本">
        <p className="yy-mkit__sample">見本 — 数値はすべて架空です</p>
        <p>掲載いただいた企業へ、月ごとに次の形でご報告します(見本の全体: <Url href={`${SITE}/advertise/report-sample/`} />)。</p>
        <h3>広告の表示とクリック</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <thead>
            <tr>
              <th scope="col">掲載位置</th>
              <th scope="col" className="num">表示</th>
              <th scope="col" className="num">視認表示</th>
              <th scope="col" className="num">クリックされた視認表示</th>
              <th scope="col" className="num">クリック率</th>
              <th scope="col" className="num">延べクリック</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{R.ad.place}</th>
              <td className="num">{R.ad.impression.toLocaleString('ja-JP')}</td>
              <td className="num">{R.ad.viewable}</td>
              <td className="num">{R.ad.viewedClick}</td>
              <td className="num">{R.ad.rate}</td>
              <td className="num">{R.ad.click}</td>
            </tr>
          </tbody>
        </table>
        <h3>製品紹介ページの閲覧と、資料への遷移</h3>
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
            {R.routes.map((r) => (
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
        <h3>ご報告する指標と、数え方</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">表示・視認表示</th>
              <td>表示 = 広告の画像まで読み込まれた回数。視認表示 = 面積の 50% 以上が前面のタブで連続 1 秒以上見えた回数(当サイトの基準)</td>
            </tr>
            <tr>
              <th scope="row">クリック率</th>
              <td>クリックされた視認表示(視認表示になったあとで 1 回以上押された表示)÷ 視認表示。100% を超えません。右クリックは数えません</td>
            </tr>
            <tr>
              <th scope="row">広告の成果</th>
              <td>広告のリンクから着いたと確かめられた製品ページの閲覧(1 回かぎりの合い札で照合。広告のクリック 1 回につき 1 回)と、押してから 30 分以内の資料への遷移。直接の入力・ほかのサイト・検索から来た閲覧は入れません</td>
            </tr>
            <tr>
              <th scope="row">ご報告しないもの</th>
              <td>メーカー側での問い合わせ成立・見積依頼・採用・売上(当サイトからは確認できないため「未計測」と記載)。資料箱への保存・比較に選ばれた回数は、メーカー単位のサイト全体の参考値で、広告ごとの成果としては報告しません</td>
            </tr>
          </tbody>
        </table>
        <p className="yy-adv-note">除外: 運営者自身の閲覧、確認用の環境、機械的なアクセス、背面のタブでの表示、クッキーの案内で「拒否」を選んだ方の閲覧。集計は日ごとの合計だけで、個人を識別しません。</p>
      </Sheet>

      {/* 8 掲載の流れ・必要な素材 */}
      <Sheet page={8} title="掲載までの流れと、ご用意いただくもの">
        <ol className="yy-mkit__flow">
          {FLOW.map((s, i) => (
            <li key={s.title}>
              <span>STEP {String(i + 1).padStart(2, '0')}</span>
              <b>{s.title}</b>
              {/* li の直下は STEP・題・説明の 3 つだけにする(列が 3 つのグリッド)。
                  2026-12-15: 説明の文とリンクを li の直下に並べていて、それぞれが別のマスに入り、URL が STEP の列へ回り込んでいた */}
              <div className="yy-mkit__flowtext">
                {/* 1 つ目の文は広告案内のページ向け(「このページのフォーム」)なので、紙の資料では行き先を書く */}
                {i === 0 ? (
                  <>
                    掲載のご相談フォーム(<Url href={`${SITE}/advertise/#contact`} />)、またはメール(<Url href={`mailto:${MAIL}`} />)でご連絡ください。
                  </>
                ) : (
                  s.text
                )}
              </div>
            </li>
          ))}
        </ol>
        <h3>ご用意いただくもの</h3>
        <table className="yy-mkit__table yy-mkit__table--tight">
          <tbody>
            <tr>
              <th scope="row">協賛枠</th>
              <td>製品写真 1 点、製品名、見出し、短い説明文、提供企業名(広告の表示に必ず出します)、リンク先</td>
            </tr>
            <tr>
              <th scope="row">製品紹介ページ</th>
              <td>製品の概要・用途、写真、仕様(材質・寸法など)、認定情報と根拠資料、公式カタログ・CAD・技術資料の URL、サンプル請求・技術相談の窓口の URL</td>
            </tr>
            <tr>
              <th scope="row">掲載の条件</th>
              <td>掲載したい建材の分類・小分類、関連させたい設計ツール・記事、掲載の開始日と終了日</td>
            </tr>
          </tbody>
        </table>
        <p className="yy-adv-note">写真・図・資料は、使用の許諾をお持ちのものをご提供ください。画像の大きさや形式は、掲載場所が決まった段階でご案内します。</p>
      </Sheet>

      {/* 9 お問い合わせ・運営会社 */}
      <Sheet page={9} title="お問い合わせ・運営会社">
        <div className="yy-mkit__contact">
          <div>
            <p className="yy-mkit__contactlead">掲載のご相談は、フォームまたはメールでお寄せください。掲載したい場所や分類が決まっていなくても、ご相談いただけます。</p>
            <table className="yy-mkit__table">
              <tbody>
                <tr>
                  <th scope="row">掲載のご相談</th>
                  <td>
                    <Url href={`${SITE}/advertise/#contact`} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">メール</th>
                  <td>
                    <Url href={`mailto:${MAIL}`} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">掲載情報の訂正(無料)</th>
                  <td>
                    <Url href={`${SITE}/advertise/correction/`} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <figure className="yy-mkit__qr">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/image/advertise/qr-advertise-contact.svg" alt="掲載のご相談ページの QR コード" width={220} height={220} />
            <figcaption>
              掲載のご相談ページ
              <br />
              yaneyuka.com/advertise/#contact
            </figcaption>
          </figure>
        </div>
        <h3>運営会社</h3>
        <table className="yy-mkit__table">
          <tbody>
            <tr>
              <th scope="row">運営会社</th>
              <td>合同会社slime</td>
            </tr>
            <tr>
              <th scope="row">サイト</th>
              <td>
                yaneyuka(ヤネユカ) <Url href={`${SITE}/`} />
              </td>
            </tr>
            <tr>
              <th scope="row">編集方針・広告掲載方針</th>
              <td>
                <Url href={`${SITE}/about/`} />
              </td>
            </tr>
            <tr>
              <th scope="row">プライバシーポリシー</th>
              <td>
                <Url href={`${SITE}/privacy/`} />
              </td>
            </tr>
            <tr>
              <th scope="row">関連資料</th>
              <td>
                1 枚の媒体概要 <Url href={`${SITE}/advertise/summary/`} />
                <br />
                月次レポートの見本 <Url href={`${SITE}/advertise/report-sample/`} />
              </td>
            </tr>
          </tbody>
        </table>
      </Sheet>
    </div>
  );
}
