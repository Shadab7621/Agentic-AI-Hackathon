import type { Metadata, Viewport } from 'next';
import './fonts.css';
import './globals.css';
import { AppProvider } from '@/components/AppProvider';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Close Call — Code decides, AI explains, you approve',
  description:
    'Spots which automatic payment will fail next and shows the smallest step that prevents it. Built for FinPilot.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f5f5f5',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
