'use client';
/**
 * 旧「掲載希望のお問い合わせ」。正式な入口は /advertise/(広告掲載のご案内)。
 * 画面切り替え(activeContent = 'registration')で開く古い経路のために残している。中身は同じフォーム。
 */
import React from 'react';
import Link from 'next/link';
import { AdvertiseForm } from './ContactForms';

const RegistrationForm: React.FC = () => (
  <div className="w-full">
    <h2 className="text-xl font-semibold mb-1 text-gray-700">広告掲載のご相談</h2>
    <p className="text-[13px] mb-4">
      掲載できる場所や流れは <Link href="/advertise/" className="underline">広告掲載のご案内</Link> にまとめています。掲載中の情報の誤りは{' '}
      <Link href="/advertise/correction/" className="underline">掲載情報の訂正・追加</Link> からご連絡ください(無料)。
    </p>
    <AdvertiseForm />
  </div>
);

export default RegistrationForm;
