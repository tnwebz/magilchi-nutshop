import { AppShell } from "@/components/layout/app-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Settings">
      <AdminGuard>{children}</AdminGuard>
    </AppShell>
  );
}
