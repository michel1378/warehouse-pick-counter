import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAdmin } from "@/app/actions";
import { LoginForm } from "@/components/LoginForm";
import { getSession } from "@/lib/session";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?:string }> }) {
  const forAvailability = (await searchParams).next === "availability";
  const session = await getSession();
  if (session?.role === "admin") redirect(forAvailability ? "/admin/availability" : "/admin");
  return <main className="center-page"><div className="login-wrap"><p className="eyebrow">Управление</p><h1>Вход администратора</h1><LoginForm forAvailability={forAvailability} action={loginAdmin} label="Войти в панель" /><Link href={forAvailability ? "/?next=availability" : "/"} className="muted-link">← Вход сотрудника</Link></div></main>;
}
