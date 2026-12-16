const DEFAULT_COUNTRY_CODE = String(process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '') || '91';

/**
 * Normalize a phone number to E.164 (+<digits>) and digits-only form for wa.me.
 */
function normalizePhone(rawPhone) {
  if (!rawPhone) return null;
  const trimmed = String(rawPhone).trim();
  const hasPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');

  if (!digits) return null;

  // Handle leading 0 on local 11-digit numbers (e.g. 09876543210 -> 9876543210)
  if (!hasPlus && digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // Prepend default country code for 10-digit local numbers
  if (!hasPlus && digits.length === 10) {
    digits = `${DEFAULT_COUNTRY_CODE}${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }

  return {
    e164: `+${digits}`,
    digits,
  };
}

function getWhatsAppProvider() {
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM) {
    return 'twilio';
  }
  if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return 'meta_cloud';
  }
  if (process.env.WHATSAPP_WEBHOOK_URL) {
    return 'webhook';
  }
  return 'preview';
}

function isWhatsAppApiConfigured() {
  return getWhatsAppProvider() !== 'preview';
}

function buildWhatsAppClickToChatUrl(digits, message) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

async function sendViaTwilio({ e164, message }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const rawFrom = String(process.env.TWILIO_WHATSAPP_FROM).trim();
  const from = rawFrom.startsWith('whatsapp:') ? rawFrom : `whatsapp:${rawFrom}`;
  const to = `whatsapp:${e164}`;

  const body = new URLSearchParams({ From: from, To: to, Body: message });
  const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Twilio API error (${res.status})`);
  }
  return { messageId: data.sid };
}

async function sendViaMetaCloud({ digits, message }) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: digits,
      type: 'text',
      text: { body: message },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `Meta WhatsApp API error (${res.status})`);
  }
  return { messageId: data.messages?.[0]?.id || `meta-${Date.now()}` };
}

async function sendViaWebhook({ e164, digits, message, studentName }) {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.WHATSAPP_WEBHOOK_SECRET) {
    headers['X-Webhook-Secret'] = process.env.WHATSAPP_WEBHOOK_SECRET;
  }

  const res = await fetch(process.env.WHATSAPP_WEBHOOK_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      to: e164,
      phone: digits,
      studentName: studentName || '',
      message,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `WhatsApp webhook failed (${res.status})`);
  }
  return { messageId: `webhook-${Date.now()}` };
}

/**
 * Send a WhatsApp message via configured provider (Twilio, Meta Cloud API, or Webhook).
 * When no API credentials are configured, logs a preview and returns a wa.me click-to-chat URL.
 */
async function sendWhatsApp({ to, message, studentName = '' }) {
  const normalized = normalizePhone(to);
  if (!normalized) {
    return {
      sent: false,
      previewMode: false,
      provider: getWhatsAppProvider(),
      to: to || null,
      whatsappUrl: null,
      error: 'Missing or invalid phone number',
    };
  }

  const whatsappUrl = buildWhatsAppClickToChatUrl(normalized.digits, message);
  const provider = getWhatsAppProvider();

  if (provider === 'preview') {
    console.log(`[WHATSAPP PREVIEW MODE] To: ${normalized.e164} | Message: ${message}`);
    return {
      sent: false,
      previewMode: true,
      provider: 'preview',
      to: normalized.e164,
      whatsappUrl,
      messageId: `wa-preview-${Date.now()}`,
    };
  }

  try {
    let result;
    if (provider === 'twilio') {
      result = await sendViaTwilio({ e164: normalized.e164, message });
    } else if (provider === 'meta_cloud') {
      result = await sendViaMetaCloud({ digits: normalized.digits, message });
    } else {
      result = await sendViaWebhook({
        e164: normalized.e164,
        digits: normalized.digits,
        message,
        studentName,
      });
    }

    return {
      sent: true,
      previewMode: false,
      provider,
      to: normalized.e164,
      whatsappUrl,
      messageId: result.messageId,
    };
  } catch (err) {
    console.error(`Failed to send WhatsApp to ${normalized.e164} via ${provider}:`, err.message);
    return {
      sent: false,
      previewMode: false,
      provider,
      to: normalized.e164,
      whatsappUrl,
      error: err.message,
    };
  }
}

module.exports = {
  sendWhatsApp,
  normalizePhone,
  isWhatsAppApiConfigured,
  getWhatsAppProvider,
};
