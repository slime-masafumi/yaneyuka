// yaneyuka トップページ中央カラム。2026-12 に組み直した。
//
// 2026-11 までの並び: いちばん上に案件の帯(案件が無い人には「案件はまだありません」)、その下に 3 列。
// 初めて来た人に、何ができるサイトかが伝わりにくかった。
// いま: いちばん上に検索と 4 つの入口。案件がある人にだけ「前回の案件を続ける」を出す。
//       その下は 建材 / 設計ツール → 新製品 / 調べもの → お知らせ・ニュース / イベント・コンペ の順。
// 密度は保つ(大きな写真や巨大な見出しのページにはしない)。
//
// 本文はサーバーで組み立てて配信 HTML に載せる(検索エンジン向け)。案件・NEWS・新製品・イベントだけブラウザで読む。
import { CALC_TOOL_COUNT, WORKSPACE_TOOLS } from '@/lib/designToolPages';
import { FORCE_FLOW_PUBLIC } from '@/lib/forceFlowGate';
import Link from 'next/link';
import { screensInGroup, screenPath } from '@/lib/siteScreens';
import { designPosts } from '@/data/design-posts';
import { DESIGN_TOOL_MENU } from '@/lib/designToolsMenu';
import { toolHref } from '@/lib/designToolPages';
import { TOOL_ART } from '@/components/home/toolArt';
import { HomeCase, HomeComps, HomeEvents, HomeNews, HomeNewProducts, ScreenLink, type HomeComp } from '@/components/home/HomeParts';
import MakerNotesList from '@/components/home/MakerNotesList';
import AfterMount from '@/components/AfterMount';
import SiteSearch from '@/components/SiteSearch';
import { CATEGORY_SUBCATEGORIES } from '@/lib/materialCategories';
import { categoryMakerCount, totalMakerCount } from '@/lib/makerStats';
import { matPhoto } from '@/lib/materialPhotos';
import makerNotes from '@/data/maker-notes.json';
import competitions from '@/data/competitions.json';
import type { MakerNotesFile } from '@/lib/makerNotes';
import '@/components/home/home.css';

/** よく使う設計ツール 8 本(分野の略称・図・短い説明) */
const FAVORITES: Array<{ cat: string; sub: string; tag: string; art: string; desc: string }> = [
  { cat: 'detail-design', sub: 'glass-thickness', tag: '意匠', art: 'glass', desc: '風圧力に対する板厚' },
  { cat: 'detail-design', sub: 'condensation', tag: '意匠', art: 'cond', desc: '温度分布と露点' },
  { cat: 'detail-design', sub: 'building-rainwater', tag: '意匠', art: 'rain', desc: '軒樋・ルーフドレン' },
  // 構造フローは公開前(src/lib/forceFlowGate.ts)。それまでは荷重計算を出す
  FORCE_FLOW_PUBLIC
    ? { cat: 'structural-design', sub: 'force-flow', tag: '構造', art: 'force', desc: '力の流れを実寸で' }
    : { cat: 'structural-design', sub: 'load-calc', tag: '構造', art: 'force', desc: '固定・積載・積雪' },
  { cat: 'structural-design', sub: 'section', tag: '構造', art: 'sect', desc: '断面二次モーメント等' },
  { cat: 'mechanical', sub: 'vent-24h', tag: '設備', art: 'vent', desc: 'シックハウス対策の換気量' },
  { cat: 'mechanical', sub: 'vent-occupancy', tag: '設備', art: 'people', desc: '在室人数から' },
  { cat: 'electrical', sub: 'elec-capacity', tag: '電気', art: 'duct', desc: '受電・契約電力の目安' },
];

/** 早見表(材料情報)のうち、材料を選ぶときによく引くもの */
const QUICK_TABLES: Array<[string, string]> = [
  ['section-11', '主要断熱材の熱伝導率'],
  ['section-1', 'ガラスの種別'],
  ['section-6', '外壁材・屋根材'],
  ['section-44', '防水の種類と工法'],
  ['section-42', '石膏ボードの種類と規格'],
];

const LAWS: Array<[string, string, string]> = [
  ['建築基準法', '法 · 令 · 規則', '/regulations/'],
  ['消防法', '法 · 令 · 規則', '/regulations/'],
  ['都市計画法', '法 · 令 · 規則', '/regulations/'],
  ['用途地域 13 種類', '建蔽率 · 容積率 · 高さ', '/lookup/zone/'],
];

const EXAMPLES = ['ALC', '金属屋根', '断熱材', 'ガラス厚', '換気量', '防水材'];

const toolTitle = (cat: string, sub: string) =>
  DESIGN_TOOL_MENU.find((c) => c.id === cat)?.subTabs.find((t) => t.id === sub)?.label ?? sub;

function SecHead({ no, title, right, id }: { no: string; title: string; right?: React.ReactNode; id?: string }) {
  return (
    <h2 className="yy-sec yy-hp__h2" id={id}>
      <span className="yy-sec__no">{no}</span>
      <span className="yy-sec__title">{title}</span>
      {right && <span className="yy-sec__right">{right}</span>}
    </h2>
  );
}

export default function Home() {
  const mats = screensInGroup('material');
  const makerTotal = totalMakerCount();
  const subTotal = mats.reduce((n, m) => n + (CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0), 0);
  const latestPosts = [...designPosts].sort((x, y) => y.date.localeCompare(x.date) || y.id.localeCompare(x.id)).slice(0, 5);
  const notes = makerNotes as MakerNotesFile;

  return (
    <div className="yy-hp">
      <h1 className="sr-only">yaneyuka — 建材メーカーの検索と建築設計のツール</h1>

      {/* ── 最上部: 検索と入口 ── */}
      <section className="yy-hp__top" aria-label="サイト内検索">
        <div className="yy-hp__find">
          <p className="yy-hp__lead">
            <span className="yy-hp__brand">yaneyuka</span>
            建材を探す。設計を進める。
          </p>
          <AfterMount fallback={<div className="yy-hp__searchph" aria-hidden="true" />}>
            <SiteSearch variant="hero" placeholder="メーカー名・建材名・製品名・計算ツールを検索" examples={EXAMPLES} />
          </AfterMount>
          <nav className="yy-hp__gates" aria-label="主な入口">
            <Link href="/materials/">
              <b>建材を探す</b>
              <span>
                {mats.length} 分類 · {makerTotal} 社
              </span>
            </Link>
            <Link href="/calc/">
              <b>設計ツール</b>
              <span>
                計算ツール {CALC_TOOL_COUNT} 本 · 物件管理 {WORKSPACE_TOOLS.length} 種
              </span>
            </Link>
            <Link href="/lookup/">
              <b>建築の調べもの</b>
              <span>{designPosts.length} 記事・早見表</span>
            </Link>
            <Link href="/landscape-cad/">
              <b>CAD・添景</b>
              <span>素材</span>
            </Link>
          </nav>
        </div>
        <aside className="yy-hp__aside">
          <HomeCase />
          <Link className="yy-hp__maker" href="/advertise/">
            <span className="yy-label">FOR MAKERS</span>
            <b>メーカーの方へ</b>
            <span>製品の掲載・掲載情報の訂正</span>
            <span aria-hidden="true">›</span>
          </Link>
        </aside>
      </section>

      <div className="yy-hp__grid">
        {/* ── I 建材 ── */}
        <section className="yy-hp__mat">
          <SecHead no="I" title="建材を探す" right={<Link href="/materials/">{mats.length} 分類 · {subTotal} 小分類 · {makerTotal} 社 ›</Link>} />
          <ol className="yy-hp__mats">
            {mats.map((m, i) => {
              const photo = matPhoto(m.id);
              return (
                <li key={m.id}>
                  <Link href={`${screenPath(m.id)}/`}>
                    {photo ? (
                      <span className="yy-hp__photo">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo} alt="" width={120} height={80} loading={i < 8 ? 'eager' : 'lazy'} decoding="async" />
                      </span>
                    ) : (
                      <span className="yy-hp__photo" aria-hidden="true" />
                    )}
                    <span className="yy-hp__no">{String(i + 1).padStart(2, '0')}</span>
                    <span className="yy-hp__name">{m.label}</span>
                    <span className="yy-hp__n">
                      {CATEGORY_SUBCATEGORIES[m.id]?.length ?? 0} 分類 · {categoryMakerCount(m.id)} 社
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>

        {/* ── II 設計ツール ── */}
        <section className="yy-hp__tools">
          <SecHead no="II" title="よく使う設計ツール" right={<Link href="/calc/">計算ツール {CALC_TOOL_COUNT} 本すべて ›</Link>} />
          <ul className="yy-hp__toollist">
            {FAVORITES.map((t) => {
              const href = toolHref(t.sub);
              const inner = (
                <>
                  <svg className="yy-hp__art" viewBox="0 0 270 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TOOL_ART[t.art] ?? '' }} />
                  <span className="yy-hp__tag">{t.tag}</span>
                  <span className="yy-hp__name">{toolTitle(t.cat, t.sub)}</span>
                  <span className="yy-hp__desc">{t.desc}</span>
                </>
              );
              return (
                <li key={t.sub}>
                  {href ? (
                    <Link href={href}>{inner}</Link>
                  ) : (
                    <ScreenLink target={{ menu: 'design-tools', category: t.cat, sub: t.sub }}>{inner}</ScreenLink>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* ── III 新製品・メーカーのお知らせ ── */}
        <section className="yy-hp__new">
          <SecHead no="III" title="新製品" right={<Link href="/new-products/">すべて ›</Link>} />
          <HomeNewProducts limit={5} />
          <MakerNotesList file={notes} limit={5} title="メーカーのお知らせ" />
        </section>

        {/* ── IV 建築の調べもの ── */}
        <section className="yy-hp__info">
          <SecHead no="IV" title="建築の調べもの" right={<Link href="/lookup/">{designPosts.length} 記事 ›</Link>} />
          <h3 className="yy-hp__h3">新着の記事</h3>
          <ol className="yy-hp__list">
            {latestPosts.map((p) => (
              <li key={p.id}>
                <Link href={`/lookup/post/${encodeURIComponent(p.id)}/`}>
                  <span className="yy-hp__t">{p.title.replace(/^【[^】]*】\s*/, '')}</span>
                  <span className="yy-hp__n">{p.category}</span>
                </Link>
              </li>
            ))}
          </ol>
          <h3 className="yy-hp__h3">
            材料の早見表 <Link href="/lookup/material/">すべて ›</Link>
          </h3>
          <ol className="yy-hp__list">
            {QUICK_TABLES.map(([id, title]) => (
              <li key={id}>
                <Link href={`/lookup/material/#${id}`}>
                  <span className="yy-hp__t">{title}</span>
                  <span className="yy-hp__n">表</span>
                </Link>
              </li>
            ))}
          </ol>
          <h3 className="yy-hp__h3">法規</h3>
          <ol className="yy-hp__list">
            {LAWS.map(([a, b, href]) => (
              <li key={a}>
                <Link href={href}>
                  <span className="yy-hp__t">{a}</span>
                  <span className="yy-hp__n">{b}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        {/* ── V 建築ニュース ── */}
        <section className="yy-hp__news">
          <SecHead no="V" title="建築ニュース" right={<Link href="/news/">すべて ›</Link>} />
          <HomeNews />
        </section>

        {/* ── VI イベント・コンペ ── */}
        <section className="yy-hp__ev">
          <SecHead no="VI" title="イベント" right={<Link href="/event/">すべて ›</Link>} />
          <HomeEvents />
          <h3 className="yy-hp__h3">
            コンペ · 締切が近いもの <Link href="/competitions/">すべて ›</Link>
          </h3>
          <HomeComps items={(competitions as { items: HomeComp[] }).items} />
        </section>
      </div>

      <footer className="yy-hp__foot">
        <Link href="/about/">運営者情報・編集方針</Link>
        <Link href="/advertise/">広告掲載のご案内</Link>
        <Link href="/advertise/correction/">掲載情報の訂正・追加</Link>
        <Link href="/privacy/">プライバシーポリシー</Link>
        <span>運営 合同会社slime</span>
      </footer>
    </div>
  );
}
