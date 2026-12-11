import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyPassword, signSession, SESSION_COOKIE } from "@/lib/auth";
import { withPublic } from "@/lib/db";
import { COOKIE_OPTS } from "@/lib/http";

async function login(form: FormData) {
  "use server";
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const user = await withPublic(async (tx) => (await tx.query("SELECT * FROM auth_find_user($1)", [email])).rows[0]);
  if (!user || !verifyPassword(password, user.password_hash)) redirect("/panel/login?e=1");
  (await cookies()).set(SESSION_COOKIE, signSession({ userId: user.id, businessId: user.business_id, role: user.role, name: user.name, barberId: user.barber_id }), { ...COOKIE_OPTS, maxAge: 60 * 60 * 24 * 14 });
  redirect(user.role === "barber" ? "/panel/hoy" : "/panel");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <div style={{ minHeight: "100svh", background: "var(--carbon)", color: "var(--ivory)" }}>
      <main className="wrap" style={{ paddingTop: 56 }}>
        <div className="eyebrow">APP Barber by Zaverik</div>
        <h1 style={{ fontSize: "2.8rem" }}>Panel de la barbería</h1>
        <p style={{ opacity: 0.8 }}>Agenda, fila de mostrador y pendientes.</p>
        {e && <div className="alert bad" style={{ color: "var(--ink)" }}>Correo o contraseña incorrectos.</div>}
        <form action={login}>
          <label htmlFor="email">Correo</label>
          <input id="email" name="email" type="email" autoComplete="username" required />
          <label htmlFor="password">Contraseña</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
          <div style={{ height: 18 }} />
          <button className="btn">Entrar</button>
        </form>
        <p className="small" style={{ opacity: 0.7, marginTop: 24 }}>Demo: dueno@bowery.demo · mostrador@bowery.demo · luis@bowery.demo — contraseña demo1234</p>
      </main>
    </div>
  );
}
