import { AppShell } from "@/components/layout/app-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Products">
      <AdminGuard>{children}</AdminGuard>
    </AppShell>
  );
}
