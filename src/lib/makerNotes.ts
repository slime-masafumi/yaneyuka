/**
 * メーカーのお知らせ(src/data/maker-notes.json。scripts/update-maker-notes.mjs が毎日作る)。
 * ホームと建材ページが読む。記事の公開日が古いもの・取得が止まっているときの扱いをここで決める。
 */
export type MakerNote = { maker: string; categories: string[]; title: string; link: string; date: string; kind: string };
export type MakerNotesFile = { generatedAt: string; maxAgeDays: number; items: MakerNote[] };

const DAY = 86400_000;

/**
 * いま出してよいお知らせ。
 *   - 公開から maxAgeDays を過ぎた記事は出さない(ビルドしてから日が経っても古い案内が残らないように、表示の時点でも落とす)
 *   - 取得が 14 日以上止まっていたら、古い一覧を新しい顔で出さない(空を返す)
 *   - category(makers.json の分類名)を渡すと、その分類を扱う社のものだけ
 * 件数が足りなくても埋めない。
 */
export function liveNotes(file: MakerNotesFile, now: Date, opts: { category?: string; limit?: number } = {}): MakerNote[] {
  const today = now.getTime() + 9 * 3600_000;
  if (!file.generatedAt || today - Date.parse(file.generatedAt) > 14 * DAY) return [];
  const out: MakerNote[] = [];
  const makers = new Set<string>();
  for (const n of file.items) {
    if (today - Date.parse(n.date) > (file.maxAgeDays || 60) * DAY) continue;
    if (opts.category && !n.categories.includes(opts.category)) continue;
    // 同じ社ばかり並べない(1 社 1 本)
    if (makers.has(n.maker)) continue;
    makers.add(n.maker);
    out.push(n);
    if (out.length >= (opts.limit ?? 5)) break;
  }
  return out;
}

export const noteDay = (d: string) => d.slice(5).replace('-', '/');
