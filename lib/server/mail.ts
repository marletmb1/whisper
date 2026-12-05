import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Envío de correos. Orden de preferencia:
 * 1. Resend con dominio propio (RESEND_API_KEY + EMAIL_FROM en un dominio verificado)
 * 2. SMTP (p. ej. Gmail con contraseña de aplicación): EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_APP_PASSWORD
 * 3. Resend sin dominio (solo puede enviar al correo dueño de la cuenta de Resend)
 * 4. Consola del servidor (desarrollo)
 */

interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const env = process.env;
const smtpConfigured = Boolean(env.EMAIL_HOST && env.EMAIL_USER && env.EMAIL_APP_PASSWORD);
const resendWithDomain = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM && !env.EMAIL_FROM.includes("resend.dev"));

let transport: Transporter | null = null;
function smtp() {
  if (!transport) {
    const port = Number(env.EMAIL_PORT ?? 465);
    transport = nodemailer.createTransport({
      host: env.EMAIL_HOST,
      port,
      secure: port === 465,
      auth: { user: env.EMAIL_USER, pass: env.EMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
    });
  }
  return transport;
}

async function viaResend(mail: Mail, from: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

export async function sendMail(mail: Mail): Promise<void> {
  if (resendWithDomain) return viaResend(mail, env.EMAIL_FROM!);
  if (smtpConfigured) {
    await smtp().sendMail({ from: env.EMAIL_FROM || `CodeCue <${env.EMAIL_USER}>`, ...mail });
    return;
  }
  if (env.RESEND_API_KEY) return viaResend(mail, "CodeCue <onboarding@resend.dev>");
  console.info(`\n[mail:dev] To: ${mail.to}\nSubject: ${mail.subject}\n${mail.text}\n`);
}

export function mailProvider(): "resend" | "smtp" | "resend-sandbox" | "console" {
  if (resendWithDomain) return "resend";
  if (smtpConfigured) return "smtp";
  if (env.RESEND_API_KEY) return "resend-sandbox";
  return "console";
}

/* ------------------------------ Plantillas ------------------------------ */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function layout(title: string, body: string, cta: { label: string; url: string }, footer: string) {
  return `<!doctype html><html><body style="margin:0;background:#08090b;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#f2f2f0">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#111215;border:1px solid #23262c;border-radius:16px">
<tr><td style="padding:28px">
<div style="font-weight:700;font-size:16px">CodeCue <span style="color:#8b8d93;font-weight:400;font-size:12px;letter-spacing:2px">WHISPERER</span></div>
<h1 style="font-size:20px;margin:24px 0 12px">${title}</h1>
${body}
<p style="margin:28px 0"><a href="${esc(cta.url)}" style="background:#f2b045;color:#1a1206;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:12px;display:inline-block">${cta.label}</a></p>
<p style="font-size:12px;color:#8b8d93;line-height:1.5">${footer}<br><a href="${esc(cta.url)}" style="color:#7cc4e8;word-break:break-all">${esc(cta.url)}</a></p>
</td></tr></table></body></html>`;
}

const p = (s: string) => `<p style="font-size:14px;line-height:1.6;color:#d6d6d3;margin:0 0 8px">${s}</p>`;

export function verificationEmail(name: string, url: string): Omit<Mail, "to"> {
  const n = esc(name);
  return {
    subject: "Confirma tu correo · Confirm your email — CodeCue",
    html: layout(
      "Confirma tu correo · Confirm your email",
      p(`Hola ${n}, confirma tu correo para guardar tus entrevistas y tu banco de preguntas.`) +
        p(`Hi ${n}, confirm your email to keep your interviews and question bank.`),
      { label: "Confirmar · Confirm", url },
      "El enlace vence en 1 hora. Si no creaste esta cuenta, ignora este correo. · The link expires in 1 hour. If you didn't sign up, ignore this email.",
    ),
    text: `Hola ${name} / Hi ${name}\n\nConfirma tu correo / Confirm your email:\n${url}\n\nEl enlace vence en 1 hora / The link expires in 1 hour.`,
  };
}

export function resetPasswordEmail(name: string, url: string): Omit<Mail, "to"> {
  const n = esc(name);
  return {
    subject: "Restablece tu contraseña · Reset your password — CodeCue",
    html: layout(
      "Restablece tu contraseña · Reset your password",
      p(`Hola ${n}, recibimos una solicitud para cambiar tu contraseña.`) +
        p(`Hi ${n}, we received a request to reset your password.`),
      { label: "Nueva contraseña · New password", url },
      "El enlace vence en 1 hora. Si no lo pediste, ignora este correo; tu contraseña no cambia. · The link expires in 1 hour. If you didn't ask for this, ignore it.",
    ),
    text: `Hola ${name} / Hi ${name}\n\nRestablece tu contraseña / Reset your password:\n${url}\n\nEl enlace vence en 1 hora / The link expires in 1 hour.`,
  };
}
