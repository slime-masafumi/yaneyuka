/**
 * 広告の「視認表示」の判定。yaneyuka の運用基準(独自の定義):
 *   広告の面積の 50% 以上が、前面のタブで、連続 1 秒以上見えたら 1 回。
 *   同じページ表示・同じ枠・同じ原稿について 1 回だけ。
 * 途中で隠れたら数え直す。画像の読み込みに失敗した広告は数えない(呼び出し側が始めない)。
 *
 * 時計は引数で差し替えられる(scripts/test-ads.ts が偽の時計で確かめる)。
 */
export const VIEWABLE_RATIO = 0.5;
export const VIEWABLE_MS = 1000;

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void };

export function createViewTimer(onViewable: () => void, timers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }) {
  let id: unknown = null;
  let fired = false;
  const stop = () => {
    if (id !== null) timers.clear(id);
    id = null;
  };
  return {
    /** 見えている割合(0〜1)と、タブが前面かどうかが変わるたびに呼ぶ */
    update(ratio: number, tabVisible: boolean) {
      if (fired) return;
      if (ratio >= VIEWABLE_RATIO && tabVisible) {
        if (id === null)
          id = timers.set(() => {
            id = null;
            if (fired) return;
            fired = true;
            onViewable();
          }, VIEWABLE_MS);
      } else stop();
    },
    stop,
    get fired() {
      return fired;
    },
  };
}

/**
 * 1 回の広告表示(同じページ表示・同じ枠・同じ原稿)の中の、視認とクリックの数え方。
 *
 *   ad_viewable      … 視認表示。1 表示につき 1 回
 *   ad_click         … 延べクリック。押すたびに 1 回
 *   ad_viewed_click  … クリックされた視認表示。視認表示になったあとで 1 回以上押された表示。1 表示につき 1 回
 *                      (視認表示になる前に押されただけの表示は入れない。あとから視認表示になっても入れない)
 *   ad_early_click   … 視認表示の条件を満たす前に押された表示。1 表示につき 1 回
 *
 * クリック率は ad_viewed_click ÷ ad_viewable。分子は必ず分母の内数なので、100% を超えない。
 * 2026-12-14 まで: 視認表示は 1 回・クリックは延べで割っていたため、同じ広告を 3 回押すと 300% になった。
 */
export type AdViewEvent = 'ad_viewable' | 'ad_click' | 'ad_viewed_click' | 'ad_early_click';

export function createImpression(emit: (event: AdViewEvent) => void) {
  let viewed = false;
  let credited = false;
  let early = false;
  return {
    /** 視認表示の条件を満たした */
    viewable() {
      if (viewed) return;
      viewed = true;
      emit('ad_viewable');
      // 先に押されていた表示が、あとから視認表示になっても「クリックされた視認表示」にはしない
      // (レポートの「視認前クリックは率に入れない」と同じ。2026-12-15 まではここで数えていた)
    },
    /** 押された */
    click() {
      emit('ad_click');
      if (!viewed) {
        if (!early) {
          early = true;
          emit('ad_early_click');
        }
        return;
      }
      if (!credited) {
        credited = true;
        emit('ad_viewed_click');
      }
    },
  };
}
