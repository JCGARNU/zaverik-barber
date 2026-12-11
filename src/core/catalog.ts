import type { Tx } from "@/lib/db";
import { mediaUrl } from "./business";

export type Service = { id: string; name: string; description: string | null; price_cents: number; duration_min: number; active: boolean; sort: number; barber_ids: string[] };
export type Barber = { id: string; name: string; photo: string | null; photo_media_id: string | null; photo_source_id: string | null; photo_crop: { x: number; y: number; zoom: number } | null; bio: string | null; sort: number; active: boolean; service_ids: string[] };

export async function listServices(tx: Tx, opts: { all?: boolean } = {}): Promise<Service[]> {
  const { rows } = await tx.query(
    `SELECT s.id, s.name, s.description, s.price_cents, s.duration_min, s.active, s.sort,
            coalesce(array_agg(bs.barber_id) FILTER (WHERE bs.barber_id IS NOT NULL AND b.active), '{}') AS barber_ids
     FROM services s LEFT JOIN barber_services bs ON bs.service_id = s.id LEFT JOIN barbers b ON b.id = bs.barber_id
     WHERE $1 OR s.active GROUP BY s.id ORDER BY s.sort, s.name`, [!!opts.all]);
  return rows;
}

export async function listBarbers(tx: Tx, opts: { all?: boolean } = {}): Promise<Barber[]> {
  const { rows } = await tx.query(
    `SELECT b.id, b.name, b.photo_media_id, b.photo_source_id, b.photo_crop, b.photo_url, b.bio, b.sort, b.active,
            coalesce(array_agg(bs.service_id) FILTER (WHERE bs.service_id IS NOT NULL), '{}') AS service_ids
     FROM barbers b LEFT JOIN barber_services bs ON bs.barber_id = b.id
     WHERE $1 OR b.active GROUP BY b.id ORDER BY b.sort, b.name`, [!!opts.all]);
  return rows.map(hydrateBarber);
}

export function hydrateBarber(r: any): Barber {
  return { ...r, photo: mediaUrl(r.photo_media_id) ?? r.photo_url ?? null };
}

export async function getService(tx: Tx, id: string): Promise<Service | null> {
  return (await listServices(tx, { all: true })).find((s) => s.id === id) ?? null;
}
export async function getBarber(tx: Tx, id: string): Promise<Barber | null> {
  return (await listBarbers(tx, { all: true })).find((b) => b.id === id) ?? null;
}
