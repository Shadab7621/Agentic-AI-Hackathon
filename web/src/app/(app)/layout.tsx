import { AppProvider } from '@/components/AppProvider';
import { AppShell } from '@/components/AppShell';

/** Every page with the menu. The front page stays outside, so it never calls the server. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}
