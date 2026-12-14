// 掲載情報の訂正・追加(/advertise/correction/)。2026-12
// メーカー表の各行の「訂正」から、メーカー名・分類・小分類・対象の資料・URL を引き継いで開く。
// 広告の相談とは別の窓口。正確な掲載情報を保つことは無料で行う。送られた内容は管理者が確かめてから反映する。
import Link from 'next/link';
import type { Metadata } from 'next';
import { CorrectionForm } from '@/components/content/ContactForms';
import '../advertise.css';

export const metadata: Metadata = {
  title: '掲載情報の訂正・追加(建材メーカー一覧)',
  description: 'yaneyuka の建材メーカー一覧に掲載している情報の訂正、リンク切れの報告、カタログ・CAD・取扱製品の追加を受け付けています。費用はかかりません。',
  alternates: { canonical: '/advertise/correction/' },
};

export default function CorrectionPage() {
  return (
    <div className="yy-adv yy-adv-doc">
      <div className="yy-adv-head">
        <p className="yy-adv-kicker">CORRECTION — 無料</p>
        <h1 className="yy-adv-title">掲載情報の訂正・追加</h1>
        <p className="yy-adv-lede">
          建材メーカー一覧のリンク切れ、掲載内容の誤り、新しいカタログや CAD データの追加などをお知らせください。メーカーのご担当者でなくても、気づいた方からのご連絡を歓迎します。
        </p>
        <ul>
          <li>費用はかかりません。広告のご契約とは関係なく対応します。</li>
          <li>送られた内容がそのまま公開されることはありません。運営が公式サイトで確かめてから反映します。</li>
          <li>
            広告(製品紹介・協賛)のご相談は <Link href="/advertise/">広告掲載のご案内</Link> へ。
          </li>
        </ul>
      </div>
      <CorrectionForm />
    </div>
  );
}
