import { AppShell } from "@/components/layout/app-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Analytics">
      <AdminGuard>{children}</AdminGuard>
    </AppShell>
  );
}
