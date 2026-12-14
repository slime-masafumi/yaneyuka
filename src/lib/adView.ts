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
