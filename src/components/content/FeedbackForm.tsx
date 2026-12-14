'use client';

import React from 'react';
import { useAuth } from '../../lib/AuthContext';
import { FeedbackFormBody } from './ContactForms';

/** ご意見・ご要望。入力の仕様と送信は ContactForms(広告相談・訂正と共通) */
const FeedbackForm: React.FC = () => {
  const { isLoggedIn, currentUser } = useAuth();
  return (
    <div>
      <h2 className="text-xl font-semibold mb-2">ご意見・ご要望</h2>
      <p className="text-[13px] mb-4 max-w-[720px]">
        yaneyuka をより良いサービスにするため、機能追加のご希望や改善点・不具合のご報告などをお寄せください。頂いた内容は運営が確認し、今後のアップデートに活かします。
      </p>
      <FeedbackFormBody user={isLoggedIn ? currentUser?.uid : undefined} />
    </div>
  );
};

export default FeedbackForm;
