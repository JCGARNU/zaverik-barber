/**
 * Reloj de la app. En producción es la hora real. Para demostraciones y pruebas de recorrido
 * se puede fijar con DEMO_NOW (ISO, p. ej. 2026-12-14T12:10:00-06:00): el reloj avanza desde ahí.
 */
const started = Date.now();
export function now(): Date {
  const demo = process.env.DEMO_NOW;
  if (!demo) return new Date();
  const base = Date.parse(demo);
  return Number.isNaN(base) ? new Date() : new Date(base + (Date.now() - started));
}
