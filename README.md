# CodeCue Whisperer

Coach de práctica para entrevistas técnicas de TI (EN/ES). Un entrevistador (persona real u otro estudiante), el estudiante y la IA "susurradora" en la misma sala:

- **Detecta quién habla** (diarización de Deepgram + clasificador con Claude), con override manual *Entrevistador / Yo*.
- **Sugiere la respuesta** en cuanto termina la pregunta: un titular, tres puntos y la frase para arrancar, con enfoque en decisiones y trade-offs.
- **Evalúa lo que dijiste de verdad**, te corrige y lanza una alerta si hay un error grave.
- **Pánico** (botón o tecla `P`): guía paso a paso cuyo cursor avanza mientras hablas.
- **Mide cuánta ayuda necesitaste**: `Solo`, `Se orientó`, `La leyó` o `Guiado`.
- **Banco de preguntas** con repetición espaciada: lo que más te costó vuelve antes.

## Requisitos

- Node 20+ y pnpm
- **IA** para sugerencias, Pánico, evaluación y debrief: Claude, OpenAI, DeepSeek o cualquier proveedor compatible con OpenAI. Ver [Proveedor de IA](#proveedor-de-ia).
- `DEEPGRAM_API_KEY`: transcripción en vivo. Sin ella puedes escribir las preguntas a mano.
- `DATABASE_URL` de **Neon** (Postgres) + `BETTER_AUTH_SECRET`: cuentas con correo y contraseña, y sesiones y banco sincronizados entre dispositivos. Sin sesión iniciada, todo queda en IndexedDB del dispositivo.

```bash
cp .env.example .env.local   # y completa las claves
pnpm install
pnpm dev                     # http://localhost:3000
```

### Proveedor de IA

Toda la IA se configura con variables de entorno: uno o varios proveedores, cada uno con dos modelos (el principal para sugerir, Pánico, evaluar y debrief; el rápido para clasificar turnos y seguir el Pánico).

| Variable | Valor |
|---|---|
| `AI_PROVIDER` | `anthropic` (por defecto), `anthropic-netlify`, `openai`, `deepseek` o `openai-compatible` |
| `AI_MODEL` | modelo principal |
| `AI_MODEL_FAST` | modelo rápido (opcional; por defecto, `AI_MODEL`) |
| `AI_API_KEY` | clave del proveedor |
| `AI_BASE_URL` | opcional: gateway o endpoint propio |

Ejemplos:

```bash
# Claude directo (por defecto: claude-sonnet-5-5 + claude-haiku-5-5)
AI_API_KEY=sk-ant-...

# Claude vía Vercel AI Gateway
AI_BASE_URL=https://ai-gateway.vercel.sh
AI_API_KEY=<clave de Vercel>

# OpenAI
AI_PROVIDER=openai
AI_MODEL=<modelo principal>
AI_MODEL_FAST=<modelo rápido>
AI_API_KEY=sk-...

# DeepSeek (por defecto: deepseek-v4-pro como principal, deepseek-flash como rápido; URL https://api.deepseek.com)
AI_PROVIDER=deepseek
AI_API_KEY=sk-...

# OpenRouter, Groq u otro compatible con OpenAI
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://openrouter.ai/api/v1
AI_MODEL=<modelo>
AI_API_KEY=...
```

#### Varios proveedores a la vez

Cada proveedor puede tener su propia clave y, opcionalmente, sus modelos y URL. Los usuarios con sesión iniciada eligen cuál usar en **Setup** o tocando el chip de IA (barra lateral en desktop, vista Live en móvil). Sin sesión se usa siempre el proveedor por defecto.

| Proveedor | Clave | Opcionales |
|---|---|---|
| Claude | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL`, `ANTHROPIC_MODEL_FAST` |
| OpenAI | `OPENAI_API_KEY` | `OPENAI_MODEL` (obligatorio), `OPENAI_MODEL_FAST`, `OPENAI_BASE_URL` |
| DeepSeek | `DEEPSEEK_API_KEY` | `DEEPSEEK_MODEL`, `DEEPSEEK_MODEL_FAST`, `DEEPSEEK_BASE_URL` |
| Compatible | `OPENAI_COMPATIBLE_API_KEY` | `OPENAI_COMPATIBLE_BASE_URL` y `OPENAI_COMPATIBLE_MODEL` (obligatorios), `OPENAI_COMPATIBLE_MODEL_FAST` |

**Claude con tu clave y con los créditos de Netlify a la vez.** Netlify solo inyecta su AI Gateway (`ANTHROPIC_API_KEY` + `ANTHROPIC_BASE_URL`) si tú no definiste `ANTHROPIC_API_KEY`. Para tener ambas opciones, guarda tu clave como `CLAUDE_API_KEY` y no definas `ANTHROPIC_API_KEY`: el selector mostrará "Claude · tu clave" (directo a Anthropic) y "Claude" con la marca NETLIFY (créditos de Netlify). Para forzar uno como defecto: `AI_PROVIDER=anthropic` o `AI_PROVIDER=anthropic-netlify`.

`AI_PROVIDER` decide el proveedor por defecto (sin él, el primero con clave: Claude, OpenAI, DeepSeek, compatible). Las variables `AI_*` de la forma corta solo se aplican a ese proveedor.

```bash
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=sk-...
OPENAI_API_KEY=sk-...
OPENAI_MODEL=<modelo>
ANTHROPIC_API_KEY=sk-ant-...
```

Sin ninguna variable `AI_*`, la app usa Claude con `ANTHROPIC_API_KEY` o con las credenciales que inyecta el AI Gateway de Netlify. `/api/health` muestra el proveedor y los modelos activos, o qué falta. Los prompts están afinados para Claude: con otros proveedores conviene probar la calidad de las respuestas.

### Base de datos (Neon + Better Auth)

1. Pon en `.env.local` la URL de Neon (la del host con `-pooler`) como `DATABASE_URL`.
2. Genera el secreto: `openssl rand -base64 32` → `BETTER_AUTH_SECRET`. `BETTER_AUTH_URL` es la URL pública de la app (`http://localhost:3000` en local).
3. Crea las tablas: `pnpm db:migrate`.

Si cambias `lib/db/schema.ts`: `pnpm db:generate` (crea la migración en `drizzle/`) y luego `pnpm db:migrate`.

Al iniciar sesión, lo guardado en el dispositivo se sube a tu cuenta.

### Correo (verificación de email y recuperar contraseña)

Para entrar hay que confirmar el correo. La app usa el primer proveedor que encuentre configurado en `.env.local`:

1. **Resend con dominio propio**: `RESEND_API_KEY` + `EMAIL_FROM="CodeCue <hola@tudominio.com>"`.
2. **SMTP / Gmail**: `EMAIL_HOST=smtp.gmail.com`, `EMAIL_PORT=465`, `EMAIL_USER` y `EMAIL_APP_PASSWORD` (una [contraseña de aplicación](https://myaccount.google.com/apppasswords), requiere verificación en dos pasos). Envía a cualquier correo, unos 500 al día.
3. **Resend sin dominio**: solo envía al correo dueño de la cuenta de Resend.
4. **Nada configurado**: el enlace se imprime en la consola del servidor (útil en desarrollo).

## Scripts

| Comando | Qué hace |
|---|---|
| `pnpm dev` | servidor de desarrollo |
| `pnpm build && pnpm start` | build de producción (activa el service worker / PWA) |
| `pnpm test` | tests unitarios (lógica de sesión, nivel de ayuda, repetición espaciada, diarización) |
| `pnpm lint` | ESLint |
| `pnpm db:generate` / `pnpm db:migrate` | migraciones de Drizzle contra Neon |
| `pnpm db:studio` | explorar la base de datos |

## Estructura

```
app/(app)/{live,setup,debrief,sessions,bank}   vistas (sidebar en desktop/tablet, tabs en móvil)
app/api/{suggest,classify,panic,panic-progress,score,debrief,stt-token,health}
lib/session/live.ts      máquina de estados de la entrevista (turnos, preguntas, Pánico, scoring)
lib/session/logic.ts     lógica pura y testeada
lib/audio/deepgram.ts    micrófono → PCM 16 kHz → WebSocket de Deepgram (nova-3, multi, diarize)
lib/server/llm/          capa de IA multi-proveedor (Anthropic y OpenAI SDK)
lib/prompts/             prompts del coach
lib/store/               preferencias (zustand), repositorio IndexedDB/nube, hooks de TanStack Query
lib/db/schema.ts         tablas (Better Auth + sesiones de práctica + banco), Drizzle
lib/server/auth.ts       Better Auth (correo + contraseña)
app/api/data/*           API de datos: cada fila filtrada por el usuario autenticado
drizzle/                 migraciones SQL
```

## Notas

- El micrófono escucha una sola sala: deja el dispositivo entre ambos. Si la diarización confunde las voces, toca *Entrevistador* o *Yo*; también puedes tocar la etiqueta de cualquier turno para cambiarla.
- Las peticiones a Claude Sonnet usan `fallbacks: "default"`: si los filtros de seguridad rechazan una petición, la API la reintenta en otro modelo.
- Todos en la sala deben saber que la práctica se está transcribiendo.
