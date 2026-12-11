# APP Barber by Zaverik

Web móvil para barberías en México: reservas sin cuenta, fila de mostrador con espera estimada,
"Avísame si se libera un horario", bandeja de **Pendientes** con mensajes de WhatsApp por enlace
(`wa.me`, sin Meta ni bots) y tablero semanal para el dueño. Todo en español de México, pesos (MXN)
y horas claras ("12:30 p. m.").

Proyecto independiente de la app de agua (`zaverik-barrio`); reutiliza su estructura
(Next.js + Postgres con RLS por negocio, sesiones firmadas, panel con menú de mosaicos).

- Diseño (mapa de pantallas, modelo de datos y reglas): [`docs/DISENO.md`](docs/DISENO.md)
- Créditos de fotos: [`PHOTO_CREDITS.md`](PHOTO_CREDITS.md)

## Requisitos

- Node.js 22
- Postgres 16 (local, Docker o Supabase)

## Correr en tu computadora

```bash
npm install
cp .env.example .env.local        # ajusta DATABASE_URL y APP_SECRET
createdb zaverik_barber
npm run db:migrate                # crea tablas, reglas de acceso (RLS) y el rol barber_app
npm run db:seed                   # barbería demo "Bowery Barber Co."
npm run dev                       # http://localhost:3000
```

`npm run db:reset` borra todo y vuelve a crear la demo.

### Demo con hora fija

La demo está pensada para verse a las 12:10 p. m. (hay un corte en curso, gente en fila y citas a las 12:30).
Para fijar el reloj de la app:

```bash
DEMO_NOW="2026-12-14T12:10:00-06:00" npm run db:reset
DEMO_NOW="2026-12-14T12:10:00-06:00" npm run dev
```

El reloj avanza normalmente desde esa hora. Sin `DEMO_NOW` la app usa la hora real.

## Dónde entrar

| Pantalla | Ruta |
| --- | --- |
| Portada pública de la barbería | `/b/bowery` |
| Reservar (cliente, sin cuenta) | `/b/bowery/reservar` |
| Panel del equipo | `/panel` |

Usuarios demo (contraseña `demo1234`):

| Usuario | Rol |
| --- | --- |
| `dueno@bowery.demo` | Dueño: todo, incluido Tablero, Equipo, Servicios y Negocio |
| `mostrador@bowery.demo` | Encargado: Hoy, Fila, Pendientes, Clientes |
| `luis@bowery.demo` | Barbero: su agenda |
| `andres@bowery.demo` | Barbero: su agenda |

## Pruebas

```bash
npm run typecheck
npm test                          # 21 pruebas de lógica contra Postgres (TEST_DATABASE_URL)
```

Recorridos de aceptación en un celular simulado de 360 px (Playwright + Chrome):

```bash
DEMO_NOW="$(date +%F)T12:10:00-06:00" npm run db:reset
DEMO_NOW="$(date +%F)T12:10:00-06:00" npm run build && npm start &
npm run test:e2e -- /tmp/capturas  # guarda capturas de cada pantalla
```

Usa `CHROME_PATH` si Chrome no está en `/usr/bin/google-chrome`.

## WhatsApp

La app **no** se conecta a WhatsApp. Prepara el mensaje y abre `https://wa.me/<teléfono>?text=<mensaje>`;
la persona lo envía desde su propio WhatsApp y luego toca **Marcar como enviado** o **Dejar pendiente**.
Abrir el chat no cuenta como envío. Las respuestas del cliente se registran a mano (**Registrar respuesta**)
o llegan solas cuando el cliente usa su enlace individual (confirmar, cambiar o cancelar).

Los enlaces del cliente son individuales, de 32 bytes aleatorios, se guardan solo como huella SHA-256,
vencen y dan acceso únicamente a su cita.

## Publicar en Vercel

1. En Vercel importa el repositorio.
2. En el proyecto, pestaña **Storage**, crea una base **Neon** (gratis) y conéctala: Vercel agrega `DATABASE_URL` solo.
   También sirve Supabase: pega su cadena de conexión como `DATABASE_URL`.
3. En **Settings → Environment Variables** agrega `APP_SECRET` (32+ caracteres aleatorios) y, si quieres, `PUBLIC_BASE_URL`.
4. Vuelve a desplegar. `vercel.json` corre `npm run db:setup` antes de compilar: aplica las migraciones pendientes
   y crea la barbería demo solo si la base está vacía (nunca borra datos).
5. El QR de la barbería (Panel → QR) apunta a `PUBLIC_BASE_URL/b/<slug>`.

## Estructura

```
db/migrations/      esquema, RLS y restricción anti-empalme de citas
src/core/           reglas del negocio (disponibilidad, reservas, fila, pendientes, tablero)
src/lib/            base de datos, sesión, formato de fechas/horas/pesos
src/app/b/[slug]    portada y reserva pública
src/app/c/[token]   enlace individual del cliente (confirmar, cambiar, cancelar)
src/app/o/[token]   oferta de espacio liberado
src/app/panel/      panel del equipo por menús
tests/              pruebas de lógica y recorridos e2e
```
