import React from 'react'
import Link from 'next/link'
import PrivacyPolicyBody, { PRIVACY_UPDATED } from './PrivacyPolicyBody'
import '@/app/advertise/advertise.css'

interface PrivacyPolicyProps {
  unreadCount?: number;
}

/** 左メニュー・下のバーから開く画面。本文は /privacy/ と同じ(PrivacyPolicyBody) */
export default function PrivacyPolicy(_: PrivacyPolicyProps) {
  return (
    <div className="yy-adv yy-adv-doc">
      <div className="yy-adv-head">
        <h2 className="yy-adv-title" style={{ border: 0, margin: 0, padding: 0 }}>yaneyuka プライバシーポリシー</h2>
        <p className="yy-adv-updated">最終改定 {PRIVACY_UPDATED} · <Link href="/privacy/">このページの URL</Link></p>
      </div>
      <PrivacyPolicyBody />
    </div>
  )
}
