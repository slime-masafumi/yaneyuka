'use client';
export default function PrintButton() {
  return (
    <button type="button" className="yy-adv-btn yy-adv-btn--main" onClick={() => window.print()}>
      印刷・PDF に保存
    </button>
  );
}
