const Anthropic = require('@anthropic-ai/sdk');
const { pool } = require('../config/db');

/**
 * Fetch strictly read-only campus context for the logged-in user.
 */
async function buildReadOnlyCampusContext(user) {
  const [upcomingPlacements] = await pool.query(
    `SELECT company_name, job_role, package_lpa, required_cgpa, required_skills, eligible_departments,
            placement_date, start_time, venue, status
     FROM placements
     WHERE status IN ('UPCOMING', 'ACTIVE')
     ORDER BY placement_date ASC
     LIMIT 8`
  );

  const [upcomingEvents] = await pool.query(
    `SELECT title, category, event_date, start_time, venue, eligible_departments, min_cgpa, status
     FROM events
     WHERE status IN ('UPCOMING', 'ACTIVE')
     ORDER BY event_date ASC
     LIMIT 8`
  );

  let studentContext = null;
  let attendanceSummary = [];

  if (user.role === 'student' && user.student_id) {
    const [stuRows] = await pool.query(
      `SELECT roll_number, department, year_of_study, cgpa, skills
       FROM students WHERE id = ? LIMIT 1`,
      [user.student_id]
    );
    studentContext = stuRows[0] || null;

    const [attRows] = await pool.query(
      `SELECT a.target_type, a.status, a.marked_at, e.title AS event_title, p.company_name
       FROM attendance a
       LEFT JOIN events e ON e.id = a.event_id
       LEFT JOIN placements p ON p.id = a.placement_id
       WHERE a.student_id = ?
       ORDER BY a.marked_at DESC
       LIMIT 10`,
      [user.student_id]
    );
    attendanceSummary = attRows;
  }

  return {
    user: { name: user.name, role: user.role },
    student: studentContext,
    upcomingPlacements,
    upcomingEvents,
    attendanceSummary,
  };
}

function generateMockReply(message, context) {
  const q = String(message || '').toLowerCase();
  const { student, upcomingPlacements, upcomingEvents, attendanceSummary } = context;

  if (q.includes('eligib') || q.includes('cgpa') || q.includes('qualif')) {
    if (!student) {
      return `Placement eligibility depends on required CGPA and eligible departments listed on each drive. Active drives currently include ${upcomingPlacements.map((p) => `${p.company_name} (Min CGPA ${p.required_cgpa})`).join(', ') || 'none right now'}.`;
    }
    const eligibleDrives = upcomingPlacements.filter((p) => {
      const cgpaOk = Number(student.cgpa) >= Number(p.required_cgpa || 0);
      const depts = String(p.eligible_departments || 'ALL').toUpperCase();
      const deptOk = depts === 'ALL' || depts.split(',').map((d) => d.trim()).includes(student.department.toUpperCase());
      return cgpaOk && deptOk;
    });
    return eligibleDrives.length
      ? `Based on your profile (${student.department}, CGPA ${student.cgpa}), you are eligible for ${eligibleDrives.length} drive(s): ${eligibleDrives.map((d) => `${d.company_name} - ${d.job_role} (Min CGPA ${d.required_cgpa})`).join('; ')}. Open the Placement Drives tab to register!`
      : `With your current CGPA of ${student.cgpa} (${student.department}), none of the active drives match right now, or check all drives in the Placements page.`;
  }

  if (q.includes('placement') || q.includes('company') || q.includes('job') || q.includes('drive')) {
    if (!upcomingPlacements.length) {
      return 'There are no upcoming or active placement drives scheduled right now. Check back soon!';
    }
    const list = upcomingPlacements
      .slice(0, 4)
      .map((p) => `${p.company_name} (${p.job_role}, ${p.package_lpa || 'CTC TBD'}, Min CGPA ${p.required_cgpa}, Venue: ${p.venue}, Status: ${p.status})`)
      .join(' | ');
    return `Here are the upcoming & active placement drives: ${list}. You can register directly from the Placements page.`;
  }

  if (q.includes('event') || q.includes('workshop') || q.includes('hackathon') || q.includes('seminar')) {
    if (!upcomingEvents.length) {
      return 'There are no upcoming college events scheduled right now.';
    }
    const list = upcomingEvents
      .slice(0, 4)
      .map((e) => `${e.title} (${e.category} at ${e.venue}, Status: ${e.status})`)
      .join(' | ');
    return `Upcoming & active campus events: ${list}. Visit the Events page to register and check attendance status.`;
  }

  if (q.includes('attend') || q.includes('qr') || q.includes('gps') || q.includes('present') || q.includes('absent')) {
    const present = attendanceSummary.filter((a) => a.status === 'PRESENT').length;
    const absent = attendanceSummary.filter((a) => a.status === 'ABSENT').length;
    const tip = 'To mark attendance, open "QR Attendance", scan the coordinator QR code, and allow browser GPS location access within the venue radius.';
    if (!attendanceSummary.length) {
      return `You have no recorded attendance entries yet. ${tip}`;
    }
    return `Your attendance summary: ${present} PRESENT, ${absent} ABSENT across ${attendanceSummary.length} recent record(s). ${tip}`;
  }

  if (q.includes('help') || q.includes('navigate') || q.includes('how') || q.includes('where')) {
    return 'Use the left sidebar to switch between Dashboard, Placement Drives, College Events, QR Attendance (camera + GPS verification), Notifications, and this AI Voice Assistant. Note: As an AI assistant, I can explain schedules and eligibility, though I cannot edit official records.';
  }

  return `Hi ${context.user.name}! I'm your Smart Campus AI Assistant (Mock Mode). Currently there are ${upcomingPlacements.length} upcoming/active placement drive(s) and ${upcomingEvents.length} upcoming/active event(s). Ask me about placement eligibility, upcoming events, QR+GPS attendance, or how to navigate the portal!`;
}

async function askCampusAssistant({ user, message, history = [] }) {
  const context = await buildReadOnlyCampusContext(user);
  const apiKey = (process.env.ANTHROPIC_API_KEY || '').trim();

  if (!apiKey) {
    return {
      reply: generateMockReply(message, context),
      mode: 'mock',
    };
  }

  try {
    const client = new Anthropic({ apiKey });
    const systemPrompt = [
      'You are the Smart Campus AI Assistant for a college Event & Placement Management System.',
      'Be concise, friendly, accurate, and helpful for students and staff.',
      'STRICT RULE: You are strictly read-only. You MUST NOT claim to modify student profiles, registrations, or attendance records. Tell the user to use the portal UI or contact an Admin for official changes.',
      'Use ONLY the live campus JSON context below when answering questions about events, placements, eligibility, or attendance:',
      JSON.stringify(context),
    ].join('\n\n');

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
          .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }))
      : [];

    const response = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 500,
      system: systemPrompt,
      messages: [...safeHistory, { role: 'user', content: String(message).slice(0, 1500) }],
    });

    const textBlock = response.content.find((b) => b.type === 'text');
    return {
      reply: textBlock ? textBlock.text : 'I could not generate a response right now.',
      mode: 'claude',
    };
  } catch (err) {
    console.error('Claude API error (falling back to mock mode):', err.message);
    return {
      reply: generateMockReply(message, context),
      mode: 'mock-fallback',
    };
  }
}

module.exports = { askCampusAssistant };
