'use client';

import React, { useEffect, useRef, useState } from 'react';

const CONSENT_KEY = 'consent:v1';

interface ConsentData {
  status: 'all' | 'deny';
  timestamp: number;
}

const CookieConsent: React.FC = () => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // 案内が出ているあいだ、ページの最後に案内の高さぶんの余白を足す(選ぶ前でも、いちばん下の本文やボタンまで読める・押せる)。
  // 余白は globals.css の #yy-main-scroll::after が --yy-consent-space を読んで作る。閉じたら 0 に戻す
  useEffect(() => {
    if (!open || !box.current) return;
    const el = box.current;
    const root = document.documentElement;
    const set = () => {
      const r = el.getBoundingClientRect();
      root.style.setProperty('--yy-consent-space', `${Math.ceil(window.innerHeight - r.top + 8)}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener('resize', set);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', set);
      root.style.removeProperty('--yy-consent-space');
    };
  }, [open]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(CONSENT_KEY);
      if (!stored) {
        // 保存されていない場合は表示（初回のみ）
        setOpen(true);
      }
      // 保存されている場合は表示しない（一度保存されたら二度と表示しない）
    } catch {}
  }, []);

  const handleConsent = (status: 'all' | 'deny') => {
    try {
      const consentData: ConsentData = {
        status,
        timestamp: Date.now(),
      };
      localStorage.setItem(CONSENT_KEY, JSON.stringify(consentData));
    } catch {}
    // 同意したら解析(Firebase Analytics)をその場で起動する(src/lib/firebaseClient.ts)
    try { window.dispatchEvent(new Event('yy-consent')); } catch {}
    setOpen(false);
  };

  if (!open) return null;
  return (
    <div ref={box} role="region" aria-label="クッキーとローカル保存について" className="yy-consent fixed left-2 right-2 md:left-auto md:w-[360px] bg-white border rounded shadow p-2 text-[12px] z-[9999]">
      <div className="font-semibold mb-1 text-[12px]">クッキーとローカル保存について</div>
      <p className="text-gray-700 mb-2 leading-5">
        設定や閲覧状態をブラウザに保存します。Google のアクセス解析は同意後のみ有効にします。ページの閲覧回数は、個人を識別しない合計として同意に関わらず集計します(拒否した場合、広告や資料リンクの利用の集計は行いません)。{' '}
        <a href="/privacy/" className="underline">プライバシーポリシー</a>
      </p>
      <div className="flex gap-2 justify-end">
        <button
          className="px-2 py-1 text-[11px] border rounded"
          onClick={() => handleConsent('deny')}
        >
          拒否する
        </button>
        <button
          className="px-2 py-1 text-[11px] bg-emerald-600 text-white rounded"
          onClick={() => handleConsent('all')}
        >
          同意する
        </button>
      </div>
    </div>
  );
};

export default CookieConsent;


