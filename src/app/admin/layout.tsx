import { WarehouseNav } from "@/components/WarehouseNav";
import { getSession } from "@/lib/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || session.role !== "admin") return children;
  return <><WarehouseNav name={session.name} access="admin" /><main className="admin-main">{children}</main></>;
}
