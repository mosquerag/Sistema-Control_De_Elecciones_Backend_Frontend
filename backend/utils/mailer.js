import nodemailer from "nodemailer";

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const getBrevoConfig = () => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "VoteSecure";
  if (!apiKey || !senderEmail) return null;
  return { apiKey, senderEmail, senderName };
};

const getGmailTransporter = () => {
  const user = process.env.EMAIL_USER?.trim();
  const pass = process.env.EMAIL_APP_PASSWORD?.trim();
  if (!user || !pass) return null;
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
};

export const getEmailProvider = () => {
  if (getBrevoConfig()) return "brevo";
  if (process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD) return "gmail";
  return null;
};

/**
 * Envía un correo usando Brevo REST API (preferido, funciona sobre HTTPS)
 * o Gmail/Nodemailer como alternativa si Brevo no está configurado.
 */
export const enviarCorreo = async ({ to, subject, html }) => {
  const brevo = getBrevoConfig();
  if (brevo) {
    try {
      const recipients = String(to)
        .split(",")
        .map((email) => email.trim())
        .filter(Boolean)
        .map((email) => ({ email }));

      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          accept: "application/json",
          "api-key": brevo.apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: brevo.senderName, email: brevo.senderEmail },
          to: recipients,
          subject,
          htmlContent: html,
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        console.error("Error de Brevo:", response.status, errText);
        return { enviado: false, motivo: `BREVO_${response.status}` };
      }

      return { enviado: true, provider: "brevo" };
    } catch (error) {
      console.error("Error al enviar correo con Brevo:", error.message);
      return { enviado: false, motivo: error.message };
    }
  }

  const transporter = getGmailTransporter();
  if (!transporter) {
    console.warn(
      "⚠️ Ni Brevo (BREVO_API_KEY/BREVO_SENDER_EMAIL) ni Gmail (EMAIL_USER/EMAIL_APP_PASSWORD) están configurados — correo no enviado.",
    );
    return { enviado: false, motivo: "NO_CONFIGURADO" };
  }

  try {
    await transporter.sendMail({
      from: `"VoteSecure" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html,
    });
    return { enviado: true, provider: "gmail" };
  } catch (error) {
    console.error("Error al enviar correo con Gmail:", error.message);
    return { enviado: false, motivo: error.message };
  }
};

const roleLabel = (rol) => {
  if (rol === "admin") return "administrador";
  if (rol === "candidato") return "candidato";
  return "ciudadano";
};

export const notificarNuevoAdminGoogle = async (adminsExistentes, nuevoAdmin) => {
  if (!adminsExistentes || adminsExistentes.length === 0) return;

  const destinatarios = adminsExistentes.map((a) => a.email).join(",");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #1e3a8a;">Nuevo administrador registrado</h2>
      <p>Se registró un nuevo administrador en <strong>VoteSecure</strong> usando su cuenta de Google:</p>
      <ul>
        <li><strong>Nombre:</strong> ${escapeHtml(nuevoAdmin.nombre)}</li>
        <li><strong>Correo:</strong> ${escapeHtml(nuevoAdmin.email)}</li>
      </ul>
      <p style="color:#64748b; font-size: 13px;">Este correo es informativo.</p>
    </div>
  `;

  return enviarCorreo({
    to: destinatarios,
    subject: "Nuevo administrador registrado con Google — VoteSecure",
    html,
  });
};

/**
 * Envía correo de confirmación al usuario que se acaba de registrar con Google,
 * incluyendo el enlace para verificar que realmente fue él/ella.
 */
export const notificarRegistroGoogleAlUsuario = async (usuario, verifyUrl = null) => {
  const rolTexto = roleLabel(usuario.rol);
  const estadoTexto =
    usuario.estado === "activo"
      ? "ya está activa"
      : "está pendiente de aprobación por un administrador";
  const safeVerifyUrl =
    verifyUrl && /^https?:\/\//i.test(verifyUrl) ? escapeHtml(verifyUrl) : null;

  const botonVerificacion = safeVerifyUrl
    ? `
      <p style="margin: 24px 0; text-align: center;">
        <a href="${safeVerifyUrl}" style="background: #1e3a8a; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: 600; display: inline-block;">
          Sí, fui yo — Confirmar mi registro
        </a>
      </p>
      <p style="color: #64748b; font-size: 12px; text-align: center;">
        Este enlace de confirmación vence en 24 horas.
      </p>
    `
    : "";

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px;">
      <h2 style="color: #1e3a8a; margin-top: 0;">¡Bienvenido a VoteSecure!</h2>
      <p>Hola <strong>${escapeHtml(usuario.nombre)}</strong>,</p>
      <p>Confirmamos que te registraste en <strong>VoteSecure</strong> usando tu cuenta de Google (<strong>${escapeHtml(usuario.email)}</strong>).</p>
      <p>Tu cuenta de <strong>${escapeHtml(rolTexto)}</strong> ${estadoTexto}.</p>
      ${botonVerificacion}
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="color: #64748b; font-size: 13px; margin-bottom: 0;">
        Si <strong>no fuiste tú</strong> quien realizó este registro, ignora el botón de confirmación y cambia la contraseña de tu cuenta de Google o contacta al equipo de soporte.
      </p>
    </div>
  `;

  return enviarCorreo({
    to: usuario.email,
    subject: "Confirma tu registro con Google — VoteSecure",
    html,
  });
};

/**
 * Notifica al usuario cada vez que inicia sesión con Google.
 */
export const notificarLoginGoogleAlUsuario = async (usuario) => {
  const rolTexto = roleLabel(usuario.rol);
  const fecha = new Date().toLocaleString("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px;">
      <h2 style="color: #1e3a8a; margin-top: 0;">Nuevo inicio de sesión con Google</h2>
      <p>Hola <strong>${escapeHtml(usuario.nombre)}</strong>,</p>
      <p>Se detectó un inicio de sesión en tu cuenta de <strong>${escapeHtml(rolTexto)}</strong> en <strong>VoteSecure</strong> usando tu cuenta de Google (<strong>${escapeHtml(usuario.email)}</strong>).</p>
      <p style="font-size: 13px; color: #475569;"><strong>Fecha y hora:</strong> ${escapeHtml(fecha)}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="color: #64748b; font-size: 13px; margin-bottom: 0;">
        Si fuiste tú, no necesitas hacer nada. Si no reconoces este acceso, cambia tu contraseña de Google de inmediato y contacta al equipo de soporte.
      </p>
    </div>
  `;

  return enviarCorreo({
    to: usuario.email,
    subject: "Inicio de sesión con Google detectado — VoteSecure",
    html,
  });
};

/**
 * Envía el código numérico de 6 dígitos para confirmar el cambio de contraseña.
 */
export const enviarCodigoResetPassword = async (usuario, codigo) => {
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px;">
      <h2 style="color: #1e3a8a; margin-top: 0;">Código de verificación</h2>
      <p>Hola <strong>${escapeHtml(usuario.nombre)}</strong>,</p>
      <p>Recibimos una solicitud para cambiar la contraseña de tu cuenta en <strong>VoteSecure</strong>. Usa el siguiente código de confirmación:</p>
      <div style="margin: 24px 0; text-align: center; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px;">
        <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1e3a8a;">${escapeHtml(codigo)}</span>
      </div>
      <p style="color: #475569; font-size: 13px;">Este código vence en <strong>10 minutos</strong> y solo puede utilizarse una vez.</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="color: #64748b; font-size: 13px; margin-bottom: 0;">
        Si no solicitaste este código, ignora este correo — tu contraseña no cambiará.
      </p>
    </div>
  `;

  return enviarCorreo({
    to: usuario.email,
    subject: `${codigo} es tu código para cambiar la contraseña — VoteSecure`,
    html,
  });
};

/**
 * Envía enlace para restablecer contraseña (flujo legacy mantenido por compatibilidad).
 */
export const enviarCorreoResetPassword = async (usuario, resetToken) => {
  const baseUrl = (process.env.APP_URL || process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/+$/, "");
  const enlace = `${baseUrl}/forgot-password?token=${encodeURIComponent(resetToken)}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #1e3a8a;">Restablecer contraseña</h2>
      <p>Hola <strong>${escapeHtml(usuario.nombre)}</strong>,</p>
      <p>Solicitaste restablecer tu contraseña en VoteSecure. Haz clic en el siguiente enlace para continuar:</p>
      <p style="text-align:center; margin: 24px 0;">
        <a href="${escapeHtml(enlace)}" style="background:#1e3a8a; color:#fff; padding:12px 24px; border-radius:8px; text-decoration:none; font-weight:600;">
          Restablecer mi contraseña
        </a>
      </p>
      <p style="color:#64748b; font-size: 13px;">Este enlace vence en 5 minutos. Si no solicitaste este cambio, ignora este correo.</p>
    </div>
  `;
  return enviarCorreo({
    to: usuario.email,
    subject: "Restablece tu contraseña — VoteSecure",
    html,
  });
};
