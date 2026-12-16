import { useEffect, useState } from 'react';
import { Edit3, ShieldAlert } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import Modal from '../components/Modal';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function AttendancePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('report');
  const [records, setRecords] = useState([]);
  const [logs, setLogs] = useState([]);
  const [students, setStudents] = useState([]);
  const [events, setEvents] = useState([]);
  const [placements, setPlacements] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    studentId: '',
    targetType: 'event',
    targetId: '',
    status: 'PRESENT',
    remarks: '',
  });
  const [alert, setAlert] = useState({ type: '', text: '', whatsappUrl: null, gmailUrl: null, mailtoUrl: null });

  const loadData = async () => {
    const [repRes, logRes] = await Promise.all([
      api.get('/attendance/report', { params: { search, status } }),
      api.get('/attendance/audit-logs'),
    ]);
    setRecords(repRes.data.records || []);
    setLogs(logRes.data.logs || []);
  };

  useEffect(() => {
    loadData();
    if (user?.role === 'admin') {
      Promise.all([api.get('/students'), api.get('/events'), api.get('/placements')]).then(([s, e, p]) => {
        setStudents(s.data.students || []);
        setEvents(e.data.events || []);
        setPlacements(p.data.placements || []);
      });
    }
  }, [status]);

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    setAlert({ type: '', text: '', whatsappUrl: null, gmailUrl: null, mailtoUrl: null });
    try {
      const res = await api.post('/attendance/manual', manualForm);
      const wa = res.data.notificationResult?.whatsappResult;
      const em = res.data.notificationResult?.emailResult;
      setAlert({
        type: 'success',
        text: res.data.message,
        whatsappUrl: wa && !wa.sent ? wa.whatsappUrl : null,
        gmailUrl: em && !em.sent ? em.gmailUrl : null,
        mailtoUrl: em && !em.sent ? em.mailtoUrl : null,
      });
      setManualOpen(false);
      loadData();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Manual update failed.', whatsappUrl: null, gmailUrl: null, mailtoUrl: null });
    }
  };

  const targetList = manualForm.targetType === 'event' ? events : placements;

  return (
    <DashboardLayout title="Attendance Reports & Audit Logs">
      {alert.text && (
        <div className={`alert ${alert.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span>{alert.text}</span>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {alert.gmailUrl && (
              <a href={alert.gmailUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                Open Mail
              </a>
            )}
            {alert.mailtoUrl && (
              <a href={alert.mailtoUrl} className="btn btn-secondary btn-sm">
                Mail App
              </a>
            )}
            {alert.whatsappUrl && (
              <a href={alert.whatsappUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                Open WhatsApp Message
              </a>
            )}
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className={`btn ${tab === 'report' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('report')}
          >
            Attendance Report ({records.length})
          </button>
          <button
            type="button"
            className={`btn ${tab === 'audit' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('audit')}
          >
            <ShieldAlert size={16} /> Audit Logs ({logs.length})
          </button>
        </div>

        {user?.role === 'admin' && (
          <button type="button" className="btn btn-primary" onClick={() => setManualOpen(true)}>
            <Edit3 size={16} /> Manual Attendance Correction
          </button>
        )}
      </div>

      {tab === 'report' ? (
        <div className="card">
          <div style={{ display: 'flex', gap: '0.6rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Search student, roll no, event, or company..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select className="select" style={{ width: 170 }} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="PRESENT">PRESENT</option>
              <option value="ABSENT">ABSENT</option>
              <option value="PENDING_REVIEW">PENDING_REVIEW</option>
            </select>
            <button type="button" className="btn btn-secondary" onClick={loadData}>Apply Filter</button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Session</th>
                  <th>Status</th>
                  <th>Method</th>
                  <th>Face Biometric</th>
                  <th>Distance</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {records.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      No attendance records found yet.
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.student_name}</strong> ({r.roll_number})
                      </td>
                      <td>
                        {r.target_type === 'event' ? r.event_title : `${r.company_name} — ${r.job_role}`}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.status === 'PRESENT' ? 'badge-success' : r.status === 'ABSENT' ? 'badge-danger' : 'badge-warning'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td>{r.marked_by}</td>
                      <td>
                        {r.face_verified ? (
                          <span className="badge badge-success">
                            Verified ({Math.max(0, Math.min(100, Math.round((1 - Number(r.face_distance || 0) / 1.1) * 100)))}%)
                          </span>
                        ) : r.marked_by === 'QR_GPS' && r.status === 'PRESENT' ? (
                          <span className="badge badge-info">Live Face Scan</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{r.distance_meters !== null ? `${r.distance_meters}m` : '—'}</td>
                      <td>{new Date(r.marked_at).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Result</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td>{new Date(l.created_at).toLocaleString()}</td>
                  <td>{l.actor_name || 'System'}</td>
                  <td><strong>{l.action}</strong></td>
                  <td>{l.entity_type} #{l.entity_id || '—'}</td>
                  <td>
                    <span className={`badge ${l.status === 'SUCCESS' ? 'badge-success' : 'badge-danger'}`}>
                      {l.status}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.78rem', maxWidth: 260, wordBreak: 'break-word' }}>
                    {l.details ? JSON.stringify(l.details) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={manualOpen} title="Admin Manual Attendance Correction" onClose={() => setManualOpen(false)}>
        <form onSubmit={handleManualSubmit}>
          <div className="form-group">
            <label className="form-label">Student</label>
            <select
              className="select"
              value={manualForm.studentId}
              onChange={(e) => setManualForm({ ...manualForm, studentId: e.target.value })}
              required
            >
              <option value="">Select Student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.roll_number} • {s.department})
                </option>
              ))}
            </select>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Session Type</label>
              <select
                className="select"
                value={manualForm.targetType}
                onChange={(e) => setManualForm({ ...manualForm, targetType: e.target.value, targetId: '' })}
              >
                <option value="event">College Event</option>
                <option value="placement">Placement Drive</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Target Session</label>
              <select
                className="select"
                value={manualForm.targetId}
                onChange={(e) => setManualForm({ ...manualForm, targetId: e.target.value })}
                required
              >
                <option value="">Select...</option>
                {targetList.map((item) => (
                  <option key={item.id} value={item.id}>
                    {manualForm.targetType === 'event' ? item.title : `${item.company_name} (${item.job_role})`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Corrected Status</label>
            <select
              className="select"
              value={manualForm.status}
              onChange={(e) => setManualForm({ ...manualForm, status: e.target.value })}
            >
              <option value="PRESENT">PRESENT</option>
              <option value="ABSENT">ABSENT</option>
              <option value="PENDING_REVIEW">PENDING_REVIEW</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Admin Remarks</label>
            <input
              className="input"
              placeholder="Reason for manual adjustment"
              value={manualForm.remarks}
              onChange={(e) => setManualForm({ ...manualForm, remarks: e.target.value })}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            Save Manual Correction
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
