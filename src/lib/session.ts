import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getBusinessById, getBusinessBySlug, type Business } from "@/core/business";
import { withBusiness, withPublic } from "@/lib/db";
import { readSession, SESSION_COOKIE, type Session } from "@/lib/auth";

export async function getSession(): Promise<Session | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Sesión del panel. El barbero solo entra a su jornada. */
export async function requireStaff(roles: Session["role"][] = ["owner", "manager"]): Promise<{ session: Session; business: Business }> {
  const session = await getSession();
  if (!session) redirect("/panel/login");
  if (!roles.includes(session.role)) redirect(session.role === "barber" ? "/panel/hoy" : "/panel");
  const business = await withBusiness(session.businessId, async (tx) => {
    const { rows } = await tx.query("SELECT 1 FROM app_users WHERE id = $1 AND active", [session.userId]);
    return rows[0] ? getBusinessById(tx, session.businessId) : null;
  });
  if (!business) redirect("/panel/login");
  return { session, business };
}

export async function businessFromSlug(slug: string): Promise<Business | null> {
  return withPublic((tx) => getBusinessBySlug(tx, slug));
}

/** URL pública para enlaces y QR: PUBLIC_BASE_URL o el host de la petición. */
export async function baseUrl(): Promise<string> {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
