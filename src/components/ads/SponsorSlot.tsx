'use client';
/**
 * 自社の広告枠。枠と文脈(分類・小分類・設計ツール・記事)に合う公開中の広告を出す。
 *   あれば … SponsoredProduct(「広告｜提供 企業名」を付ける。有料の外部リンクは rel="sponsored")
 *   無ければ … 控えめな掲載の案内(AdvertiseCTA)。枠の大きさで出し方を変える
 *
 * 広告のデータは src/data/ads.ts、判定は src/lib/ads.ts。
 * 外部の広告ネットワーク(A8 など)は別(MainLayout の右列)。
 */
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ADS } from '@/data/ads';
import { SAMPLE_ADS } from '@/data/adSamples';
import { AD_SP_MAX_WIDTH, adRenderKey, deviceOf, firstLoadable, matches, nextBoundary, pickAds, type Ad, type AdDevice, type AdSlotId } from '@/lib/ads';
import { createImpression, createViewTimer } from '@/lib/adView';
import { newArrivalToken, rememberAdClick, withArrivalToken } from '@/lib/adAttribution';
import { track } from '@/lib/track';
import { subcategoryLabel, subSlug, CATEGORY_SUBCATEGORIES } from '@/lib/materialCategories';
import { SCREEN_LABEL } from '@/lib/siteScreens';
import { advertiseHref } from '@/lib/advertiseLink';
import './ads.css';

const trackParams = (ad: Ad, slot: AdSlotId) => ({ ad: ad.id, slot, creative: ad.creativeId, campaign: ad.campaignId, advertiser: ad.advertiserId, ...(ad.productId ? { product: ad.productId } : {}) });

/** 「広告｜提供 企業名」。有料の掲載には必ず付ける */
export function SponsorLabel({ company, sample }: { company: string; sample?: boolean }) {
  return (
    <p className="yy-ad__label">
      <span className="yy-ad__pr">{sample ? '掲載例' : '広告'}</span>
      <span className="yy-ad__by">提供 {company}</span>
      {sample && <span className="yy-ad__sample">架空の製品です</span>}
    </p>
  );
}

/**
 * 協賛製品の 1 件。layout: card = 縦(左列・関連製品)/ row = 横 1 行(記事・ツールの関連資料・スマホ)
 * 掲載見本(sample)は集計しない。
 */
/**
 * ⚠️ 呼ぶ側は key に adRenderKey(ad, slot) を渡すこと(原稿が替わったら部品ごと作り直す)。
 *    画像の読み込み状態・表示の計数・視認の計時を、前の原稿から引き継がない。
 *    key を渡し忘れても、下の renderKey の照合で、前の原稿の状態は使わない。
 * onFail: 画像が取れなかったとき(呼ぶ側が、次の候補か掲載の案内に替える)
 */
export function SponsoredProduct({ ad, slot, layout = 'card', onFail }: { ad: Ad; slot: AdSlotId; layout?: 'card' | 'row'; onFail?: (key: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  // 画像の読み込み状態は、原稿(広告 ID・枠・原稿 ID・画像)ごと。別の原稿の状態が残っていても使わない
  const renderKey = adRenderKey(ad, slot);
  const [img, setImg] = useState({ key: renderKey, loaded: false, failed: false });
  const loaded = img.key === renderKey && img.loaded;
  const failed = img.key === renderKey && img.failed;
  // 画像の出来事は、その画像を出したときの原稿に付ける(古い原稿の遅れて届いた結果を、新しい原稿に付けない)
  const setLoaded = (key: string) => setImg((p) => (p.key === key ? (p.loaded ? p : { ...p, loaded: true }) : key === renderKey ? { key, loaded: true, failed: false } : p));
  const setFailed = (key: string) => {
    setImg((p) => (p.key === key ? { ...p, failed: true } : key === renderKey ? { key, loaded: false, failed: true } : p));
    onFail?.(key);
  };
  const external = /^https?:\/\//.test(ad.href);
  // サイト内の製品ページへの広告には、行き先に 1 回かぎりの合い札を付ける(# の後ろ。src/lib/adAttribution.ts)。
  // 製品ページは、この合い札が合うときだけ「広告から着いた」とする。押すたびに作り直す(1 回の表示で 2 回押されたら、合い札も 2 つ)
  const [token, setToken] = useState('');
  useEffect(() => {
    if (!external && !ad.sample) setToken(newArrivalToken());
  }, [external, ad.sample, ad.id]);
  // この表示(同じページ表示・同じ枠・同じ原稿)の中の、視認とクリックの数え方(src/lib/adView.ts)。
  // 延べクリックと「クリックされた視認表示」を分けて送る(クリック率が 100% を超えないように)
  const impression = useRef<ReturnType<typeof createImpression> | null>(null);
  const impressionOf = useRef('');
  const key = `${ad.id}|${slot}|${ad.creativeId}`;
  if (impressionOf.current !== key) {
    impressionOf.current = key;
    const p = { ...trackParams(ad, slot), resource: ad.linkKind === 'site' ? ('site' as const) : ad.linkKind };
    impression.current = createImpression((event) => track(event, event === 'ad_viewable' ? trackParams(ad, slot) : p, { once: event !== 'ad_click' }));
  }

  useEffect(() => {
    if (ad.sample || !loaded || failed || !ref.current) return;
    const p = trackParams(ad, slot);
    track('ad_impression', p, { once: true });
    if (typeof IntersectionObserver === 'undefined') return;
    let ratio = 0;
    const timer = createViewTimer(() => impression.current?.viewable());
    const update = () => timer.update(ratio, document.visibilityState === 'visible');
    const io = new IntersectionObserver(
      (entries) => {
        ratio = entries[entries.length - 1]?.intersectionRatio ?? 0;
        update();
      },
      { threshold: [0, 0.5, 1] },
    );
    io.observe(ref.current);
    document.addEventListener('visibilitychange', update);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
      timer.stop();
    };
  }, [ad, slot, loaded, failed, renderKey]);

  // 画像が取れない広告は枠ごと出さない(空白を残さない・数えない)
  if (failed) return null;
  // 数えるのは、左クリック・キーボードの Enter(どちらも click)と中クリック(新しいタブで開く)。サイト内の製品ページへの広告も同じ
  // (2026-12-15 (2) まで、サイト内へのリンクには中クリックの処理が無く、別のタブで開いた閲覧が広告の成果に入らなかった)。
  // 右クリック(メニューを出しただけ)は数えない。2026-12-15 までは onAuxClick をそのまま渡していて、右クリックでも 1 回になっていた
  const onClick = () => {
    if (ad.sample) return;
    impression.current?.click();
    // 行き先がサイト内の製品紹介ページなら、広告から来たことを 30 分だけ覚えておく(製品ページの閲覧・資料への遷移を広告経由として数えるため)
    if (!external) {
      rememberAdClick(ad, token);
      // 合い札の作り直しは、この操作が済んでから。すぐ作り直すと、中クリックでブラウザが新しいタブを開く時点で
      // リンクの合い札が入れ替わっていて、押したときに記録した合い札と合わなくなる(2026-12-15 に実ブラウザのテストで分かった)
      // 待つのは「いまの操作が済むまで」だけ(0 ミリ秒 = 次の処理の番)。長く待つと、そのあいだにもう一度押されたとき同じ合い札になる
      setTimeout(() => setToken(newArrivalToken()), 0);
    }
  };
  const body = (
    <>
      <span className="yy-ad__img" style={{ aspectRatio: layout === 'card' ? '4 / 3' : '1 / 1' }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 広告主から預かった画像をそのまま出す。寸法を先に取って位置ずれを防ぐ */}
        <img src={ad.image} alt={ad.imageAlt} width={ad.imageWidth} height={ad.imageHeight} loading="lazy" decoding="async" onLoad={() => setLoaded(renderKey)} onError={() => setFailed(renderKey)} ref={(el) => { if (el?.complete && el.naturalWidth > 0) setLoaded(renderKey); }} />
      </span>
      <span className="yy-ad__text">
        <span className="yy-ad__name">{ad.productName}</span>
        <span className="yy-ad__title">{ad.title}</span>
        <span className="yy-ad__desc">{ad.description}</span>
        <span className="yy-ad__go">
          {ad.linkKind === 'detail' ? '製品の詳細を見る' : ad.linkKind === 'catalog' ? 'カタログを見る' : ad.linkKind === 'cad' ? 'CAD を見る' : 'メーカーのサイトで見る'}
          <span aria-hidden="true">{external ? ' ↗' : ' ›'}</span>
          {external && <span className="sr-only">(外部サイト)</span>}
        </span>
      </span>
    </>
  );
  return (
    <aside ref={ref} className={`yy-ad yy-ad--${layout}`} aria-label={`${ad.sample ? '掲載例' : '広告'}:${ad.company} ${ad.productName}`} data-ad={ad.id} data-slot={slot}>
      <SponsorLabel company={ad.company} sample={ad.sample} />
      {external ? (
        <a className="yy-ad__link" href={ad.href} target="_blank" rel="sponsored noopener noreferrer" onClick={onClick} onAuxClick={(e) => e.button === 1 && onClick()}>
          {body}
        </a>
      ) : (
        <Link className="yy-ad__link" href={withArrivalToken(ad.href, token)} onClick={onClick} onAuxClick={(e) => e.button === 1 && onClick()}>
          {body}
        </Link>
      )}
    </aside>
  );
}

/** 契約中の広告が無い枠に出す、控えめな掲載の案内 */
export function AdvertiseCTA({ slot, category, subcategory, variant = 'line' }: { slot: AdSlotId; category?: string; subcategory?: string; variant?: 'line' | 'box' }) {
  const href = advertiseHref({ category, subcategory, placement: slot });
  const where = subcategory ? subcategoryLabel(subcategory) : category ? SCREEN_LABEL[category] || '' : '';
  if (variant === 'box') {
    return (
      <aside className="yy-adcta yy-adcta--box" aria-label="メーカーの方へ">
        <p className="yy-adcta__kicker">FOR MAKERS</p>
        <p className="yy-adcta__title">{where ? `${where} の製品を、設計者に。` : '製品を、設計者に。'}</p>
        <p className="yy-adcta__text">この位置に製品の写真・仕様・公式資料へのリンクを掲載できます。</p>
        <Link href={href} className="yy-adcta__link">
          掲載のご案内 <span aria-hidden="true">›</span>
        </Link>
        <Link href="/advertise/#examples" className="yy-adcta__sub">
          掲載イメージを見る
        </Link>
      </aside>
    );
  }
  return (
    <p className="yy-adcta yy-adcta--line">
      <span className="yy-adcta__kicker">メーカーの方へ</span>
      <Link href={href}>{where ? `${where} に製品を掲載する` : '製品を掲載する'} — 掲載のご案内 ›</Link>
    </p>
  );
}

type Props = {
  slot: AdSlotId;
  category?: string;
  /** 小分類の ID(makers.json・MainLayout が持つ値) */
  subcategory?: string;
  tool?: string;
  post?: string;
  layout?: 'card' | 'row';
  /** 広告が無いときの案内。none = 何も出さない */
  empty?: 'line' | 'box' | 'none';
};

export default function SponsorSlot({ slot, category, subcategory, tool, post, layout, empty }: Props) {
  // 期間の判定は「いま」を使う。サーバーで組んだ HTML とブラウザで時刻がずれると食い違うので、マウント後に決める
  const [now, setNow] = useState<Date | null>(null);
  // 端末の区分(pc / sp)。広告の devices と照らす。決まるまでは何も出さない(PC 限定の広告をスマートフォンに一瞬でも出さない)
  const [device, setDevice] = useState<AdDevice | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${AD_SP_MAX_WIDTH}px)`);
    const sync = () => setDevice(deviceOf(mq.matches ? AD_SP_MAX_WIDTH : AD_SP_MAX_WIDTH + 1));
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  // ページを開いたまま掲載の開始・終了の時刻をまたいだら、その時刻で選び直す(終了した広告を出し続けない)。
  // タブが背面にあるあいだはタイマーが遅れるので、前面に戻ったときにも確かめる
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      const t = new Date();
      setNow(t);
      const next = nextBoundary(ADS, t);
      // setTimeout は約 24.8 日を超える待ち時間を扱えないので、1 日で区切って掛け直す
      if (next !== null) timer = setTimeout(arm, Math.min(next - t.getTime() + 50, 86_400_000));
    };
    arm();
    const onVisible = () => document.visibilityState === 'visible' && arm();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  const sub = category && subcategory && CATEGORY_SUBCATEGORIES[category]?.includes(subcategory) ? subcategory : undefined;
  // 関連製品(表の下)には、同じページの協賛枠(表の横)にも出る広告を重ねて出さない(1 ページに同じ広告を 2 つ並べない)
  const pool = slot === 'related' ? ADS.filter((a) => !a.slots.includes('sidebar')) : ADS;
  // URL に ?adsample=1 が付いているときは、掲載見本(架空の会社・製品。src/data/adSamples.ts)をこの枠に出す。
  // メーカーの方に「実際のページのどこに、どう出るか」を見ていただくためのもの(媒体資料の画面写真もこれで撮る)。
  // 「掲載例」「架空の製品です」と表示され、集計はされない。useSearchParams は使わない(ページ全体がブラウザ描画に落ちる)
  const [demo, setDemo] = useState(false);
  useEffect(() => setDemo(new URLSearchParams(window.location.search).has('adsample')), []);
  const ctx = { slot, category, subcategory: sub, tool, post };
  // 画像の読み込みに失敗した原稿(このページ表示のあいだ)。失敗したものは出さず、次の候補か掲載の案内に替える(枠に空白を残さない)
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const onFail = (key: string) => setFailedKeys((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  const candidates = now && device ? pickAds(pool, { ...ctx, device }, now, 5) : [];
  const liveAd = firstLoadable(candidates, slot, failedKeys);
  const live = liveAd ? [liveAd] : [];
  const ads = live.length || !demo || !device ? live : SAMPLE_ADS.filter((a) => matches(a, { ...ctx, device })).slice(0, slot === 'related' ? 0 : 1);
  const sidebar = slot === 'sidebar';
  if (ads.length) {
    return (
      <div className={`yy-adslot yy-adslot--${slot}`}>
        <SponsoredProduct key={adRenderKey(ads[0], slot)} ad={ads[0]} slot={slot} layout={layout ?? (sidebar ? 'card' : 'row')} onFail={onFail} />
      </div>
    );
  }
  const mode = empty ?? (sidebar ? 'box' : 'line');
  if (mode === 'none') return null;
  return (
    <div className={`yy-adslot yy-adslot--${slot} is-empty`} data-subslug={category && sub ? subSlug(category, sub) : undefined}>
      <AdvertiseCTA slot={slot} category={category} subcategory={sub} variant={mode} />
    </div>
  );
}
