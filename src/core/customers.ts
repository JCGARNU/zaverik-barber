import type { Tx } from "@/lib/db";
import type { Clock } from "./availability";
import { returnCandidates } from "./pending";

export async function searchCustomers(tx: Tx, q: string) {
  const term = `%${q.trim().toLowerCase()}%`;
  const digits = q.replace(/\D/g, "");
  const { rows } = await tx.query(
    `SELECT c.id, c.name, c.phone, c.invite_opt_in,
            (SELECT max(date) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS last_visit,
            (SELECT count(*)::int FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS visits,
            (SELECT min(date) FROM appointments a WHERE a.customer_id = c.id AND a.status IN ('booked','confirmed') AND a.date >= (SELECT (now() AT TIME ZONE timezone)::date FROM businesses WHERE id = c.business_id)) AS next_date
     FROM customers c
     WHERE $1 = '%%' OR lower(c.name) LIKE $1 OR ($2 <> '' AND c.phone LIKE '%' || $2 || '%')
     ORDER BY last_visit DESC NULLS LAST, c.name LIMIT 60`, [term, digits]);
  return rows;
}

export async function customerDetail(tx: Tx, id: string, clock: Clock) {
  const { rows: [c] } = await tx.query("SELECT * FROM customers WHERE id = $1", [id]);
  if (!c) return null;
  const { rows: visits } = await tx.query(
    `SELECT a.id, a.date, a.start_min, a.status, a.amount_cents, a.price_cents, a.source, s.name AS service, b.name AS barber
     FROM appointments a JOIN services s ON s.id = a.service_id JOIN barbers b ON b.id = a.barber_id
     WHERE a.customer_id = $1 ORDER BY a.date DESC, a.start_min DESC`, [id]);
  const ret = (await returnCandidates(tx, clock)).filter((r) => r.customerId === id);
  const svcNames = new Map(visits.map((v) => [v.service, v.service]));
  return { customer: c, visits, returns: ret, svcNames };
}

export async function updateCustomer(tx: Tx, id: string, p: { inviteOptIn: boolean; agreedFrequencyDays: number | null; notes: string | null }) {
  await tx.query("UPDATE customers SET invite_opt_in = $2, agreed_frequency_days = $3, notes = $4 WHERE id = $1",
    [id, p.inviteOptIn, p.agreedFrequencyDays, p.notes]);
}
