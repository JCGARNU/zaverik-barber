import { createHash, randomBytes } from "node:crypto";
import type { Tx } from "@/lib/db";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type TokenKind = "manage" | "offer" | "invite";

/** Emite un enlace individual: 32 bytes aleatorios; solo se guarda el hash, con vencimiento. */
export async function issueToken(tx: Tx, businessId: string, p: {
  kind: TokenKind; expiresAt: Date; appointmentId?: string; offerId?: string; customerId?: string; serviceId?: string; barberId?: string; messageId?: string;
}): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx.query(
    `INSERT INTO access_tokens (token_hash, business_id, kind, appointment_id, offer_id, customer_id, service_id, barber_id, message_id, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [hashToken(token), businessId, p.kind, p.appointmentId ?? null, p.offerId ?? null, p.customerId ?? null, p.serviceId ?? null,
      p.barberId ?? null, p.messageId ?? null, p.expiresAt]);
  return token;
}

export type TokenRow = {
  token_hash: string; business_id: string; kind: TokenKind; appointment_id: string | null; offer_id: string | null;
  customer_id: string | null; service_id: string | null; barber_id: string | null; message_id: string | null; expires_at: Date;
};

/** Barbería del enlace (sin sesión). Null si no existe o venció. */
export async function tokenBusiness(tx: Tx, token: string): Promise<string | null> {
  if (!token || token.length < 30 || token.length > 60) return null;
  const { rows } = await tx.query("SELECT token_business($1) AS id", [hashToken(token)]);
  return rows[0]?.id ?? null;
}

export async function readToken(tx: Tx, token: string, kind?: TokenKind): Promise<TokenRow | null> {
  const { rows } = await tx.query("SELECT * FROM access_tokens WHERE token_hash = $1 AND expires_at > now()", [hashToken(token)]);
  const r = rows[0] as TokenRow | undefined;
  if (!r || (kind && r.kind !== kind)) return null;
  return r;
}
