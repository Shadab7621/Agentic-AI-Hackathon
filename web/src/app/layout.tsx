import type { Metadata, Viewport } from 'next';
import './fonts.css';
import './globals.css';
import { Hover } from '@/components/Hover';
import { SmoothScroll } from '@/components/SmoothScroll';
import { THEME_SCRIPT } from '@/lib/theme-script';

export const metadata: Metadata = {
  title: { default: 'Close Call: see which payment will bounce, days before', template: '%s | Close Call' },
  description: 'Close Call reads your bank statement, warns you which automatic payment will fail next, and finds the smallest fix. Code decides, AI explains, you approve.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a46e4',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script below sets the theme before React starts, so the two may differ here.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SmoothScroll />
        <Hover />
        {children}
      </body>
    </html>
  );
}
