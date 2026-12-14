'use client';
/**
 * メーカーのお知らせの一覧(ホーム・建材ページ)。データは src/data/maker-notes.json。
 * 題を押すと各社のその記事が開く(会社のトップではない)。日付は記事の公開日。
 * 期限の判定(src/lib/makerNotes.ts)は表示の時点でやり直す(ビルドから日が経っても古い案内を残さない)。
 * 出せるものが無ければ何も出さない(件数を埋めない)。
 */
import React, { useEffect, useState } from 'react';
import { liveNotes, noteDay, type MakerNotesFile } from '@/lib/makerNotes';

export default function MakerNotesList({ file, category, limit = 5, title, headClass = 'yy-hp__h3' }: { file: MakerNotesFile; category?: string; limit?: number; /** 見出し。件数と取得日を右に添える(サーバーの部品から関数は渡せないので文字で受ける) */ title?: string; headClass?: string }) {
  // サーバーではビルドした時刻で組み、ブラウザで今の時刻に合わせ直す
  const [now, setNow] = useState(() => new Date(`${file.generatedAt}T12:00:00+09:00`));
  useEffect(() => setNow(new Date()), []);
  const rows = liveNotes(file, now, { category, limit });
  if (!rows.length) return null;
  return (
    <>
      {title && (
        <h3 className={headClass}>
          {title}
          <span>
            {rows.length} 件 · 各社サイトから · {noteDay(file.generatedAt)} 取得
          </span>
        </h3>
      )}
      <ul className="yy-notes">
        {rows.map((n) => (
          <li key={n.link}>
            <span className="yy-notes__meta">
              <span className="yy-notes__kind">{n.kind}</span>
              <span>{n.maker}</span>
              <time dateTime={n.date}>{noteDay(n.date)}</time>
            </span>
            <a href={n.link} target="_blank" rel="noopener noreferrer">
              {n.title}
              <span className="yy-notes__ext" aria-hidden="true"> ↗</span>
              <span className="sr-only">({n.maker} のサイト)</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
