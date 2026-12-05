import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { db, schema } from "./db";
import { resetPasswordEmail, sendMail, verificationEmail } from "./mail";

/** Dominio de producción en Netlify. */
const PRODUCTION_HOST = "codecue-whisperer.netlify.app";

const hostOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
};

/**
 * Hosts desde los que se acepta el login. La URL base (enlaces de los correos,
 * comprobación de origen) se toma del host de cada petición si está en esta
 * lista; así no depende de que BETTER_AUTH_URL esté bien puesta.
 * - URL / DEPLOY_PRIME_URL las define Netlify (dominio propio, deploy previews).
 * - `*--host` cubre los deploy previews y branch deploys de Netlify.
 */
const allowedHosts = [
  PRODUCTION_HOST,
  `*--${PRODUCTION_HOST}`,
  hostOf(process.env.BETTER_AUTH_URL),
  hostOf(process.env.URL),
  hostOf(process.env.DEPLOY_PRIME_URL),
  "localhost:*",
].filter((h): h is string => Boolean(h));

export const auth = betterAuth({
  baseURL: {
    allowedHosts: [...new Set(allowedHosts)],
    // Si la petición llega con un host desconocido, se usa este.
    fallback: process.env.URL ?? process.env.BETTER_AUTH_URL ?? `https://${PRODUCTION_HOST}`,
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Hay que confirmar el correo antes de poder entrar.
    requireEmailVerification: true,
    autoSignIn: false,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendMail({ to: user.email, ...resetPasswordEmail(user.name, url) });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Si intenta entrar sin verificar, se reenvía el enlace.
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail({ to: user.email, ...verificationEmail(user.name, url) });
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 días
    updateAge: 60 * 60 * 24,
  },
  // nextCookies debe ir al final: permite fijar cookies desde server actions.
  plugins: [nextCookies()],
});

/** Usuario autenticado de la petición actual, o null. */
export async function currentUser() {
  const s = await auth.api.getSession({ headers: await headers() });
  return s?.user ?? null;
}
