import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAdmin } from "@/app/actions";
import { LoginForm } from "@/components/LoginForm";
import { getSession } from "@/lib/session";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?:string }> }) {
  const requested = (await searchParams).next;
  const next = requested==="statistics" || requested==="availability" || requested==="batches" ? requested : undefined;
  const session = await getSession();
  if (session?.role === "admin") redirect(next==="statistics" ? "/admin/statistics" : next==="availability" ? "/admin/availability" : next==="batches" ? "/inventory/batches" : "/admin");
  return <main className="center-page"><div className="login-wrap"><p className="eyebrow">Управление</p><h1>Вход администратора</h1><LoginForm next={next} action={loginAdmin} label="Войти в панель" /><Link href={next ? "/?next="+next : "/"} className="muted-link">← Вход сотрудника</Link></div></main>;
}
