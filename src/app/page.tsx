import Link from "next/link";
import { redirect } from "next/navigation";
import { loginEmployee } from "@/app/actions";
import { LoginForm } from "@/components/LoginForm";
import { getSession } from "@/lib/session";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?:string }> }) {
  const requested = (await searchParams).next;
  const next = requested==="availability" || requested==="batches" ? requested : undefined;
  const session = await getSession();
  if (next==="batches" && (session?.role==="admin" || session?.permissions?.includes("picking"))) redirect("/inventory/batches");
  if (session && next==="availability") redirect("/availability");
  if (session?.role === "employee") redirect(session.permissions?.includes("picking") ? "/scan" : "/sizes");
  if (session?.role === "admin") redirect("/admin");
  return (
    <main className="center-page">
      <div className="login-wrap">
        <p className="eyebrow">Склад</p><h1>Вход сотрудника</h1>
        <LoginForm next={next} action={loginEmployee} label="Войти" />
        <Link href={next ? "/admin/login?next="+next : "/admin/login"} className="muted-link">Вход администратора</Link>
      </div>
    </main>
  );
}
