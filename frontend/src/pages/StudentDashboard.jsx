import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Bot, Briefcase, Calendar, CheckCircle2, QrCode, ScanFace, XCircle } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import Modal from '../components/Modal';
import FaceCaptureBox from '../components/FaceCaptureBox';
import api from '../services/api';

export default function StudentDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState('');
  const [faceOpen, setFaceOpen] = useState(false);
  const [faceDescriptor, setFaceDescriptor] = useState(null);
  const [savingFace, setSavingFace] = useState(false);

  const loadDashboard = async () => {
    try {
      const res = await api.get('/students/me/dashboard');
      setData(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const registerPlacement = async (id) => {
    try {
      const res = await api.post(`/placements/${id}/register`);
      setAlert(res.data.message);
      loadDashboard();
    } catch (err) {
      setAlert(err.response?.data?.message || 'Registration failed.');
    }
  };

  const registerEvent = async (id) => {
    try {
      const res = await api.post(`/events/${id}/register`);
      setAlert(res.data.message);
      loadDashboard();
    } catch (err) {
      setAlert(err.response?.data?.message || 'Registration failed.');
    }
  };

  const handleEnrollMyFace = async () => {
    if (!faceDescriptor) return;
    setSavingFace(true);
    try {
      const res = await api.post('/students/me/face-enroll', { descriptor: faceDescriptor });
      setAlert(res.data.message);
      setFaceOpen(false);
      setFaceDescriptor(null);
      loadDashboard();
    } catch (err) {
      setAlert(err.response?.data?.message || 'Face enrollment failed.');
    } finally {
      setSavingFace(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Student Portal">
        <div className="card">Loading your Veltech University dashboard...</div>
        <Modal
        open={faceOpen}
        title="Enroll Your Face Biometric"
        onClose={() => setFaceOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Your 128-point facial signature is verified alongside GPS &amp; QR whenever you mark attendance Present.
          </p>
          <FaceCaptureBox
            autoStart
            capturedDescriptor={faceDescriptor}
            onCapture={(desc) => setFaceDescriptor(desc)}
            buttonLabel="Capture My Face"
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!faceDescriptor || savingFace}
            onClick={handleEnrollMyFace}
          >
            {savingFace ? 'Saving Face Biometric...' : 'Save Face Biometric'}
          </button>
        </div>
      </Modal>
    </DashboardLayout>
    );
  }

  const profile = data?.profile || {};
  const stats = data?.stats || {};

  return (
    <DashboardLayout title="Student Portal">
      {alert && <div className="alert alert-info">{alert}</div>}

      <div className="card" style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.3rem' }}>Welcome back, {profile.name}</h2>
          <p style={{ margin: '0.25rem 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            <strong>{profile.roll_number}</strong> • {profile.department} (Year {profile.year_of_study}) • CGPA:{' '}
            <strong>{Number(profile.cgpa || 0).toFixed(2)}</strong>
          </p>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Phone / WhatsApp: {profile.phone || 'Not added'} • Face Biometric:{' '}
            <strong style={{ color: profile.face_enrolled ? 'var(--success)' : 'var(--warning)' }}>
              {profile.face_enrolled ? 'Enrolled' : 'Not Enrolled'}
            </strong>{' '}
            • Skills: {profile.skills || 'Update your skills with admin'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setFaceDescriptor(null);
              setFaceOpen(true);
            }}
          >
            <ScanFace size={16} /> {profile.face_enrolled ? 'Update Face Biometric' : 'Enroll Face Biometric'}
          </button>
          <Link to="/qr-scanner" className="btn btn-primary">
            <QrCode size={16} /> Scan QR Attendance
          </Link>
          <Link to="/ai-assistant" className="btn btn-secondary">
            <Bot size={16} /> Ask AI Voice Assistant
          </Link>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="card kpi-card">
          <div>
            <div className="kpi-label">Upcoming Placements</div>
            <div className="kpi-value">{stats.upcomingPlacements ?? 0}</div>
          </div>
          <div className="kpi-icon"><Briefcase size={22} /></div>
        </div>
        <div className="card kpi-card">
          <div>
            <div className="kpi-label">Upcoming Events</div>
            <div className="kpi-value">{stats.upcomingEvents ?? 0}</div>
          </div>
          <div className="kpi-icon"><Calendar size={22} /></div>
        </div>
        <div className="card kpi-card">
          <div>
            <div className="kpi-label">Present Count</div>
            <div className="kpi-value" style={{ color: 'var(--success)' }}>{stats.presentCount ?? 0}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
            <CheckCircle2 size={22} />
          </div>
        </div>
        <div className="card kpi-card">
          <div>
            <div className="kpi-label">Absent Count</div>
            <div className="kpi-value" style={{ color: 'var(--danger)' }}>{stats.absentCount ?? 0}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            <XCircle size={22} />
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: '1.25rem' }}>
        <div className="card">
          <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Upcoming Placement Drives</h3>
          {(data?.upcomingPlacements || []).map((pl) => (
            <div
              key={pl.id}
              style={{
                padding: '0.75rem',
                borderRadius: '10px',
                background: 'var(--bg-surface-alt)',
                marginBottom: '0.65rem',
                display: 'flex',
                justifyContent: 'space-between',
                gap: '0.75rem',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>{pl.company_name} — {pl.job_role}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {String(pl.placement_date).slice(0, 10)} • {pl.venue} • Min CGPA {pl.required_cgpa}
                </div>
              </div>
              {pl.registration_status && pl.registration_status !== 'ASSIGNED' ? (
                <span className="badge badge-success">{pl.registration_status}</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!pl.is_eligible}
                  onClick={() => registerPlacement(pl.id)}
                >
                  {pl.is_eligible ? 'Register' : 'Ineligible'}
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Upcoming College Events</h3>
          {(data?.upcomingEvents || []).map((ev) => (
            <div
              key={ev.id}
              style={{
                padding: '0.75rem',
                borderRadius: '10px',
                background: 'var(--bg-surface-alt)',
                marginBottom: '0.65rem',
                display: 'flex',
                justifyContent: 'space-between',
                gap: '0.75rem',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>{ev.title}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {String(ev.event_date).slice(0, 10)} • {ev.venue}
                </div>
              </div>
              {ev.registration_status === 'REGISTERED' ? (
                <span className="badge badge-info">Registered</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!ev.is_eligible}
                  onClick={() => registerEvent(ev.id)}
                >
                  {ev.is_eligible ? 'Register' : 'Ineligible'}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Attendance History</h3>
          {(data?.attendanceHistory || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              No attendance recorded yet. Use the QR + GPS Scanner during an active session.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Session</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {data.attendanceHistory.map((a) => (
                    <tr key={a.id}>
                      <td>{a.target_type === 'event' ? a.event_title : `${a.company_name} (${a.job_role})`}</td>
                      <td>
                        <span
                          className={`badge ${
                            a.status === 'PRESENT' ? 'badge-success' : a.status === 'ABSENT' ? 'badge-danger' : 'badge-warning'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td>{new Date(a.marked_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <Bell size={18} color="var(--accent)" />
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Recent Notifications &amp; Reminders</h3>
          </div>
          {(data?.notifications || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No notifications yet.</p>
          ) : (
            data.notifications.slice(0, 6).map((n) => (
              <div
                key={n.id}
                style={{
                  padding: '0.65rem 0.75rem',
                  borderRadius: '10px',
                  background: 'var(--bg-surface-alt)',
                  marginBottom: '0.55rem',
                  fontSize: '0.84rem',
                }}
              >
                <div style={{ fontWeight: 700 }}>{n.title}</div>
                <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{n.message}</div>
              </div>
            ))
          )}
        </div>
      </div>
      <Modal
        open={faceOpen}
        title="Enroll Your Face Biometric"
        onClose={() => setFaceOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Your 128-point facial signature is verified alongside GPS &amp; QR whenever you mark attendance Present.
          </p>
          <FaceCaptureBox
            autoStart
            capturedDescriptor={faceDescriptor}
            onCapture={(desc) => setFaceDescriptor(desc)}
            buttonLabel="Capture My Face"
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!faceDescriptor || savingFace}
            onClick={handleEnrollMyFace}
          >
            {savingFace ? 'Saving Face Biometric...' : 'Save Face Biometric'}
          </button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
