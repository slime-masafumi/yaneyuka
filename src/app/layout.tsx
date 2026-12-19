import { Inter, JetBrains_Mono, Cormorant_Garamond, Noto_Serif_JP } from 'next/font/google'
import './globals.css'
import '@/components/layout/site.css'
import ClientSideEffects from './ClientSideEffects';
import ClientProviders from './ClientProviders';
import type { Metadata, Viewport } from 'next';

const inter = Inter({ subsets: ['latin'] })
// 補助の等幅（番号・ラベル・日時）。ツールの見出し帯 .yy-head などが var(--font-mono) で使う
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400'], variable: '--font-mono', display: 'swap' })
// 番号・章題・数字だけに使う細い明朝。英数字は Cormorant、日本語は Noto Serif JP（.yy-serif が両方を並べて使う）。
// 大きく見せるためではなく、組版（索引・表・二重線）の品を出すため。本文は今のゴシックのまま。
const serifLatin = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-serif-latin', display: 'swap' })
const serifJp = Noto_Serif_JP({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-serif-jp', display: 'swap', preload: false })

// --- SEO: Metadata ---
export const metadata: Metadata = {
  title: {
    default: 'yaneyuka | 建築・建設業界の業務支援ポータルサイト',
    template: '%s | yaneyuka',
  },
  description:
    'yaneyukaは、建築設計・施工・設備・メーカー・職人まで建設業界全体を支援する業務効率化ポータルサイト。CADデータや添景素材、建築計算ツール、My法規、タスク管理など実務の現場で役立つ機能を無料提供。',
  metadataBase: new URL('https://yaneyuka.com'),
  alternates: {
    canonical: '/',
  },
  icons: {
    icon: '/image/favicon.png',
    apple: '/image/favicon.png',
  },
  manifest: '/manifest.json',
  robots: { index: true, follow: true },
  openGraph: {
    siteName: 'yaneyuka',
    type: 'website',
    title: 'yaneyuka | 建築・建設業界の業務支援ポータルサイト',
    description:
      '建築・建設の現場で"本当に使える"業務支援プラットフォーム。CAD添景、建築計算ツール、My法規、タスク管理などを無料で提供。',
    images: [{ url: '/image/og-default.png', width: 1200, height: 630, alt: 'yaneyuka' }],
    locale: 'ja_JP',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'yaneyuka | 建築・建設業界の業務支援ポータルサイト',
    description:
      '建築・建設の現場で"本当に使える"業務支援プラットフォーム。CAD添景、建築計算ツール、My法規、タスク管理などを無料で提供。',
    images: ['/image/og-default.png'],
  },
  // Search Console の所有権の確認(URL プレフィックス https://yaneyuka.com/、slime.design.architect のアカウント。2026-11-15)。
  // ドメインプロパティは別アカウントが DNS で確認していて、普段のアカウントから見られなかったため。消さない
  verification: {
    google: 'KlpgDZPbabqY9u-Dz1AQJCRsKtZmwIr0zw4nxiBYwis',
  },
  other: {
    'impact-site-verification': 'f2fbe835-3c4c-4ce4-a5a1-42bfec9b31c0',
  },
  formatDetection: {
    telephone: false,
  },
};

// --- SEO: Viewport (ズーム許可 = WCAG準拠) ---
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#17302A',
};

// --- JSON-LD Structured Data ---
const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'yaneyuka',
  url: 'https://yaneyuka.com/',
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: 'https://yaneyuka.com/news?q={search_term_string}',
    },
    'query-input': 'required name=search_term_string',
  },
};

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'yaneyuka（ヤネユカ／やねゆか）',
  alternateName: ['ヤネユカ', 'やねゆか', 'Yaneyuka'],
  url: 'https://yaneyuka.com/',
  description: '建築・建設業界のための業務支援ポータルサイト。',
  logo: 'https://yaneyuka.com/image/og-default.png',
  knowsAbout: ['建材メーカー', '建築設計', '施工管理', '建築資材', '建築士試験'],
  contactPoint: [
    {
      '@type': 'ContactPoint',
      // 公開する連絡先は info@yaneyuka.com で統一（法務ページ・サポートページと同じ）。
      // 配信先の実メールボックスは CONTACT_TO（api/contact）で別に設定する。
      email: 'info@yaneyuka.com',
      contactType: 'customer support',
      availableLanguage: ['ja'],
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // フォントの CSS 変数は html に付ける。:root の --yy-serif が var(--font-serif-*) を参照するので、
    // body に付けると :root からは見えず、明朝がすべて Inter に落ちていた（2026-11-13 修正）
    <html lang="ja" className={`${mono.variable} ${serifLatin.variable} ${serifJp.variable}`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap"
          rel="stylesheet"
        />
        <link rel="stylesheet" href="/css/style.css" />
        <link rel="stylesheet" href="/css/swiper.css" />
        <script
          id="ld-website"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <script
          id="ld-organization"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
      </head>
      <body className={inter.className}>
        <ClientSideEffects />
        <ClientProviders>
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
