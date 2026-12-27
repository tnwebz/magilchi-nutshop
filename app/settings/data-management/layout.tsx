import { AppShell } from "@/components/layout/app-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

export default function DataManagementLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Data Management">
      <AdminGuard>{children}</AdminGuard>
    </AppShell>
  );
}
