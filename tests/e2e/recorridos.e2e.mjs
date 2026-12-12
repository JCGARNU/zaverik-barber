// Recorridos de aceptación en un celular simulado de 360 px (Playwright + Chrome).
// Requisitos: base con datos demo creados con DEMO_NOW=<hoy>T12:10:00-06:00 y el servidor iniciado con el mismo DEMO_NOW.
// Uso: node tests/e2e/recorridos.e2e.mjs [carpeta-capturas]
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "/tmp/barber-e2e";
mkdirSync(OUT, { recursive: true });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://postgres@localhost/zaverik_barber?host=/tmp" });
await db.connect();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctxOpts = { viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "es-MX" };
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
const shotFull = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// WhatsApp no se abre de verdad en la prueba: wa.me devuelve una página vacía.
async function newCtx() {
  const c = await browser.newContext(ctxOpts);
  await c.route(/wa\.me|images\.unsplash\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<html><body>WhatsApp</body></html>" }));
  return c;
}

const ids = Object.fromEntries((await q("SELECT name, id FROM barbers")).map((r) => [r.name.split(" ")[0], r.id]));
const svc = Object.fromEntries((await q("SELECT name, id FROM services")).map((r) => [r.name, r.id]));

// ------------------------------------------------------------ 1. Identidad y uso móvil
const pub = await newCtx();
let p = await pub.newPage();
await p.goto(`${BASE}/b/bowery`);
await shot(p, "01-portada");
const cta = await p.getByRole("link", { name: "Reservar cita" }).first().boundingBox();
check("Portada: nombre, colonia y Reservar cita en el primer vistazo (360 px)",
  cta && cta.y + cta.height <= 760 && await p.getByText("Roma Norte").first().isVisible() && await p.getByRole("heading", { name: "Bowery Barber Co." }).isVisible());
check("Portada sin desplazamiento horizontal", await noHScroll(p));
await shotFull(p, "01b-portada-completa");

// ------------------------------------------------------------ 2. Fotografía: el encargado sube y recorta la foto de Luis
const staff = await newCtx();
const s = await staff.newPage();
await s.goto(`${BASE}/panel/login`);
await s.fill("#email", "dueno@bowery.demo");
await s.fill("#password", "demo1234");
await s.getByRole("button", { name: "Entrar" }).click();
await s.waitForURL(`${BASE}/panel`);
await shot(s, "02-menu-panel");
check("Panel con menú de mosaicos sin desplazamiento horizontal", await noHScroll(s));
// Foto de prueba generada en el navegador (retrato 1200×1600).
const photo = await s.evaluate(() => {
  const c = document.createElement("canvas"); c.width = 1200; c.height = 1600;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 1600); grd.addColorStop(0, "#3b2f2a"); grd.addColorStop(1, "#111"); g.fillStyle = grd; g.fillRect(0, 0, 1200, 1600);
  g.fillStyle = "#c8a17a"; g.beginPath(); g.ellipse(600, 620, 230, 290, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#1b1b1b"; g.beginPath(); g.ellipse(600, 420, 250, 150, 0, Math.PI, 0); g.fill();
  g.fillStyle = "#a6382d"; g.fillRect(330, 1000, 540, 600);
  g.fillStyle = "#fff"; g.font = "bold 90px sans-serif"; g.fillText("LUIS", 490, 1250);
  return c.toDataURL("image/jpeg", 0.9).split(",")[1];
});
writeFileSync(`${OUT}/luis.jpg`, Buffer.from(photo, "base64"));
await s.goto(`${BASE}/panel/equipo/${ids.Luis}`);
await s.setInputFiles('[data-testid="photo-gallery"]', `${OUT}/luis.jpg`);
await s.waitForSelector('[data-testid="crop-canvas"]');
const cv = await s.locator('[data-testid="crop-canvas"]').boundingBox();
await s.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
await s.mouse.down(); await s.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2 + 40, { steps: 5 }); await s.mouse.up();
await s.locator("#zoom").fill("1.3");
await shot(s, "03-recorte-foto");
await s.getByRole("button", { name: "Vista previa" }).click();
await shot(s, "04-vista-previa-foto");
await s.getByTestId("photo-save").click();
await s.getByText("Foto guardada").waitFor();
const [luis] = await q("SELECT photo_media_id, photo_crop FROM barbers WHERE id = $1", [ids.Luis]);
const media = await q("SELECT mime, octet_length(bytes) AS size, width, height FROM media WHERE id = $1", [luis.photo_media_id]);
check("Foto de Luis guardada optimizada con su recorte", luis.photo_media_id && media[0].width === 600 && media[0].height === 800 && media[0].size < 150000 && luis.photo_crop?.zoom > 1.2,
  `${media[0]?.mime} ${media[0]?.width}×${media[0]?.height}, ${Math.round(media[0]?.size / 1024)} KB, zoom ${luis.photo_crop?.zoom}`);
const photoUrl = `/m/${luis.photo_media_id}`;

// ------------------------------------------------------------ 3. Reserva pública con el retrato de Luis
p = await pub.newPage();
await p.goto(`${BASE}/b/bowery/reservar`);
await p.getByRole("button", { name: /Corte clásico/ }).click();
await p.getByRole("heading", { name: "Elige a tu barbero" }).waitFor();
await p.getByText("Próximo espacio", { exact: false }).first().waitFor();
await shot(p, "05-elige-barbero");
const cardImg = await p.locator(".barber-card", { hasText: "Luis Ramírez" }).locator("img").getAttribute("src");
check("Elige a tu barbero: Primero disponible y tarjeta de Luis con su retrato y próximo espacio",
  await p.getByText("Primero disponible").isVisible() && cardImg === photoUrl && await p.locator(".barber-card", { hasText: "Luis Ramírez" }).getByText(/Próximo espacio · Hoy, \d+:\d{2} [ap]\. m\./).isVisible(),
  await p.locator(".barber-card", { hasText: "Luis Ramírez" }).locator(".next").innerText());
check("Selección de barbero sin desplazamiento horizontal", await noHScroll(p));
await p.locator(".barber-card", { hasText: "Luis Ramírez" }).click();
await p.locator(".times button").first().waitFor();
await shot(p, "06-fecha-hora");
check("Fecha y hora: tira de días y horas legibles sin desplazamiento horizontal", await noHScroll(p));
// Regresar conserva la selección.
await p.locator(".flow-top .back").click();
check("Al regresar se conserva el barbero elegido", await p.locator(".barber-card.on", { hasText: "Luis" }).isVisible());
await p.locator(".barber-card", { hasText: "Luis Ramírez" }).click();
// Se elige el último horario del día para no ocupar el hueco de 1:30 p. m. que usa la prueba de mostrador.
const firstTime = await p.locator(".times button").last().innerText();
await p.locator(".times button").last().click();
await p.fill("#n", "Gerardo Alcántara de la Peña Villaseñor");
await p.fill("#p", "55 1234 0001");
await p.getByRole("button", { name: "Continuar" }).click();
await p.getByRole("heading", { name: "Revisa y reserva" }).waitFor();
await shot(p, "07-revisar");
const reviewImg = await p.locator(".ticket .head img").getAttribute("src");
check("Resumen: servicio, precio, duración, sucursal y retrato de Luis", reviewImg === photoUrl && await p.getByText("Roma Norte").first().isVisible() && await p.getByText("$250").isVisible() && await noHScroll(p), firstTime.replace(/\n/g, " "));
await p.getByRole("button", { name: "Reservar cita" }).click();
await p.waitForURL(/\/c\/.+\?nueva=1/);
await shot(p, "08-comprobante");
const ticketImg = await p.locator(".ticket .head img").getAttribute("src");
check("Comprobante con el mismo retrato y enlace individual", ticketImg === photoUrl && await p.getByText("¡Cita reservada!").isVisible() && await noHScroll(p));
const manageUrl = p.url().replace("?nueva=1", "");

// Primero disponible muestra al barbero asignado antes de reservar.
const p2 = await pub.newPage();
await p2.goto(`${BASE}/b/bowery/reservar`);
await p2.evaluate(() => sessionStorage.clear());
await p2.goto(`${BASE}/b/bowery/reservar?servicio=${svc["Corte y barba"]}`);
await p2.getByRole("button", { name: /Primero disponible/ }).click();
await p2.locator(".times button").first().click();
await p2.fill("#n", "Iván"); await p2.fill("#p", "5512340002");
await p2.getByRole("button", { name: "Continuar" }).click();
await shot(p2, "09-primero-disponible-resumen");
check("Primero disponible: el resumen muestra nombre y foto del barbero asignado", /Luis Ramírez|Andrés Molina/i.test(await p2.locator(".ticket .head").innerText()) && !!(await p2.locator(".ticket .head .avatar").count()));
await p2.close();

// ------------------------------------------------------------ 4. Disponibilidad: dos clientes, un espacio
const tomorrow = (await q("SELECT ((now() AT TIME ZONE 'America/Mexico_City')::date + 2)::text AS d"))[0].d;
const body = (n, ph) => JSON.stringify({ serviceId: svc["Corte clásico"], barberId: ids.Andrés, date: tomorrow, start: 13 * 60 + 30, name: n, phone: ph, idempotencyKey: crypto.randomUUID() });
const [r1, r2] = await Promise.all([
  fetch(`${BASE}/api/b/bowery/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body("Uno", "5512340003") }),
  fetch(`${BASE}/api/b/bowery/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body("Dos", "5512340004") }),
]);
const loser = [r1, r2].find((r) => r.status === 409);
const loserBody = loser ? await loser.json() : null;
check("Dos clientes intentan el mismo espacio: solo uno lo obtiene y el otro recibe alternativas",
  [r1.status, r2.status].sort().join() === "200,409" && loserBody?.error?.alternatives?.length > 0, `${r1.status}/${r2.status}, ${loserBody?.error?.alternatives?.length ?? 0} alternativas`);
// Cambio de horario que falla: la cita original sigue.
const token = manageUrl.split("/c/")[1];
const [orig] = await q("SELECT a.id, a.date::text, a.start_min FROM appointments a JOIN customers c ON c.id = a.customer_id WHERE c.phone = '5512340001'");
const rf = await fetch(`${BASE}/api/c/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reschedule", date: tomorrow, start: 13 * 60 + 30, barberId: ids.Andrés }) });
const [after] = await q("SELECT date::text, start_min, status FROM appointments WHERE id = $1", [orig.id]);
check("Si el cambio de horario falla, la reserva original sigue vigente", rf.status === 409 && after.date === orig.date && after.start_min === orig.start_min && after.status === "booked");

// ------------------------------------------------------------ 5. Mostrador
await s.goto(`${BASE}/panel/fila`);
await s.selectOption("#ws", svc["Corte clásico"]);
await s.selectOption("#wb", ids.Luis);
await s.getByText("Lo antes posible").waitFor();
await shot(s, "10-fila-estimacion");
const est = await s.locator(".alert", { hasText: "Lo antes posible" }).innerText();
check("Mostrador 12:10: ofrece a quien sí termina el corte y la siguiente hora viable con Luis (respeta su cita de 12:30)",
  /Con Luis Ramírez: siguiente hora viable 1:30 p\. m\./.test(est) && !/Lo antes posible: Luis/.test(est), est.replace(/\n/g, " | "));
await s.selectOption("#wb", "");
await s.fill("#wn", "Beto (sin cita)");
await s.getByRole("button", { name: "Agregar a la fila" }).click();
await s.waitForURL(/ok=/);
const before = await s.locator(".card", { hasText: "Beto (sin cita)" }).locator(".display").innerText();
// Andrés registra 10 min de retraso en su cita de 1 p. m. → la estimación se ajusta.
const [andres1pm] = await q("SELECT id FROM appointments WHERE barber_id = $1 AND date = (now() AT TIME ZONE 'America/Mexico_City')::date AND start_min = 780", [ids.Andrés]);
await s.goto(`${BASE}/panel/hoy?b=${ids.Andrés}`);
await s.locator(".appt", { hasText: "Jorge Salinas" }).getByRole("button", { name: "+10 min" }).click();
await s.waitForURL(/ok=/);
await s.goto(`${BASE}/panel/fila`);
const afterDelay = await s.locator(".card", { hasText: "Beto (sin cita)" }).locator(".display").innerText();
check("La estimación se ajusta cuando cambia la operación (retraso registrado)", before !== afterDelay, `Beto: ${before} → ${afterDelay}`);
await shot(s, "11-fila");
check("Fila sin desplazamiento horizontal", await noHScroll(s));

// Agenda del día
await s.goto(`${BASE}/panel/hoy?b=${ids.Luis}`);
await shot(s, "12-agenda-luis");
check("Agenda: En curso / Siguiente / Libre visibles, cambio de barbero por chips y sin tabla horizontal",
  await s.locator(".flag.next").first().isVisible() && await s.locator(".free-slot").first().isVisible() && await noHScroll(s));
await s.goto(`${BASE}/panel/hoy`);
await shot(s, "12b-agenda-todos");

// ------------------------------------------------------------ 6. Fase 2 · WhatsApp
await s.goto(`${BASE}/panel/pendientes`);
await shot(s, "13-pendientes");
const confirmCards = s.locator(".card.k-confirm");
const nConfirm = await confirmCards.count();
check("Bandeja con citas por confirmar (24 h)", nConfirm >= 3, `${nConfirm} tarjetas`);
const firstName = (await confirmCards.nth(0).locator("div").nth(1).innerText()).trim();
await confirmCards.nth(0).getByRole("link", { name: "Preparar recordatorio" }).click();
await s.waitForURL(/\/panel\/pendientes\/.+/);
const pendingUrl = s.url();
const [pop] = await Promise.all([s.waitForEvent("popup"), s.getByTestId("open-wa").click()]);
const waUrl = pop.url();
await pop.close();
await s.getByText("¿Enviaste el mensaje?").waitFor();
await shot(s, "14-volver-de-whatsapp");
await s.getByRole("link", { name: "Dejar pendiente" }).click();
await s.waitForURL(/pendientes/);
const stillOpen = (await q("SELECT status FROM pending_items WHERE id = $1", [pendingUrl.split("/").pop()]))[0].status;
const logs = (await q("SELECT count(*)::int n FROM message_log"))[0].n;
check("Abrir un recordatorio y volver sin enviarlo: la alerta sigue pendiente", stillOpen === "open" && logs === 0 && /^https:\/\/wa\.me\/52\d{10}\?text=/.test(waUrl), waUrl.slice(0, 60) + "…");

// Otro cliente confirma desde su enlace.
const [c2] = await q(`SELECT p.id, p.appointment_id FROM pending_items p WHERE p.kind = 'confirm' AND p.status = 'open' AND p.id <> $1 ORDER BY p.created_at LIMIT 1`, [pendingUrl.split("/").pop()]);
await s.goto(`${BASE}/panel/pendientes/${c2.id}`);
const text = await s.locator("#msg").inputValue();
const link = text.match(/https?:\/\/\S+\/c\/[A-Za-z0-9_-]+/)[0].replace(/^https?:\/\/[^/]+/, BASE);
const cl = await pub.newPage();
await cl.goto(link);
const st0 = (await q("SELECT status FROM appointments WHERE id = $1", [c2.appointment_id]))[0].status;
await shot(cl, "15-cliente-abre-enlace");
await cl.getByRole("button", { name: "Confirmar cita" }).click();
await cl.getByText("Tu cita está confirmada").waitFor();
const st1 = (await q("SELECT status, confirmed_via FROM appointments WHERE id = $1", [c2.appointment_id]))[0];
check("Otro cliente confirma desde el enlace (abrir no cambió nada; tocar Confirmar sí)", st0 === "booked" && st1.status === "confirmed" && st1.confirmed_via === "link");

// Un tercero confirma por chat.
const [c3] = await q(`SELECT p.id, p.appointment_id FROM pending_items p JOIN appointments a ON a.id = p.appointment_id
  WHERE p.kind = 'confirm' AND a.status = 'booked' AND p.id <> $1 LIMIT 1`, [pendingUrl.split("/").pop()]);
await s.goto(`${BASE}/panel/cita/${c3.appointment_id}#responder`);
await s.getByRole("button", { name: "Confirmó" }).click();
await s.waitForURL(/responder\?r=confirm/);
await shot(s, "16-respuesta-por-chat");
const reply = await s.locator("#msg").inputValue();
const st3 = (await q("SELECT status, confirmed_via FROM appointments WHERE id = $1", [c3.appointment_id]))[0];
check("Un tercero confirma por chat: queda registrado y se ofrece la contestación predefinida", st3.status === "confirmed" && st3.confirmed_via === "chat" && reply.includes("Quedó confirmada"));
await s.goto(`${BASE}/panel/pendientes`);
const gone = !(await s.content()).includes(`/panel/pendientes/${c2.id}`) && !(await s.content()).includes(`/panel/pendientes/${c3.id}`);
check("Las tarjetas confirmadas desaparecen de la bandeja", gone);

// ------------------------------------------------------------ 7. Recuperación
// Rafael cancela su corte de 5 p. m. con Luis desde su enlace (cancelar pide confirmación).
const [rafa] = await q(`SELECT a.id FROM appointments a JOIN customers c ON c.id = a.customer_id WHERE c.name = 'Rafael Ortiz' AND a.date = (now() AT TIME ZONE 'America/Mexico_City')::date`);
await s.goto(`${BASE}/panel/pendientes`);
const rafaCard = await q(`SELECT id FROM pending_items WHERE appointment_id = $1`, [rafa.id]);
let rafaLink;
if (rafaCard[0]) {
  await s.goto(`${BASE}/panel/pendientes/${rafaCard[0].id}`);
  rafaLink = (await s.locator("#msg").inputValue()).match(/\/c\/[A-Za-z0-9_-]+/)[0];
} else {
  await s.goto(`${BASE}/panel/cita/${rafa.id}`);
  rafaLink = null;
}
const rp = await pub.newPage();
await rp.goto(`${BASE}${rafaLink}`);
await rp.getByRole("button", { name: "Cancelar cita" }).click();
await shot(rp, "17-cancelar-confirmacion");
const stillBooked = (await q("SELECT status FROM appointments WHERE id = $1", [rafa.id]))[0].status;
await rp.getByRole("button", { name: "Sí, cancelar mi cita" }).click();
await rp.getByText("Tu cita quedó cancelada").waitFor();
check("Cancelar requiere confirmación explícita", stillBooked !== "cancelled" && (await q("SELECT status FROM appointments WHERE id = $1", [rafa.id]))[0].status === "cancelled");
await s.goto(`${BASE}/panel/pendientes`);
const offerCard = s.locator(".card.k-offer", { hasText: "Emilio Ruiz" });
check("La cancelación genera una oferta compatible para Emilio (Avísame)", await offerCard.isVisible());
await offerCard.getByRole("link", { name: "Ofrecer espacio" }).click();
await s.waitForURL(/pendientes\/.+/);
const offerText = await s.locator("#msg").inputValue();
const [pop2] = await Promise.all([s.waitForEvent("popup"), s.getByTestId("open-wa").click()]);
await pop2.close();
await s.getByRole("button", { name: "Marcar como enviado" }).click();
await s.waitForURL(/ok=/);
const op = await pub.newPage();
await op.goto(offerText.match(/https?:\/\/\S+\/o\/[A-Za-z0-9_-]+/)[0].replace(/^https?:\/\/[^/]+/, BASE));
await shot(op, "18-oferta");
await op.getByRole("button", { name: "Apartar este espacio" }).click();
await op.waitForURL(/\/c\/.+nueva=1/);
await shot(op, "19-oferta-aceptada");
const [emAppt] = await q(`SELECT id, status FROM appointments WHERE offer_id IS NOT NULL`);
await s.goto(`${BASE}/panel/hoy?b=${ids.Luis}`);
await s.locator(".appt", { hasText: "Emilio Ruiz" }).getByRole("button", { name: "Iniciar" }).click();
await s.waitForURL(/ok=/);
await s.locator(".appt", { hasText: "Emilio Ruiz" }).getByRole("button", { name: "Terminar" }).click();
await s.waitForURL(/ok=/);
await s.goto(`${BASE}/panel/tablero`);
await shot(s, "20-tablero");
const reocupados = await s.locator(".kpi", { hasText: "espacios liberados que se ocuparon de nuevo" }).locator(".v").innerText();
const nOffer = (await q("SELECT count(*)::int n FROM appointments WHERE offer_id IS NOT NULL AND status = 'completed'"))[0].n;
check("El cliente acepta, completa la visita y aparece una sola vez en el tablero", emAppt && reocupados === "1" && nOffer === 1);

// ------------------------------------------------------------ 8. Reactivación
await s.goto(`${BASE}/panel/pendientes`);
const html = await s.locator("main").innerText();
check("Reactivación: Diego aparece; Carlos (cita futura) y Jorge (sin invitaciones) quedan fuera",
  /Próxima visita sugerida\s+Diego Hernández/i.test(html) && !/Próxima visita sugerida\s+Carlos Vega/i.test(html) && !/Próxima visita sugerida\s+Jorge Salinas/i.test(html));
const diegoCard = s.locator(".card.k-return", { hasText: "Diego Hernández" });
await diegoCard.getByRole("link", { name: "Preparar invitación" }).click();
await s.waitForURL(/pendientes\/.+/);
await shot(s, "21-invitacion-regreso");
const inv = await s.locator("#msg").inputValue();
check("Invitación de regreso con enlace de reserva individual", /¿Te apartamos tu próximo Corte clásico con Luis\?/.test(inv) && /reservar\?inv=/.test(inv));

await browser.close();
await db.end();
writeFileSync(`${OUT}/resultados.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} verificaciones OK`);
process.exit(failed.length ? 1 : 0);
