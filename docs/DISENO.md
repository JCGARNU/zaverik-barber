# APP Barber by Zaverik · Mapa de pantallas, modelo de datos y reglas de disponibilidad

Proyecto independiente de la app de agua (repositorio propio `zaverik-barber`). Reutiliza de Zaverik Barrio · Agua lo que ya funciona: Next.js + PostgreSQL, núcleo de reglas en `src/core` sin dependencias de Next, transacciones con seguridad por fila por comercio, sesiones firmadas, formato de fechas y dinero en español de México y el **menú de mosaicos grandes** del panel para no saturar ninguna pantalla.

## 1. Mapa de pantallas

### Cliente (sin cuenta, desde el QR o un enlace)

| Ruta | Pantalla | Qué resuelve |
| --- | --- | --- |
| `/b/:barberia` | **Portada** | Foto del local a pantalla, nombre, colonia/sucursal y botón **Reservar cita** visibles al primer vistazo. Debajo: accesos a Servicios y precios, Barberos (retratos) y Ubicación y horario. |
| `/b/:barberia/reservar` | **Reserva en 5 pasos** (una sola página, conserva lo capturado al regresar) | 1 Servicio (nombre, precio, duración) · 2 **Elige a tu barbero** (Primero disponible + tarjetas con retrato, nombre y “Próximo espacio · Hoy, 5:30 p. m.”) · 3 Fecha y hora (solo espacios donde cabe el servicio completo; si no hay, siguiente fecha y “Ver otro barbero”) · 4 Tus datos (nombre, celular, casilla aparte para invitaciones) · 5 Revisa y reserva (servicio, precio, duración, sucursal, fecha, hora, foto y nombre del barbero asignado). |
| `/c/:token` | **Comprobante / Mi cita** | Datos de la cita y botones Confirmar cita, Cambiar horario y Cancelar cita (cancelar pide confirmación). Abrir la página no cambia nada. |
| `/o/:token` | **Espacio disponible** | Oferta de un horario liberado. “Apartar este espacio” vuelve a validar disponibilidad. |

### Panel del encargado (menú de mosaicos, como la app de agua)

Menú de inicio `/panel` con mosaicos grandes y cifras: **Hoy · Nueva cita · Fila · Pendientes · Avísame · Clientes · Equipo · Servicios · Tablero · Mensajes · QR · Mi barbería**. Cada mosaico abre una pantalla enfocada con botón “Menú” para regresar.

| Ruta | Pantalla |
| --- | --- |
| `/panel/hoy` | Agenda del día: selector de barbero en chips (sin tabla horizontal), cita **En curso**, **Siguiente** y **Libre**; acciones Iniciar, Terminar (con importe cobrado), +10 min de retraso, No vino. |
| `/panel/nueva-cita` | Cita capturada en mostrador o por teléfono con el mismo motor de disponibilidad. |
| `/panel/fila` | **En fila** (quien ya espera en el local) y **Agregar a la fila** con hora estimada por barbero. |
| `/panel/avisame` | Lista **Avísame si se libera un horario**: servicio, días y horas que le sirven, barbero preferido y teléfono. |
| `/panel/pendientes` | Bandeja: Por atender · Pospuestos · Enviados. Detalle con texto final, **Abrir WhatsApp**, Marcar como enviado / Dejar pendiente, Registrar respuesta. |
| `/panel/cita/:id` | Detalle de cita: estado, historial de cambios, Registrar respuesta, cambiar horario, cancelar. |
| `/panel/clientes` y `/panel/clientes/:id` | Búsqueda y historial: visitas, barbero, importe, próxima cita, frecuencia de regreso, invitaciones sí/no. |
| `/panel/equipo` y `/panel/equipo/:id` | Barberos: foto (tomar o subir, recortar, vista previa, reemplazar, quitar), servicios, horario, descansos y ausencias. |
| `/panel/servicios` | Nombre, precio MXN, duración y barberos habilitados. |
| `/panel/tablero` | Semana: reservadas, completadas, canceladas, ausencias, espacios liberados que se ocuparon de nuevo; invitaciones de regreso (envíos reportados, reservas atribuibles, visitas completadas, ingreso). |
| `/panel/mensajes` | Plantillas editables. |
| `/panel/qr` | QR imprimible que abre la página de reservas. |
| `/panel/negocio` | Nombre, logo, portada, dirección, colonia, horario de apertura, zona horaria, WhatsApp, anticipación de recordatorios y de invitaciones. |

El barbero entra al mismo panel y solo ve **Hoy** con su jornada (iniciar y terminar servicios).

## 2. Modelo mínimo de datos (PostgreSQL)

Todas las tablas llevan `business_id` y seguridad por fila. Fechas y horas se guardan como fecha local + minutos desde medianoche en la zona del comercio; los instantes (creado, cancelado, enviado) en UTC.

- **businesses**: slug, nombre, logo, portada, dirección, colonia, ciudad, zona horaria, WhatsApp, paso de agenda (15 min), anticipación de recordatorio (24 h), anticipación de invitación (2 días), vigencia de enlaces.
- **business_hours**: día de la semana, apertura, cierre.
- **media**: imagen optimizada (WebP) guardada en la base, con ancho y alto. Sirve fotos de equipo, logo y portada.
- **app_users**: correo, contraseña (scrypt), rol `owner | manager | barber`, barbero vinculado.
- **barbers**: nombre visible, foto (original + retrato recortado + recorte elegido), orden, activo.
- **barber_shifts / barber_breaks**: turnos y descansos por día de la semana. **barber_absences**: ausencias por rango de fechas (día completo u horas).
- **services** y **barber_services**: nombre, precio en centavos MXN, duración en minutos y quién lo realiza.
- **customers**: nombre, celular normalizado (+52), acepta invitaciones (sí/no), frecuencia acordada (días).
- **appointments**: cliente, barbero, servicio, fecha, inicio y fin, estado `booked | confirmed | in_service | completed | cancelled | no_show`, precio congelado, importe cobrado al terminar, origen (web, mostrador, fila, oferta, invitación), “eligió Primero disponible”, retraso registrado, confirmación (enlace, chat, mostrador), atribución a invitación u oferta. **Restricción de exclusión**: un barbero no puede tener dos citas activas que se traslapen (garantía final contra doble reserva).
- **appointment_events**: bitácora (creada, confirmada, cambio de horario, cancelada, iniciada, terminada).
- **walkins**: En fila (nombre o alias, servicio, barbero preferido, estado, cita creada al iniciar).
- **waitlist**: Avísame (servicio, días de la semana, rango de horas, rango de fechas, barbero preferido, teléfono).
- **access_tokens**: enlaces individuales (`manage`, `offer`, `invite`), solo se guarda el hash SHA‑256, con vencimiento y la cita u oferta a la que dan acceso.
- **offers**: espacio liberado ofrecido a una persona en lista de espera (barbero, fecha, hora, cita cancelada de origen, estado).
- **pending_items**: bandeja (tipo, cliente, cita/servicio, motivo, clave anti‑duplicado única, estado `open | snoozed | sent | done | dismissed | expired`, posponer hasta).
- **message_log**: envíos **reportados por el encargado** (plantilla, texto final, quién y cuándo).
- **templates**: textos editables por plantilla.

## 3. Reglas de disponibilidad

1. **Tiempo disponible de un barbero en una fecha** = sus turnos de ese día ∩ horario de apertura − descansos − ausencias − citas activas (reservada, confirmada, en servicio). Una cita en servicio con retraso se extiende hasta su fin + retraso.
2. **Espacio válido**: empieza en múltiplo del paso (15 min) y el servicio **completo** cabe sin tocar otra cita, descanso o cierre. Hoy, solo a partir de ahora + 10 min. Horizonte de 21 días.
3. **Cada servicio se calcula por separado** con su propia duración (un corte de 30 min y uno con barba de 60 min tienen listas distintas).
4. **Barberos visibles**: solo los que realizan el servicio. **Próximo espacio** = primer espacio válido desde ahora.
5. **Primero disponible**: une los espacios de los barberos habilitados; para cada hora asigna al barbero libre con menos minutos reservados ese día (empate: orden del equipo). El cliente ve el nombre y foto del asignado antes de reservar.
6. **Al guardar**: dentro de una transacción se bloquea al barbero, se recalcula la disponibilidad en el servidor y se inserta; la restricción de exclusión impide traslapes aunque lleguen dos solicitudes al mismo milisegundo. Quien pierde recibe alternativas (siguientes horarios del mismo barbero y otros barberos a esa hora).
7. **Cambio de horario**: la misma fila de la cita se actualiza en una sola transacción. Si el nuevo espacio ya no está, se revierte y la cita original sigue intacta.
8. **Clientes sin cita (fila)**: por barbero se simula la línea de tiempo desde ahora: tiempo restante del servicio en curso (+ retraso), personas en fila antes (en orden de llegada), citas reservadas y descansos. A cada persona se le asigna el primer hueco donde **cabe completo** su servicio sin invadir la siguiente reserva. La estimación se recalcula al terminar un servicio, iniciar otro o registrar un retraso.
   *Caso obligatorio*: a las 12:10 Luis tiene 20 min libres antes de su cita de 12:30; un corte de 30 min no cabe. La app ofrece a otro barbero que sí puede terminarlo o muestra la siguiente hora viable con Luis (al terminar su cita de 12:30).
9. **Espacio liberado**: al cancelarse una cita se buscan personas en Avísame cuyo servicio quepa en el hueco, en sus días y horas, con su barbero preferido (o cualquiera). Se crea una oferta y un pendiente. Ofrecer no aparta: al aceptar se valida otra vez.
10. **Enlaces**: aleatorios de 32 bytes, se guarda solo su hash, vencen (gestión: al terminar el día de la cita; oferta: al inicio del espacio; invitación: 14 días) y solo dan acceso a su cita u oferta. Abrir un enlace nunca modifica nada.

## 4. Pendientes y WhatsApp manual (fase 2)

- **Cita por confirmar**: cita reservada sin confirmar que empieza dentro de la anticipación (24 h configurable). Desaparece si se confirma, cancela o pasa.
- **Cambio solicitado**: el cliente tocó Cambiar horario o el encargado registró “Pidió cambio”. Se cierra cuando la cita cambia o se cancela.
- **Espacio liberado**: cancelación compatible con alguien en Avísame. Se retira si el espacio se ocupa o pasa.
- **Próxima visita sugerida**: con 3+ visitas completadas del servicio se usa la **mediana** de intervalos; con menos, la frecuencia acordada. Aparece N días antes (2, configurable) si el cliente acepta invitaciones y no tiene cita futura de ese servicio.
- Clave anti‑duplicado por tipo + cita/cliente/servicio. Posponer, descartar o atender. Abrir WhatsApp (`https://wa.me/52XXXXXXXXXX?text=…`) **nunca** acredita el envío: al regresar se elige Marcar como enviado o Dejar pendiente.
- Sin Meta, sin WhatsApp Cloud API, sin Twilio, sin bots ni lectura de chats.
