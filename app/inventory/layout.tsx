import { AppShell } from "@/components/layout/app-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Inventory">
      <AdminGuard>{children}</AdminGuard>
    </AppShell>
  );
}
