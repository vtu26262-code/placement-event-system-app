const nodemailer = require('nodemailer');

let cachedTransporter = null;

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (isSmtpConfigured()) {
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    return cachedTransporter;
  }

  return null;
}

function buildEmailLinks({ to, subject, text }) {
  if (!to) return { mailtoUrl: null, gmailUrl: null };
  const cleanTo = String(to).trim();
  const cleanSubject = String(subject || '');
  const cleanBody = String(text || '');
  return {
    mailtoUrl: `mailto:${encodeURIComponent(cleanTo)}?subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`,
    gmailUrl: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(cleanTo)}&su=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`,
  };
}

/**
 * Send email via SMTP if configured, otherwise log a safe preview and return mailto/Gmail links.
 */
async function sendEmail({ to, subject, html, text }) {
  if (!to || !String(to).trim()) {
    return {
      sent: false,
      previewMode: false,
      mailtoUrl: null,
      gmailUrl: null,
      error: 'Missing email address',
    };
  }

  const from = process.env.EMAIL_FROM || 'Smart Campus <noreply@smartcampus.edu>';
  const plainText = text || (html ? html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '');
  const { mailtoUrl, gmailUrl } = buildEmailLinks({ to, subject, text: plainText });
  const transporter = getTransporter();

  if (!transporter) {
    console.log(`[EMAIL PREVIEW MODE] To: ${to} | Subject: ${subject}`);
    return {
      sent: false,
      previewMode: true,
      mailtoUrl,
      gmailUrl,
      messageId: `preview-${Date.now()}`,
    };
  }

  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text: plainText,
      html,
    });
    return { sent: true, previewMode: false, mailtoUrl, gmailUrl, messageId: info.messageId };
  } catch (err) {
    console.error(`Failed to send email to ${to}:`, err.message);
    return { sent: false, previewMode: false, mailtoUrl, gmailUrl, error: err.message };
  }
}

module.exports = { sendEmail, isSmtpConfigured, buildEmailLinks };
