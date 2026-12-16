import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BellRing,
  Briefcase,
  Calendar,
  CheckCircle2,
  Mail,
  Percent,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import Modal from '../components/Modal';
import AbsentDeliveryPanel from '../components/AbsentDeliveryPanel';
import api from '../services/api';

const PIE_COLORS = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reminderMsg, setReminderMsg] = useState('');
  const [runningCron, setRunningCron] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkTargetType, setBulkTargetType] = useState('all');
  const [includeClosedUnmarked, setIncludeClosedUnmarked] = useState(true);
  const [absentOverview, setAbsentOverview] = useState({ absentRecords: [], unmarkedClosedCount: 0 });
  const [sendingBulk, setSendingBulk] = useState(false);
  const [bulkDispatch, setBulkDispatch] = useState(null);

  const loadDashboard = async () => {
    try {
      const res = await api.get('/admin/dashboard');
      setData(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleRunAbsentReminders = async () => {
    setRunningCron(true);
    setReminderMsg('');
    try {
      const res = await api.post('/admin/send-reminders', { mode: 'auto_absent' });
      setReminderMsg(res.data.message);
      await loadDashboard();
    } catch (err) {
      setReminderMsg(err.response?.data?.message || 'Failed to trigger reminder job.');
    } finally {
      setRunningCron(false);
    }
  };

  const loadBulkAbsent = async (filterType = bulkTargetType) => {
    setBulkLoading(true);
    try {
      const res = await api.get('/admin/absent-students', { params: { targetType: filterType } });
      setAbsentOverview({
        absentRecords: res.data.absentRecords || [],
        unmarkedClosedCount: res.data.unmarkedClosedCount || 0,
      });
    } finally {
      setBulkLoading(false);
    }
  };

  const openBulkAbsentModal = () => {
    setBulkDispatch(null);
    setBulkOpen(true);
    loadBulkAbsent(bulkTargetType);
  };

  const handleBulkFilterChange = (nextType) => {
    setBulkTargetType(nextType);
    loadBulkAbsent(nextType);
  };

  const handleSendAllAbsent = async () => {
    setSendingBulk(true);
    setBulkDispatch(null);
    try {
      const res = await api.post('/admin/notify-all-absent', {
        targetType: bulkTargetType,
        includeClosedUnmarked,
      });
      setBulkDispatch(res.data);
      await Promise.all([loadBulkAbsent(bulkTargetType), loadDashboard()]);
    } catch (err) {
      setBulkDispatch({
        error: err.response?.data?.message || 'Failed to send bulk absent reminders.',
      });
    } finally {
      setSendingBulk(false);
    }
  };

  const metrics = data?.metrics || {};
  const charts = data?.charts || {};

  return (
    <DashboardLayout title="Admin & Coordinator Dashboard">
      {loading ? (
        <div className="card">Loading campus analytics...</div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Campus Operations Overview</h2>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                Real-time metrics across students, events, placement drives, and QR+GPS attendance
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={openBulkAbsentModal}>
                <Mail size={16} />
                Remind All Absent ({metrics.absentStudents ?? 0})
              </button>
              <button type="button" className="btn btn-primary" onClick={handleRunAbsentReminders} disabled={runningCron}>
                <Send size={16} />
                {runningCron ? 'Processing Reminders...' : 'Run Absent Reminder Job Now'}
              </button>
            </div>
          </div>

          {reminderMsg && <div className="alert alert-info">{reminderMsg}</div>}

          <div className="kpi-grid">
            <div className="card kpi-card">
              <div>
                <div className="kpi-label">Total Students</div>
                <div className="kpi-value">{metrics.totalStudents ?? 0}</div>
              </div>
              <div className="kpi-icon"><Users size={22} /></div>
            </div>
            <div className="card kpi-card">
              <div>
                <div className="kpi-label">Total Events</div>
                <div className="kpi-value">{metrics.totalEvents ?? 0}</div>
              </div>
              <div className="kpi-icon"><Calendar size={22} /></div>
            </div>
            <div className="card kpi-card">
              <div>
                <div className="kpi-label">Placement Drives</div>
                <div className="kpi-value">{metrics.totalPlacements ?? 0}</div>
              </div>
              <div className="kpi-icon"><Briefcase size={22} /></div>
            </div>
            <div className="card kpi-card">
              <div>
                <div className="kpi-label">Present Records</div>
                <div className="kpi-value" style={{ color: 'var(--success)' }}>{metrics.presentStudents ?? 0}</div>
              </div>
              <div className="kpi-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
                <CheckCircle2 size={22} />
              </div>
            </div>
            <div className="card kpi-card">
              <div>
                <div className="kpi-label">Absent Records</div>
                <div className="kpi-value" style={{ color: 'var(--danger)' }}>{metrics.absentStudents ?? 0}</div>
              </div>
              <div className="kpi-icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
                <XCircle size={22} />
              </div>
            </div>
            <div className="card kpi-card">
              <div>
                <div className="kpi-label">Attendance %</div>
                <div className="kpi-value">{metrics.attendancePercentage ?? 0}%</div>
              </div>
              <div className="kpi-icon"><Percent size={22} /></div>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: '1.25rem' }}>
            <div className="card">
              <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Event Attendance Breakdown</h3>
              <div style={{ width: '100%', height: 270 }}>
                <ResponsiveContainer>
                  <BarChart data={charts.eventAttendance || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="present" name="Present" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="absent" name="Absent" fill="#ef4444" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="pending" name="Pending Review" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Students by Department</h3>
              <div style={{ width: '100%', height: 270 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={charts.departmentDistribution || []}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={90}
                      label
                    >
                      {(charts.departmentDistribution || []).map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <Activity size={18} color="var(--accent)" />
                <h3 style={{ margin: 0, fontSize: '1rem' }}>Recent Activities (Audit Stream)</h3>
              </div>
              {(data?.recentActivities || []).length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No audit activity recorded yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {data.recentActivities.slice(0, 8).map((act) => (
                    <div
                      key={act.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '10px',
                        background: 'var(--bg-surface-alt)',
                        fontSize: '0.84rem',
                      }}
                    >
                      <div>
                        <strong>{act.action}</strong>{' '}
                        <span style={{ color: 'var(--text-muted)' }}>
                          by {act.actor_name || 'System'} ({act.entity_type})
                        </span>
                      </div>
                      <span className={`badge ${act.status === 'SUCCESS' ? 'badge-success' : 'badge-danger'}`}>
                        {act.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <BellRing size={18} color="var(--accent)" />
                <h3 style={{ margin: 0, fontSize: '1rem' }}>Recent Notifications</h3>
              </div>
              {(data?.notifications || []).length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No notifications dispatched yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {data.notifications.slice(0, 8).map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: '0.65rem 0.75rem',
                        borderRadius: '10px',
                        background: 'var(--bg-surface-alt)',
                        fontSize: '0.84rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <strong>{n.title}</strong>
                        <span className="badge badge-info">{n.recipient_name}</span>
                      </div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '0.2rem' }}>{n.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <Modal
        open={bulkOpen}
        title="Remind & Message All Absent Students (At Once)"
        onClose={() => setBulkOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <select
              className="select"
              style={{ width: 210 }}
              value={bulkTargetType}
              onChange={(e) => handleBulkFilterChange(e.target.value)}
            >
              <option value="all">All Sessions (Drives &amp; Events)</option>
              <option value="placement">Placement Drives Only</option>
              <option value="event">Events Only</option>
            </select>
            <span className="badge badge-danger">
              Absent Records: {absentOverview.absentRecords.length}
            </span>
          </div>

          {absentOverview.unmarkedClosedCount > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.86rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeClosedUnmarked}
                onChange={(e) => setIncludeClosedUnmarked(e.target.checked)}
              />
              Also auto-mark {absentOverview.unmarkedClosedCount} unmarked student(s) in closed sessions before sending
            </label>
          )}

          {bulkDispatch?.error && <div className="alert alert-error">{bulkDispatch.error}</div>}
          {bulkDispatch?.message && <div className="alert alert-success">{bulkDispatch.message}</div>}

          {bulkLoading ? (
            <p style={{ color: 'var(--text-muted)' }}>Loading absent students...</p>
          ) : (
            <div className="table-wrap" style={{ maxHeight: 240, overflowY: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Session</th>
                    <th>Email / Phone</th>
                  </tr>
                </thead>
                <tbody>
                  {absentOverview.absentRecords.length === 0 ? (
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No absent records found for this filter.
                      </td>
                    </tr>
                  ) : (
                    absentOverview.absentRecords.map((r) => (
                      <tr key={r.attendance_id}>
                        <td>
                          <strong>{r.name}</strong> ({r.roll_number})
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>
                          {r.session_title}
                        </td>
                        <td style={{ fontSize: '0.8rem' }}>
                          <div>{r.email}</div>
                          <div style={{ color: 'var(--text-muted)' }}>{r.phone || 'No phone'}</div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSendAllAbsent}
            disabled={
              sendingBulk ||
              (absentOverview.absentRecords.length === 0 &&
                (!includeClosedUnmarked || absentOverview.unmarkedClosedCount === 0))
            }
          >
            <Send size={16} />
            {sendingBulk ? 'Sending to All Absent...' : 'Send Reminders & Messages to All Absent'}
          </button>

          <AbsentDeliveryPanel dispatch={bulkDispatch} />
        </div>
      </Modal>
    </DashboardLayout>
  );
}
