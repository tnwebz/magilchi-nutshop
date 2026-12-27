import { AppShell } from "@/components/layout/app-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Dashboard">
      <AdminGuard>{children}</AdminGuard>
    </AppShell>
  );
}
