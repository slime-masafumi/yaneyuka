import Link from 'next/link';
import { FAVORITES } from '@/lib/featuredTools';
import { DESIGN_TOOL_MENU } from '@/lib/designToolsMenu';
import { toolHref } from '@/lib/designToolPages';

// 設計ツール内では案件モードを維持。単体ページの一覧では通常のリンクにする。
export default function ToolShortcuts({ onSelect }: { onSelect?: (id: string) => void }) {
  return (
    <nav className="yy-shortcuts" aria-label="よく使う設計ツール">
      {FAVORITES.map(({ cat, sub, art, desc }) => {
        const tool = DESIGN_TOOL_MENU.find((c) => c.id === cat)?.subTabs.find((t) => t.id === sub);
        const href = toolHref(sub);
        if (!tool || !href) return null;
        const content = (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/image/home/tool-${art}.svg`} alt="" width={90} height={64} />
            <span>{tool.label}<small>{desc}</small></span>
          </>
        );
        return onSelect
          ? <button type="button" key={sub} onClick={() => onSelect(sub)}>{content}</button>
          : <Link key={sub} href={href}>{content}</Link>;
      })}
    </nav>
  );
}
