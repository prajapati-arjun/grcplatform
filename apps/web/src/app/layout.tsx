import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { Providers } from './providers';
import './globals.css';

// ── Font ─────────────────────────────────────────────────────

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
  preload: true,
});

// ── Metadata ─────────────────────────────────────────────────

export const metadata: Metadata = {
  title: {
    default: 'Secureline GRC',
    template: '%s | Secureline GRC',
  },
  description: 'Enterprise Governance, Risk, and Compliance Platform',
  robots: {
    index: false,
    follow: false,
  },
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon-16x16.png',
    apple: '/apple-touch-icon.png',
  },
  // Domain verification tags — kept under `other` so they stay
  // distinct from product-facing meta and easy to audit/remove later.
  other: {
    'strix-verification': 'strix-verify-fdd1009ad74c001a25c54387c73c7b06',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

// ── Root Layout ───────────────────────────────────────────────

interface RootLayoutProps {
  children: React.ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body className="antialiased font-sans" suppressHydrationWarning>
        <Providers>{children}</Providers>
        {/* Vercel Analytics — privacy-friendly, no cookies, respects DNT. */}
        <Analytics />
      </body>
    </html>
  );
}
