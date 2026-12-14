// yaneyuka(サイト本体)のプライバシーポリシー(/privacy/)。2026-12
// これまでは左メニューから画面を切り替えて出すだけで URL が無く、フォームから参照できなかった。
// 各 iOS アプリのプライバシーポリシー(/{app}-privacy-policy/)とは別のページ。
import type { Metadata } from 'next';
import Link from 'next/link';
import PrivacyPolicyBody, { PRIVACY_UPDATED } from '@/components/content/PrivacyPolicyBody';
import '../advertise/advertise.css';

export const metadata: Metadata = {
  title: 'プライバシーポリシー',
  description: 'yaneyuka(建築・建設業界の業務支援ポータルサイト)のプライバシーポリシー。取得する情報、利用目的、アクセスの集計、お問い合わせの記録、広告について定めます。',
  alternates: { canonical: '/privacy/' },
};

export default function PrivacyPage() {
  return (
    <div className="yy-adv yy-adv-doc">
      <div className="yy-adv-head">
        <p className="yy-adv-kicker">PRIVACY POLICY</p>
        <h1 className="yy-adv-title">yaneyuka プライバシーポリシー</h1>
        <p className="yy-adv-updated">最終改定 {PRIVACY_UPDATED}</p>
        <p className="yy-adv-note">
          yaneyuka が配信している各アプリのプライバシーポリシーは、アプリごとの別のページです(<Link href="/support/">アプリのサポート</Link>から開けます)。
        </p>
      </div>
      <PrivacyPolicyBody />
    </div>
  );
}
