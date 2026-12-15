// 広告掲載のご案内(/advertise/)。2026-12
// 建材メーカー・設備メーカーの販促・マーケティング担当の方に向けたページ。
// 2026-12 まで掲載の相談には URL が無く(/register/ は 404)、建材ページの「掲載希望はコチラ」から
// 画面だけ切り替えていた。ここを正式な入口にし、元のページの分類・小分類・掲載位置をクエリで引き継ぐ。
//
// ⚠️ ここに書くのは、いま実際に提供できることだけ。準備中のものは「準備中」と書く。
//    アクセス数・導入社数・利用者の声・実績は載せない(確かめられる数字が無い)。料金は src/data/advertisePlans.ts。
import Link from 'next/link';
import type { Metadata } from 'next';
import { AdvertiseForm } from '@/components/content/ContactForms';
import { AD_SIDE_PLACEMENT, AD_SLOTS } from '@/lib/ads';
import { FIRST_TIME, MATERIALS, QUOTE_FACTORS, FLOW, PLANS } from '@/data/advertisePlans';
import { AdvertiseExamples, AdvertiseViewTracker, HashScroll } from './AdvertiseClient';
import './advertise.css';

const DESCRIPTION =
  'yaneyuka は建材検索・建築設計ツール・設計情報をまとめた建築実務のポータルサイトです。建材メーカー・設備メーカー向けに、掲載できる場所、掲載メニュー、効果の確認方法、掲載までの流れをご案内します。';

export const metadata: Metadata = {
  title: '広告掲載のご案内(建材メーカー・設備メーカーの方へ)',
  description: DESCRIPTION,
  alternates: { canonical: '/advertise/' },
  openGraph: { title: '広告掲載のご案内 | yaneyuka', description: DESCRIPTION, type: 'website', url: '/advertise/' },
};

/** 掲載できる場所。status: live = 提供中 / soon = 準備中 */
const PLACES: { code: string; title: string; where: string; shows: string; purpose: string; to: string; metrics: string; status: 'live' | 'soon' }[] = [
  { code: 'A', title: AD_SLOTS.sidebar.label, where: `建材の分類・小分類ページ。${AD_SIDE_PLACEMENT}`, shows: '製品写真・製品名・短い説明・提供企業名', purpose: '材料を比較している設計者に製品を知ってもらう', to: '製品紹介ページ、または公式サイト', metrics: '表示・視認表示・クリック', status: 'live' },
  { code: 'B', title: AD_SLOTS.related.label, where: '小分類ページのメーカー比較表の下', shows: '製品写真・製品名・短い説明・提供企業名', purpose: '同じ小分類の製品として比較検討に入れてもらう', to: '製品紹介ページ', metrics: '表示・視認表示・クリック', status: 'live' },
  { code: 'C', title: AD_SLOTS.product.label, where: '1 製品 1 ページ(/products/…)', shows: '写真・用途・仕様・認定情報・公式カタログ / CAD / 技術資料 / 問い合わせ窓口へのリンク', purpose: '設計者が仕様と資料を 1 か所で確認できるようにする', to: '公式カタログ・CAD・技術相談窓口', metrics: 'ページの閲覧・資料ごとの遷移', status: 'live' },
  { code: 'D', title: AD_SLOTS.tool.label, where: '設計ツール(結露検討・ガラス厚・換気量など)の計算結果とは別の欄「この後に確認する資料」', shows: '製品名・短い説明・提供企業名', purpose: '計算を終えて材料を決める段階の設計者に資料を案内する', to: '製品紹介ページ', metrics: '表示・視認表示・クリック', status: 'live' },
  { code: 'E', title: AD_SLOTS.article.label, where: '建築の調べもの(設計情報の記事・材料の早見表)の末尾', shows: '製品名・短い説明・提供企業名', purpose: '材料や工法を調べている設計者に関連製品を案内する', to: '製品紹介ページ', metrics: '表示・視認表示・クリック', status: 'live' },
  { code: 'F', title: '新製品紹介', where: '新製品の一覧', shows: '製品写真・発売情報・提供企業名', purpose: '発売・仕様変更を設計者に知らせる', to: '製品紹介ページ、または公式の発表', metrics: '—', status: 'soon' },
  { code: 'G', title: '施工事例紹介', where: '特集・タイアップ記事', shows: '事例写真・採用製品・提供企業名', purpose: '採用後の姿を設計者に見せる', to: '製品紹介ページ', metrics: '—', status: 'soon' },
];

/** 測定できること(上から、いま数えているもの) */
const METRICS: { name: string; note: string; state: '計測' | '参考' | '未計測' }[] = [
  { name: '広告の表示回数', note: '広告の画像まで読み込まれた回数', state: '計測' },
  { name: '視認表示の回数', note: '広告の面積の 50% 以上が、前面のタブで 1 秒以上見えた回数(当サイトの基準)', state: '計測' },
  { name: 'クリックされた視認表示・クリック率', note: '視認表示になったあとで 1 回以上押された表示の数。クリック率 = クリックされた視認表示 ÷ 視認表示(100% を超えません)', state: '計測' },
  { name: '延べクリック数・視認前のクリック', note: '押された回数(左クリック・中クリック・キーボードの Enter。右クリックは数えません)と、視認表示の条件を満たす前に押された表示の数。視認前に押されただけの表示は、クリック率に入れません', state: '計測' },
  { name: '製品紹介ページの閲覧数', note: '来た経路(広告から / 広告に触れたあとの再訪 / 検索エンジンから / サイト内検索から / そのほか)で分けます。広告の成果として報告するのは、広告のリンクから着いたことを確かめられた製品ページの閲覧(リンクに付けた 1 回かぎりの合い札で照合。押してから 2 分以内。別のタブで開いた場合を含む。広告のクリック 1 回につき 1 回)だけです', state: '計測' },
  { name: 'カタログ・CAD・サンプル窓口・技術相談窓口への遷移数', note: '資料の種類ごと・来た経路ごとに分けて数えます。広告の成果に入れるのは、広告を押してから 30 分以内に開かれたものだけです', state: '計測' },
  { name: '資料箱への保存数・比較に選ばれた回数', note: 'メーカー単位で数えている、サイト全体の参考値です。広告ごとの成果としては、月次のレポートに載せません', state: '参考' },
  { name: 'メーカー側での問い合わせ成立・見積依頼・製品の採用・売上', note: '当サイトからは確認できません。クリック数から推定もしません', state: '未計測' },
];

const FAQ: { q: string; a: React.ReactNode; text: string }[] = [
  { q: 'どのようなメーカーが掲載できますか。', text: '建築で使う建材・設備・関連製品を扱う企業が対象です。掲載内容は広告掲載方針に沿って確認します。', a: <>建築で使う建材・設備・関連製品を扱う企業が対象です。掲載内容は<Link href="/about/#ad-policy">広告掲載方針</Link>に沿って確認します。</> },
  { q: '通常掲載と広告掲載の違いは何ですか。', text: '通常掲載は、建材メーカー一覧に社名と公式の窓口へのリンクを載せるもので、費用はかかりません。広告掲載は「広告｜提供 企業名」の表示を付けて、製品の写真や仕様を紹介するものです。通常掲載の並び順、検索結果、計算ツールの結果は、広告の有無で変わりません。', a: <>通常掲載は、建材メーカー一覧に社名と公式の窓口へのリンクを載せるもので、費用はかかりません。広告掲載は「広告｜提供 企業名」の表示を付けて、製品の写真や仕様を紹介するものです。通常掲載の並び順、検索結果、計算ツールの結果は、広告の有無で変わりません。</> },
  { q: '掲載中のメーカー情報を訂正できますか。', text: 'できます。費用はかかりません。掲載情報の訂正・追加のフォームからご連絡ください。内容を確認したうえで反映します。', a: <>できます。費用はかかりません。<Link href="/advertise/correction/">掲載情報の訂正・追加</Link>からご連絡ください。内容を確認したうえで反映します。</> },
  { q: '製品写真やカタログは必要ですか。', text: '製品紹介では、写真と公式資料(カタログなどの URL)をメーカーからご提供いただきます。当サイトがメーカーの写真や資料を無断で転載することはありません。', a: <>製品紹介では、写真と公式資料(カタログなどの URL)をメーカーからご提供いただきます。当サイトがメーカーの写真や資料を無断で転載することはありません。</> },
  { q: 'CAD データがなくても掲載できますか。', text: 'できます。ご用意のある資料だけを表示します。無い資料の欄は出しません。', a: <>できます。ご用意のある資料だけを表示します。無い資料の欄は出しません。</> },
  { q: '新製品の情報を掲載できますか。', text: '新製品の情報提供は、フォームの「新製品の情報提供」から受け付けています。新製品の一覧に載せるかどうかは編集の判断で、費用はいただきません。有料の新製品紹介枠は準備中です。', a: <>新製品の情報提供は、フォームの「新製品の情報提供」から受け付けています。新製品の一覧に載せるかどうかは編集の判断で、費用はいただきません。有料の新製品紹介枠は準備中です。</> },
  { q: '設計ツールに関連した広告を掲載できますか。', text: 'できます。計算結果とは別の欄「この後に確認する資料」に表示します。計算の結果や判定が、広告によって変わることはありません。計算結果が特定の製品を推奨・保証するような表現も使いません。', a: <>できます。計算結果とは別の欄「この後に確認する資料」に表示します。計算の結果や判定が、広告によって変わることはありません。計算結果が特定の製品を推奨・保証するような表現も使いません。</> },
  { q: '掲載期間はどのように決まりますか。', text: '開始日と終了日をご相談のうえ決めます。終了日を過ぎると自動で掲載を終えます。', a: <>開始日と終了日をご相談のうえ決めます。終了日を過ぎると自動で掲載を終えます。</> },
  { q: '掲載料金はどの程度ですか。', text: '掲載場所・期間・製品の数・制作の範囲によって変わるため、個別にお見積りします。通常掲載と掲載情報の訂正は無料です。', a: <>掲載場所・期間・制作の範囲によって変わるため、個別にお見積りします。通常掲載と掲載情報の訂正は無料です。</> },
  { q: '掲載後の内容変更は可能ですか。', text: 'リンク切れや誤りの訂正は随時行います。写真や文面の差し替えの条件は、お見積りの際に取り決めます。', a: <>リンク切れや誤りの訂正は随時行います。写真や文面の差し替えの条件は、お見積りの際に取り決めます。</> },
  { q: '掲載効果はどのように確認できますか。', text: '表示回数、視認表示の回数、クリックされた視認表示の数とクリック率、延べクリック数、広告から来た製品ページの閲覧と資料ごとの遷移数を、月ごとにご報告します。数え方と除外しているアクセスも併せてお伝えします。', a: <>表示回数、視認表示の回数、クリックされた視認表示の数とクリック率、延べクリック数、広告から来た製品ページの閲覧と資料ごとの遷移数を、月ごとにご報告します。数え方と除外しているアクセスも併せてお伝えします(<a href="#measure">広告効果の確認</a>)。</> },
  { q: '製品採用や問い合わせ件数は保証されますか。', text: '保証しません。表示回数やクリック数の保証もしていません。', a: <>保証しません。表示回数やクリック数の保証もしていません。</> },
];

/** ページの途中に置く、相談フォームへの導線 */
function MidCta({ text }: { text: string }) {
  return (
    <p className="yy-adv-midcta">
      <span>{text}</span>
      <a className="yy-adv-btn yy-adv-btn--main" href="#contact">
        掲載について相談する
      </a>
    </p>
  );
}

function Sec({ no, en, title, id, children }: { no: string; en: string; title: string; id?: string; children: React.ReactNode }) {
  return (
    <section className="yy-adv-sec" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div className="yy-adv-sec__head">
        <span className="yy-adv-sec__no">
          {no} — {en}
        </span>
        <h2 id={id ? `${id}-h` : undefined}>{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default function AdvertisePage() {
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.text } })),
  };
  return (
    <div className="yy-adv">
      <AdvertiseViewTracker />
      <HashScroll id="contact" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />

      {/* ── ページ内の目次(スマートフォン・タブレット。長いページなので、読みたい節へ直接行けるように) ── */}
      <div className="yy-adv-toc" role="navigation" aria-label="このページの目次">
        <a href="#first">初めての方</a>
        <a href="#places">掲載位置</a>
        <a href="#examples">掲載例</a>
        <a href="#plans">料金</a>
        <a href="#measure">効果測定</a>
        <a href="#contact" className="is-main">
          相談へ
        </a>
      </div>

      {/* ── 冒頭 ── */}
      <div className="yy-adv-hero">
        <div className="yy-adv-hero__text">
          <p className="yy-adv-kicker">FOR MAKERS — 広告掲載のご案内</p>
          {/* 文節ごとに折り返す(狭い幅で「に。」だけが次の行に落ちないように) */}
          <h1>
            <span>建材を選ぶ設計者に、</span>
            <br />
            <span>御社の製品を。</span>
          </h1>
          <p className="yy-adv-hero__lede">
            建材の比較から、カタログ・CAD・技術相談まで。
            <br className="yy-adv-br" />
            設計実務で製品が検討される場面に、御社の情報を掲載できます。
          </p>
          <p className="yy-adv-hero__cta">
            <a className="yy-adv-btn yy-adv-btn--main" href="#contact">
              掲載について相談する
            </a>
            <a className="yy-adv-btn" href="#examples">
              掲載イメージを見る
            </a>
            <Link className="yy-adv-btn" href="/advertise/media-kit/">
              媒体資料を見る
            </Link>
          </p>
          <p className="yy-adv-hero__docs">
            <Link href="/advertise/summary/">1 枚の媒体概要(社内検討用)</Link>
            <Link href="/advertise/report-sample/">月次レポートの見本</Link>
          </p>
          <p className="yy-adv-hero__sub">
            掲載中の情報の誤りは <Link href="/advertise/correction/">掲載情報の訂正・追加</Link> へ(無料)。
          </p>
        </div>
        <figure className="yy-adv-hero__photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/image/mat/exterior-wall.jpg" alt="外壁材の質感" width={1200} height={800} fetchPriority="high" />
          <figcaption>
            <span>01 / EXTERIOR WALL</span>
            <span>MATERIAL — 16 分類 · 122 小分類</span>
          </figcaption>
        </figure>
      </div>

      {/* ── 掲載イメージ(どこに、どう出るかを先に見せる。2026-12-15 に「掲載できる場所」の中から前へ出した)── */}
      <section className="yy-adv-look" id="examples" aria-labelledby="examples-h">
        <div className="yy-adv-first__head">
          <p className="yy-adv-kicker">PLACEMENT IMAGE</p>
          <h2 id="examples-h">掲載イメージ</h2>
        </div>
        <p className="yy-adv-note">下は表示の見本です。実在の企業・製品の広告ではありません。有料の掲載には必ず「広告｜提供 企業名」を付け、通常のメーカー一覧と見分けられるようにします。</p>
        <AdvertiseExamples />
        <p className="yy-adv-links">
          <Link href="/products/sample-alc-panel/">製品紹介ページの見本を開く</Link>
          <Link href="/exterior-wall/alc/?adsample=1">実際の建材ページで見る(掲載見本を表示)</Link>
          <a href="#places">掲載できる場所の一覧</a>
        </p>
      </section>

      {/* ── 初めての方へ(くわしい説明は各節に任せ、ここは要点と行き先だけ。同じ説明を重ねない)── */}
      <section className="yy-adv-first" id="first" aria-labelledby="first-h">
        <div className="yy-adv-first__head">
          <p className="yy-adv-kicker">FIRST TIME</p>
          <h2 id="first-h">初めて掲載をご検討のメーカー様へ</h2>
        </div>
        <ul className="yy-adv-first__list">
          {FIRST_TIME.map((f) => (
            <li key={f.title}>
              <h3>{f.title}</h3>
              <p>
                {f.text} <a href={f.to}>{f.toLabel} ›</a>
              </p>
            </li>
          ))}
        </ul>
        <div className="yy-adv-first__need">
          <h3>ご用意いただくもの</h3>
          <dl>
            {MATERIALS.map((m) => (
              <div key={m.title}>
                <dt>{m.title}</dt>
                <dd>{m.text}</dd>
              </div>
            ))}
          </dl>
          <p className="yy-adv-note">写真・図・資料は、使用の許諾をお持ちのものをご提供ください。画像の大きさや形式は、掲載場所が決まった段階でご案内します。</p>
        </div>
        <MidCta text="まずは、製品と掲載のご希望をお聞かせください。" />
      </section>

      {/* ── 特徴 ── */}
      <Sec no="01" en="ABOUT" title="yaneyuka の特徴" id="about">
        <ol className="yy-adv-three">
          <li>
            <span>01</span>
            <h3>建築実務で使われる設計ツール</h3>
            <p>結露検討、ガラス厚、換気量、電気容量、雨水排水など、設計業務で必要になる計算ツールと、法規・材料の調べものを無料で公開しています。登録なしで使えます。</p>
            <p className="yy-adv-links">
              <Link href="/calc/">計算ツール</Link>
              <Link href="/lookup/">建築の調べもの</Link>
            </p>
          </li>
          <li>
            <span>02</span>
            <h3>建材を比較検討できる環境</h3>
            <p>16 分類・122 小分類ごとに、複数メーカーの商品情報、カタログ、CAD、問い合わせ窓口を 1 つの表で確認できます。リンク切れは週ごとに検査し、状態を表に表示しています。</p>
            <p className="yy-adv-links">
              <Link href="/materials/">建材メーカー一覧</Link>
              <Link href="/exterior-wall/alc/">例:ALC</Link>
            </p>
          </li>
          <li>
            <span>03</span>
            <h3>検討したメーカーを残せる仕組み</h3>
            <p>気になるメーカーを資料箱に控えたり、最大 5 社を選んで依頼文を作り、各社の公式窓口へ進んだりできます(会員登録で端末をまたいで同期)。</p>
            <p className="yy-adv-note">製品単位での保存・比較は、製品紹介の掲載にあわせて順次対応します。</p>
          </li>
        </ol>
        <p className="yy-adv-note">
          利用者の人数・職種の内訳は公表していません。確かめられた数字が無いためです。想定している利用者は、建築士・設計事務所・設備設計者・施工管理者・建築を学ぶ学生です。
        </p>
      </Sec>

      {/* ── 掲載できる場所 ── */}
      <Sec no="02" en="PLACEMENT" title="掲載できる場所" id="places">
        <div className="yy-adv-tablewrap" role="region" aria-label="掲載できる場所の一覧" tabIndex={0}>
          <table className="yy-adv-table">
            <thead>
              <tr>
                <th scope="col">掲載場所</th>
                <th scope="col">表示位置</th>
                <th scope="col">掲載できる情報</th>
                <th scope="col">目的</th>
                <th scope="col">誘導先</th>
                <th scope="col">測定できる指標</th>
              </tr>
            </thead>
            <tbody>
              {PLACES.map((p) => (
                <tr key={p.code} className={p.status === 'soon' ? 'is-soon' : undefined}>
                  <th scope="row">
                    <span className="yy-adv-code">{p.code}</span>
                    {p.title}
                    <em>{p.status === 'live' ? '提供中' : '準備中'}</em>
                  </th>
                  <td data-label="表示位置">{p.where}</td>
                  <td data-label="掲載できる情報">{p.shows}</td>
                  <td data-label="目的">{p.purpose}</td>
                  <td data-label="誘導先">{p.to}</td>
                  <td data-label="測定できる指標">{p.metrics}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="yy-adv-links">
          <a href="#examples">掲載イメージを見る(このページの上)</a>
          <Link href="/products/sample-alc-panel/">製品紹介ページの見本を開く</Link>
        </p>
        <MidCta text="掲載したい場所や分類が決まっていなくても、ご相談いただけます。" />
      </Sec>

      {/* ── 掲載メニュー ── */}
      <Sec no="03" en="MENU" title="掲載メニュー" id="plans">
        <ul className="yy-adv-plans">
          {PLANS.map((plan) => (
            <li key={plan.id} className={plan.available ? undefined : 'is-soon'}>
              <p className="yy-adv-plans__kind">
                {plan.paid ? '広告(有料)' : '無料'}
                {!plan.available && <em>準備中</em>}
              </p>
              <h3>{plan.name}</h3>
              <p className="yy-adv-plans__sum">{plan.summary}</p>
              <ul>
                {plan.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
              <p className="yy-adv-plans__price">{plan.price ?? '個別にお見積り'}</p>
            </li>
          ))}
        </ul>
        <h3 className="yy-adv-h3" id="quote">
          お見積りで伺うこと
        </h3>
        <p className="yy-adv-p">料金は個別にお見積りします。お見積りは、次の内容を伺って決めます。決まっていない項目があっても、ご相談いただけます。</p>
        <dl className="yy-adv-quote">
          {QUOTE_FACTORS.map((q) => (
            <div key={q.title}>
              <dt>{q.title}</dt>
              <dd>{q.text}</dd>
            </div>
          ))}
        </dl>
        <p className="yy-adv-note">表示回数・クリック数・問い合わせ件数の保証は付けていません。通常掲載と掲載情報の訂正は無料です。</p>
      </Sec>

      {/* ── 流れ ── */}
      <Sec no="04" en="FLOW" title="掲載までの流れ" id="flow">
        <ol className="yy-adv-flow">
          {FLOW.map((s, i) => (
            <li key={s.title}>
              <span>STEP {String(i + 1).padStart(2, '0')}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </Sec>

      {/* ── 効果 ── */}
      <Sec no="05" en="MEASUREMENT" title="広告効果の確認" id="measure">
        <p className="yy-adv-p">広告を「読み込んだ」「実際に見えた」「押された」を分けて数えます。資料を開いたことと、資料請求や製品の採用が成立したことは別のものとして扱います。</p>
        <ul className="yy-adv-metrics">
          {METRICS.map((m) => (
            <li key={m.name} className={m.state === '未計測' ? 'is-off' : m.state === '参考' ? 'is-ref' : undefined}>
              <span className="yy-adv-metrics__state">{m.state}</span>
              <span className="yy-adv-metrics__name">{m.name}</span>
              {m.note && <span className="yy-adv-metrics__note">{m.note}</span>}
            </li>
          ))}
        </ul>
        <p className="yy-adv-links">
          <Link href="/advertise/report-sample/">月次レポートの見本を開く(数値は架空)</Link>
        </p>
        <p className="yy-adv-note">
          集計は日ごとの合計だけを保存し、個人を識別しません。氏名・メール・物件名・検索に入力された語は集計に送りません。運営者自身の閲覧、確認用の環境、検索エンジンなどの機械的なアクセス、クッキーの案内で「拒否」を選んだ方の閲覧は数えません。
        </p>
      </Sec>

      <div className="yy-adv-wrapcta">
        <MidCta text="数え方や報告の内容について、掲載前にご説明します。" />
      </div>

      {/* ── FAQ ── */}
      <Sec no="06" en="FAQ" title="よくあるご質問" id="faq">
        <div className="yy-adv-faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </Sec>

      {/* ── 運営 ── */}
      <Sec no="07" en="OPERATOR" title="運営" id="operator">
        <dl className="yy-adv-dl">
          <div>
            <dt>運営会社</dt>
            <dd>合同会社slime</dd>
          </div>
          <div>
            <dt>サイト名</dt>
            <dd>yaneyuka(ヤネユカ) https://yaneyuka.com/</dd>
          </div>
          <div>
            <dt>連絡先</dt>
            <dd>
              <a href="mailto:info@yaneyuka.com">info@yaneyuka.com</a>
            </dd>
          </div>
        </dl>
        <p className="yy-adv-links">
          <Link href="/about/">運営者・編集方針</Link>
          <Link href="/about/#ad-policy">広告掲載方針</Link>
          <Link href="/advertise/correction/">掲載情報の訂正・追加</Link>
          <Link href="/privacy/">プライバシーポリシー</Link>
        </p>
      </Sec>

      {/* ── 相談 ── */}
      <Sec no="08" en="CONTACT" title="掲載のご相談" id="contact">
        <p className="yy-adv-p">内容を確認のうえ、担当者からメールでご連絡します。掲載中の情報の誤りは <Link href="/advertise/correction/">掲載情報の訂正・追加</Link> からどうぞ(無料・広告とは別の窓口です)。</p>
        <AdvertiseForm />
      </Sec>
    </div>
  );
}
