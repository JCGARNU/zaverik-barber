// Barbería de demostración (datos ficticios): "Bowery Barber Co." en la Roma Norte, CDMX,
// con dos barberos con foto, servicios de distinta duración, citas, una persona en fila y otra en lista de espera.
// Las fechas se calculan respecto a hoy en la zona de la barbería. Un segundo negocio prueba el aislamiento.
import pg from "pg";
import { pathToFileURL } from "node:url";
import { loadEnv } from "./env";
import { hashPassword } from "../src/lib/auth";
import { addDays, localNow } from "../src/lib/format";

export const DEMO_PASSWORD = "demo1234";
const TZ = "America/Mexico_City";

// Fotografía de Unsplash (licencia Unsplash: uso comercial gratuito). Ver PHOTO_CREDITS.md.
export const PHOTOS = {
  cover: "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?fm=jpg&q=70&w=1600&h=1100&fit=crop&crop=entropy",
  luis: "https://images.unsplash.com/photo-1582893561942-d61adcb2e534?fm=jpg&q=70&w=720&h=960&fit=crop&crop=faces",
  andres: "https://images.unsplash.com/photo-1656337789708-cdf37b07112d?fm=jpg&q=70&w=720&h=960&fit=crop&crop=faces",
};

const H = (h: number, m = 0) => h * 60 + m;

export async function seed(client: pg.Client | pg.PoolClient, at = new Date()) {
  const now = localNow(TZ, at);
  const today = now.date;
  const pwd = hashPassword(DEMO_PASSWORD);
  const q = async (sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows;

  const [{ id: B }] = await q(
    `INSERT INTO businesses (slug, name, tagline, address, colonia, city, maps_url, whatsapp, timezone, cover_url)
     VALUES ('bowery','Bowery Barber Co.','Cortes clásicos, fades y barba con navaja caliente.',
             'Córdoba 142, local B','Roma Norte','Ciudad de México','https://maps.google.com/?q=C%C3%B3rdoba+142+Roma+Norte',
             '5215512345678',$1,$2) RETURNING id`, [TZ, PHOTOS.cover]);
  for (let d = 0; d < 7; d++) await q("INSERT INTO business_hours VALUES ($1,$2,$3,$4)", [B, d, d === 0 ? H(11) : H(10), d === 0 ? H(17) : H(20)]);

  const barber = async (name: string, photo: string, sort: number, bio: string) =>
    (await q("INSERT INTO barbers (business_id, name, photo_url, sort, bio) VALUES ($1,$2,$3,$4,$5) RETURNING id", [B, name, photo, sort, bio]))[0].id as string;
  const luis = await barber("Luis Ramírez", PHOTOS.luis, 1, "Fades y cortes clásicos. 9 años en el oficio.");
  const andres = await barber("Andrés Molina", PHOTOS.andres, 2, "Barba con navaja y toalla caliente.");
  for (let d = 0; d < 7; d++) {
    await q("INSERT INTO barber_shifts (business_id, barber_id, weekday, start_min, end_min, kind) VALUES ($1,$2,$3,$4,$5,'work')", [B, luis, d, d === 0 ? H(11) : H(10), d === 0 ? H(17) : H(19)]);
    await q("INSERT INTO barber_shifts (business_id, barber_id, weekday, start_min, end_min, kind) VALUES ($1,$2,$3,$4,$5,'break')", [B, luis, d, H(14), H(15)]);
    await q("INSERT INTO barber_shifts (business_id, barber_id, weekday, start_min, end_min, kind) VALUES ($1,$2,$3,$4,$5,'work')", [B, andres, d, d === 0 ? H(11) : H(11), d === 0 ? H(17) : H(20)]);
    await q("INSERT INTO barber_shifts (business_id, barber_id, weekday, start_min, end_min, kind) VALUES ($1,$2,$3,$4,$5,'break')", [B, andres, d, H(15), H(16)]);
  }
  // Andrés no trabaja dentro de 10 días (ausencia de día completo).
  await q("INSERT INTO barber_absences (business_id, barber_id, date_from, date_to, reason) VALUES ($1,$2,$3,$3,'Curso de barbería')", [B, andres, addDays(today, 10)]);

  const service = async (name: string, price: number, dur: number, sort: number, who: string[], desc: string) => {
    const [{ id }] = await q("INSERT INTO services (business_id, name, price_cents, duration_min, sort, description) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [B, name, price * 100, dur, sort, desc]);
    for (const w of who) await q("INSERT INTO barber_services VALUES ($1,$2,$3)", [B, w, id]);
    return id as string;
  };
  const corte = await service("Corte clásico", 250, 30, 1, [luis, andres], "Tijera o máquina, lavado y peinado.");
  const corteBarba = await service("Corte y barba", 420, 60, 2, [luis, andres], "Corte completo y barba con toalla caliente.");
  const barba = await service("Arreglo de barba", 180, 20, 3, [luis, andres], "Perfilado con navaja.");
  const fade = await service("Fade con diseño", 320, 45, 4, [luis], "Degradado y diseño a mano alzada.");

  await q("INSERT INTO app_users (business_id, name, email, role, password_hash) VALUES ($1,'Juan Carlos','dueno@bowery.demo','owner',$2)", [B, pwd]);
  await q("INSERT INTO app_users (business_id, name, email, role, password_hash) VALUES ($1,'Paty (mostrador)','mostrador@bowery.demo','manager',$2)", [B, pwd]);
  await q("INSERT INTO app_users (business_id, name, email, role, barber_id, password_hash) VALUES ($1,'Luis Ramírez','luis@bowery.demo','barber',$2,$3)", [B, luis, pwd]);
  await q("INSERT INTO app_users (business_id, name, email, role, barber_id, password_hash) VALUES ($1,'Andrés Molina','andres@bowery.demo','barber',$2,$3)", [B, andres, pwd]);

  const customer = async (name: string, phone: string | null, optIn: boolean, freq: number | null = null) =>
    (await q("INSERT INTO customers (business_id, name, phone, invite_opt_in, agreed_frequency_days) VALUES ($1,$2,$3,$4,$5) RETURNING id", [B, name, phone, optIn, freq]))[0].id as string;
  const diego = await customer("Diego Hernández", "5511112222", true);
  const carlos = await customer("Carlos Vega", "5522223333", true);
  const jorge = await customer("Jorge Salinas", "5533334444", false);
  const rafa = await customer("Rafael Ortiz", "5544445555", true, 28);
  const mario = await customer("Mario López", "5555556666", false);
  const ernesto = await customer("Ernesto Pineda", "5566667777", true);
  const sofia = await customer("Sofía Castañeda", "5577778888", false);
  const emilio = await customer("Emilio Ruiz", "5588889999", true);
  const alejandro = await customer("Alejandro Fuentes de la Garza", "5599990000", false);

  const prices: Record<string, number> = { [corte]: 25000, [corteBarba]: 42000, [barba]: 18000, [fade]: 32000 };
  const durs: Record<string, number> = { [corte]: 30, [corteBarba]: 60, [barba]: 20, [fade]: 45 };
  /** Cita; el estado se ajusta a la hora real: lo pasado queda completado, lo que está ocurriendo en servicio. */
  const appt = async (c: string, b: string, s: string, date: string, start: number, opts: { status?: string; source?: string } = {}) => {
    const end = start + durs[s];
    let status = opts.status ?? "booked";
    if (!opts.status || opts.status === "booked" || opts.status === "confirmed") {
      if (date < today || (date === today && end <= now.minutes)) status = "completed";
      else if (date === today && start <= now.minutes) status = "in_service";
    }
    const done = status === "completed";
    const [{ id }] = await q(
      `INSERT INTO appointments (business_id, customer_id, barber_id, service_id, date, start_min, end_min, status, price_cents, amount_cents, source,
                                 confirmed_at, confirmed_via, started_at, finished_at, cancelled_at, cancelled_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
               CASE WHEN $8 = 'confirmed' THEN now() END, CASE WHEN $8 = 'confirmed' THEN 'link' END,
               CASE WHEN $8 IN ('in_service','completed') THEN now() END, CASE WHEN $8 = 'completed' THEN now() END,
               CASE WHEN $8 = 'cancelled' THEN now() END, CASE WHEN $8 = 'cancelled' THEN 'customer' END) RETURNING id`,
      [B, c, b, s, date, start, end, status, prices[s], done ? prices[s] : null, opts.source ?? "web"]);
    return id as string;
  };

  // Historial: Diego se corta cada 21 días (mediana) y su última visita fue hace 19 → pendiente de regreso 2 días antes.
  for (const d of [-82, -61, -40, -19]) await appt(diego, luis, corte, addDays(today, d), H(12));
  // Carlos ya tiene su próxima cita del mismo servicio → no aparece en regreso.
  for (const d of [-70, -49, -28]) await appt(carlos, andres, corteBarba, addDays(today, d), H(17));
  await appt(carlos, andres, corteBarba, addDays(today, 3), H(17));
  // Jorge desactivó las invitaciones → no aparece aunque ya le toque.
  for (const d of [-66, -45, -24]) await appt(jorge, luis, fade, addDays(today, d), H(13));
  // Rafael tiene una sola visita y frecuencia acordada de 28 días.
  await appt(rafa, andres, barba, addDays(today, -27), H(18));
  // Semana pasada y esta semana para el tablero.
  await appt(ernesto, luis, corteBarba, addDays(today, -6), H(11));
  await appt(sofia, andres, corte, addDays(today, -5), H(12));
  await appt(mario, luis, corte, addDays(today, -4), H(16), { status: "cancelled" });
  await appt(alejandro, andres, barba, addDays(today, -3), H(13), { status: "no_show" });

  // Hoy. Caso obligatorio: Luis termina 11:30–12:00 y tiene cita a las 12:30; a las 12:10 le quedan 20 minutos libres.
  await appt(ernesto, luis, corte, today, H(10));
  await appt(sofia, luis, corte, today, H(11, 30));
  await appt(mario, luis, corteBarba, today, H(12, 30), { status: "confirmed" });
  await appt(ernesto, luis, barba, today, H(15));
  await appt(sofia, luis, corteBarba, today, H(15, 30), { status: "confirmed" });
  await appt(jorge, luis, corte, today, H(16, 30));
  await appt(rafa, luis, corte, today, H(17));         // Luis queda libre desde las 5:30 p. m.
  await appt(sofia, andres, corteBarba, today, H(11));
  await appt(jorge, andres, barba, today, H(13));
  await appt(alejandro, andres, corte, today, H(16, 30), { status: "confirmed" });
  await appt(ernesto, andres, corte, today, H(18));
  // Mañana: citas por confirmar (recordatorio a 24 h).
  await appt(mario, luis, corte, addDays(today, 1), H(11));
  await appt(alejandro, andres, corteBarba, addDays(today, 1), H(12));
  await appt(sofia, luis, fade, addDays(today, 1), H(17), { status: "confirmed" });

  // En fila (llegó sin cita) y en lista de espera (Avísame si se libera un horario).
  await q("INSERT INTO walkins (business_id, date, name, service_id, preferred_barber_id, created_at) VALUES ($1,$2,'Toño (gorra roja)',$3,NULL, now() - interval '6 minutes')", [B, today, corte]);
  await q(`INSERT INTO waitlist (business_id, customer_id, service_id, preferred_barber_id, weekdays, from_min, to_min, date_from, date_to)
           VALUES ($1,$2,$3,$4,'{0,1,2,3,4,5,6}',$5,$6,$7,$8)`, [B, emilio, corte, luis, H(10), H(19), today, addDays(today, 7)]);

  // Segundo negocio (aislamiento).
  const [{ id: B2 }] = await q("INSERT INTO businesses (slug, name, colonia, city, whatsapp, timezone) VALUES ('navaja-norte','Navaja Norte','Lindavista','Ciudad de México','5215598765432',$1) RETURNING id", [TZ]);
  await q("INSERT INTO app_users (business_id, name, email, role, password_hash) VALUES ($1,'Dueño Navaja','dueno@navaja.demo','owner',$2)", [B2, pwd]);
  await q("INSERT INTO customers (business_id, name, phone, invite_opt_in) VALUES ($1,'Cliente de Navaja','5511112222',true)", [B2]);

  return { B, B2, luis, andres, corte, corteBarba, barba, fade, diego, carlos, jorge, rafa, mario, ernesto, sofia, emilio, alejandro, today };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  loadEnv();
  const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error("Falta DATABASE_URL");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query("SELECT count(*)::int AS n FROM businesses");
  if (rows[0].n > 0) {
    console.log("La base ya tiene datos. Usa npm run db:reset para reiniciarla (solo base local).");
  } else {
    await client.query("BEGIN");
    const at = process.env.DEMO_NOW ? new Date(process.env.DEMO_NOW) : new Date();
    await seed(client, at);
    await client.query("COMMIT");
    console.log("Demo lista: http://localhost:3000/b/bowery  ·  panel /panel  ·  dueno@bowery.demo / demo1234");
  }
  await client.end();
}
