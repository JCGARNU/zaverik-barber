import type { Tx } from "@/lib/db";

export type Business = {
  id: string; slug: string; name: string; tagline: string | null;
  address: string | null; colonia: string | null; city: string | null; maps_url: string | null;
  whatsapp: string | null; timezone: string;
  logo_media_id: string | null; cover_media_id: string | null; cover_url: string | null;
  slot_step_min: number; min_lead_min: number; horizon_days: number;
  reminder_lead_hours: number; return_lead_days: number;
};

const COLS = `id, slug, name, tagline, address, colonia, city, maps_url, whatsapp, timezone, logo_media_id, cover_media_id, cover_url,
  slot_step_min, min_lead_min, horizon_days, reminder_lead_hours, return_lead_days`;

export async function getBusinessBySlug(tx: Tx, slug: string): Promise<Business | null> {
  const { rows } = await tx.query(`SELECT ${COLS} FROM businesses WHERE slug = $1`, [slug]);
  return rows[0] ?? null;
}
export async function getBusinessById(tx: Tx, id: string): Promise<Business | null> {
  const { rows } = await tx.query(`SELECT ${COLS} FROM businesses WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export function mediaUrl(id: string | null | undefined): string | null {
  return id ? `/m/${id}` : null;
}
export function coverUrl(b: Business): string | null {
  return mediaUrl(b.cover_media_id) ?? b.cover_url;
}
export function logoUrl(b: Business): string | null {
  return mediaUrl(b.logo_media_id);
}

export type Hours = { weekday: number; open_min: number; close_min: number };
export async function getHours(tx: Tx): Promise<Hours[]> {
  const { rows } = await tx.query("SELECT weekday, open_min, close_min FROM business_hours ORDER BY weekday, open_min");
  return rows;
}
