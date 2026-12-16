const { pool } = require('../config/db');
const { sendEmail, buildEmailLinks } = require('./emailService');
const { sendWhatsApp } = require('./whatsappService');

function formatSessionDate(rawDate) {
  if (!rawDate) return '';
  if (rawDate instanceof Date) return rawDate.toISOString().slice(0, 10);
  return String(rawDate).slice(0, 10);
}

function buildAbsentAlertContent({ targetType, session, studentName, assignedStatus = 'ABSENT' }) {
  const safeName = studentName || 'Student';
  if (targetType === 'placement') {
    const driveLabel = `${session.company_name} (${session.job_role})`;
    const dateStr = formatSessionDate(session.placement_date);
    const title = `Absent for Placement Drive: ${driveLabel}`;
    const body = `You are absent for this placement drive: ${driveLabel} at ${session.venue}${dateStr ? ` on ${dateStr}` : ''}. Status recorded: ${assignedStatus}. Please contact the placement coordinator if this needs review.`;
    const emailText = [
      `Hello ${safeName},`,
      '',
      `You are ${assignedStatus} for this placement drive:`,
      `- Company & Role: ${driveLabel}`,
      `- Venue: ${session.venue}`,
      dateStr ? `- Date: ${dateStr}` : null,
      '',
      'Please contact the placement coordinator if this needs review.',
    ]
      .filter((line) => line !== null)
      .join('\n');

    return {
      title,
      emailSubject: `Smart Campus Alert: ${title}`,
      message: body,
      emailText,
      emailHtml: `
        <p>Hello ${safeName},</p>
        <p>You are <strong>${assignedStatus}</strong> for this placement drive:</p>
        <ul>
          <li><strong>Company &amp; Role:</strong> ${driveLabel}</li>
          <li><strong>Venue:</strong> ${session.venue}</li>
          ${dateStr ? `<li><strong>Date:</strong> ${dateStr}</li>` : ''}
        </ul>
        <p>Please contact the placement coordinator if this needs review.</p>
      `,
      whatsappMessage: `Hello ${safeName}, you are absent for this drive: ${driveLabel} at ${session.venue}${dateStr ? ` on ${dateStr}` : ''}. Status: ${assignedStatus}. Please contact the placement coordinator if you need review.`,
    };
  }

  const dateStr = formatSessionDate(session.event_date);
  const title = `Missed Event Attendance: ${session.title}`;
  const body = `You are absent for "${session.title}" at ${session.venue}${dateStr ? ` on ${dateStr}` : ''}. Status recorded: ${assignedStatus}. Contact the coordinator if this needs review.`;
  return {
    title,
    emailSubject: `Smart Campus Alert: ${title}`,
    message: body,
    emailText: `Hello ${safeName},\n\n${body}`,
    emailHtml: `
      <p>Hello ${safeName},</p>
      <p>${body}</p>
    `,
    whatsappMessage: `Hello ${safeName}, you are absent for "${session.title}" at ${session.venue}${dateStr ? ` on ${dateStr}` : ''}. Status: ${assignedStatus}. Contact the coordinator if this needs review.`,
  };
}

/**
 * Send email + WhatsApp + dashboard notification to a student marked absent/pending for a session.
 */
async function notifyAbsentStudent({
  student,
  targetType,
  session,
  assignedStatus = 'ABSENT',
  referenceKey,
  forceResend = false,
}) {
  if (!forceResend && referenceKey) {
    const [existing] = await pool.query(
      'SELECT id FROM notifications WHERE reference_key = ? LIMIT 1',
      [referenceKey]
    );
    if (existing.length) {
      return { skipped: true, studentId: student.student_id || student.id };
    }
  }

  const content = buildAbsentAlertContent({
    targetType,
    session,
    studentName: student.name,
    assignedStatus,
  });

  const [emailResult, whatsappResult] = await Promise.all([
    sendEmail({
      to: student.email,
      subject: content.emailSubject,
      text: content.emailText || `Hello ${student.name}, ${content.message}`,
      html: content.emailHtml,
    }),
    sendWhatsApp({
      to: student.phone,
      message: content.whatsappMessage,
      studentName: student.name,
    }),
  ]);

  if (referenceKey) {
    await pool.query(
      `INSERT INTO notifications (user_id, title, message, type, reference_key, email_sent)
       VALUES (?, ?, ?, 'ABSENT_WARNING', ?, ?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         message = VALUES(message),
         email_sent = GREATEST(email_sent, VALUES(email_sent)),
         is_read = 0,
         created_at = CURRENT_TIMESTAMP`,
      [student.user_id, content.title, content.message, referenceKey, emailResult.sent ? 1 : 0]
    );
  } else {
    await pool.query(
      `INSERT INTO notifications (user_id, title, message, type, email_sent)
       VALUES (?, ?, ?, 'ABSENT_WARNING', ?)`,
      [student.user_id, content.title, content.message, emailResult.sent ? 1 : 0]
    );
  }

  const sessionLabel =
    targetType === 'placement'
      ? `${session.company_name} (${session.job_role})`
      : session.title;

  return {
    skipped: false,
    studentId: student.student_id || student.id,
    name: student.name,
    rollNumber: student.roll_number || null,
    email: student.email,
    phone: student.phone || null,
    targetType,
    sessionLabel,
    status: assignedStatus,
    emailResult,
    whatsappResult,
  };
}

function buildBulkEmailLinks({ emails, subject, text }) {
  const uniqueEmails = [...new Set((emails || []).map((e) => String(e || '').trim()).filter(Boolean))];
  if (!uniqueEmails.length) {
    return { count: 0, emails: [], mailtoBccUrl: null, gmailBccUrl: null };
  }
  const bcc = uniqueEmails.join(',');
  const cleanSubject = String(subject || 'Smart Campus Alert: Absent Reminder');
  const cleanBody = String(text || '');
  return {
    count: uniqueEmails.length,
    emails: uniqueEmails,
    mailtoBccUrl: `mailto:?bcc=${encodeURIComponent(bcc)}&subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`,
    gmailBccUrl: `https://mail.google.com/mail/?view=cm&fs=1&bcc=${encodeURIComponent(bcc)}&su=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`,
  };
}

/**
 * Dispatch absent notifications in parallel batches and build bulk compose links.
 */
async function notifyAbsentBatch(items, { bulkSubject, bulkText } = {}) {
  const results = [];
  const BATCH_SIZE = 10;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const chunk = items.slice(i, i + BATCH_SIZE);
    const chunkResults = await Promise.all(chunk.map((item) => notifyAbsentStudent(item)));
    results.push(...chunkResults);
  }

  let emailsSent = 0;
  let emailPreviews = 0;
  let whatsappsSent = 0;
  let whatsappPreviews = 0;

  for (const r of results) {
    if (r.skipped) continue;
    if (r.emailResult?.sent) emailsSent++;
    else if (r.emailResult?.previewMode) emailPreviews++;
    if (r.whatsappResult?.sent) whatsappsSent++;
    else if (r.whatsappResult?.previewMode) whatsappPreviews++;
  }

  const activeResults = results.filter((r) => !r.skipped);
  const defaultSubject = bulkSubject || 'Smart Campus Alert: Absent Attendance Reminder';
  const defaultText =
    bulkText ||
    [
      'Hello Student,',
      '',
      'You were marked ABSENT for your scheduled Smart Campus placement drive / session.',
      'Please check your Smart Campus portal or contact the placement coordinator if this needs review.',
    ].join('\n');

  const bulkEmail = buildBulkEmailLinks({
    emails: activeResults.map((r) => r.email),
    subject: defaultSubject,
    text: defaultText,
  });

  const whatsappTargets = activeResults
    .filter((r) => r.whatsappResult?.whatsappUrl)
    .map((r) => ({
      studentId: r.studentId,
      name: r.name,
      phone: r.whatsappResult.to || r.phone,
      url: r.whatsappResult.whatsappUrl,
    }));

  return {
    summary: {
      total: activeResults.length,
      emailsSent,
      emailPreviews,
      whatsappsSent,
      whatsappPreviews,
    },
    bulkEmail,
    bulkWhatsApp: {
      count: whatsappTargets.length,
      targets: whatsappTargets,
    },
    results: activeResults,
  };
}

module.exports = {
  buildAbsentAlertContent,
  buildBulkEmailLinks,
  notifyAbsentStudent,
  notifyAbsentBatch,
};
