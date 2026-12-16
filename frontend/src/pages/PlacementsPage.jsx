import { useEffect, useState } from 'react';
import { Briefcase, Calendar, CheckCircle, Mail, MapPin, Plus, QrCode, Search, Send, Trash2, Users } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import Modal from '../components/Modal';
import QrGeneratorModal from '../components/QrGeneratorModal';
import AbsentDeliveryPanel from '../components/AbsentDeliveryPanel';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const EMPTY_PLACEMENT = {
  company_name: '',
  job_role: '',
  package_lpa: '12 LPA',
  description: '',
  eligibility_criteria: 'No active backlogs. Strong problem solving.',
  required_cgpa: 7.0,
  required_skills: 'JavaScript, React, SQL',
  eligible_departments: 'CSE,IT,ECE',
  placement_date: new Date().toISOString().slice(0, 10),
  start_time: '09:30',
  end_time: '17:30',
  venue: 'Placement Cell Auditorium',
  latitude: 12.9716,
  longitude: 77.5946,
  radius_meters: 200,
  absent_rule: 'ABSENT',
  status: 'ACTIVE',
};

export default function PlacementsPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'admin' || user?.role === 'coordinator';

  const [placements, setPlacements] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [alert, setAlert] = useState({ type: '', text: '' });

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_PLACEMENT);
  const [gpsStatus, setGpsStatus] = useState('');

  const [qrTarget, setQrTarget] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [details, setDetails] = useState(null);

  const [absentModalOpen, setAbsentModalOpen] = useState(false);
  const [absentData, setAbsentData] = useState(null);
  const [absentLoading, setAbsentLoading] = useState(false);
  const [includeUnmarked, setIncludeUnmarked] = useState(false);
  const [sendingAlerts, setSendingAlerts] = useState(false);
  const [alertDispatch, setAlertDispatch] = useState(null);

  const loadPlacements = async () => {
    const res = await api.get('/placements', { params: { search, status: statusFilter } });
    setPlacements(res.data.placements || []);
  };

  useEffect(() => {
    loadPlacements();
  }, [statusFilter]);

  const useCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported by this browser.');
      return;
    }
    setGpsStatus('Accessing your present GPS location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setForm((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
        }));
        setGpsStatus(`Present location captured (${lat}, ${lng})`);
      },
      (err) => {
        setGpsStatus(`Could not access present location: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setAlert({ type: '', text: '' });
    try {
      if (editingId) {
        await api.put(`/placements/${editingId}`, form);
        setAlert({ type: 'success', text: 'Placement drive updated.' });
      } else {
        await api.post('/placements', form);
        setAlert({ type: 'success', text: 'Placement drive created.' });
      }
      setFormOpen(false);
      loadPlacements();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Failed to save placement drive.' });
    }
  };

  const handleAssignEligible = async (id) => {
    try {
      const res = await api.post(`/placements/${id}/assign-eligible`, { autoByCriteria: true });
      setAlert({ type: 'success', text: res.data.message });
      loadPlacements();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Assignment failed.' });
    }
  };

  const handleRegister = async (id) => {
    try {
      const res = await api.post(`/placements/${id}/register`);
      setAlert({ type: 'success', text: res.data.message });
      loadPlacements();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Registration failed.' });
    }
  };

  const openDetails = async (id) => {
    const res = await api.get(`/placements/${id}`);
    setDetails(res.data);
    setDetailsOpen(true);
  };

  const openAbsentModal = async (id) => {
    setAbsentLoading(true);
    setAbsentModalOpen(true);
    setAlertDispatch(null);
    try {
      const res = await api.get(`/placements/${id}/absent-students`);
      setAbsentData(res.data);
      const shouldIncludeUnmarked =
        res.data.placement?.status === 'CLOSED' ||
        (res.data.absentStudents?.length === 0 && res.data.unmarkedStudents?.length > 0);
      setIncludeUnmarked(Boolean(shouldIncludeUnmarked));
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Failed to load absent students.' });
      setAbsentModalOpen(false);
    } finally {
      setAbsentLoading(false);
    }
  };

  const handleSendAbsentAlerts = async () => {
    if (!absentData?.placement?.id) return;
    setSendingAlerts(true);
    setAlertDispatch(null);
    try {
      const res = await api.post(`/placements/${absentData.placement.id}/notify-absent`, {
        includeUnmarked,
      });
      setAlertDispatch(res.data);
      const refreshed = await api.get(`/placements/${absentData.placement.id}/absent-students`);
      setAbsentData(refreshed.data);
      loadPlacements();
    } catch (err) {
      setAlertDispatch({
        error: err.response?.data?.message || 'Failed to dispatch absent alerts.',
      });
    } finally {
      setSendingAlerts(false);
    }
  };

  const updateStudentStage = async (placementId, studentId, registration_status) => {
    await api.patch(`/placements/${placementId}/registrations/${studentId}`, { registration_status });
    openDetails(placementId);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this placement drive?')) return;
    await api.delete(`/placements/${id}`);
    loadPlacements();
  };

  return (
    <DashboardLayout title="Placement Drives & Eligibility">
      {alert.text && (
        <div className={`alert ${alert.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {alert.text}
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.6rem', flex: 1, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Search company, role, or skill..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select className="select" style={{ width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Status</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="UPCOMING">UPCOMING</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <button type="button" className="btn btn-secondary" onClick={loadPlacements}>
              <Search size={16} /> Filter
            </button>
          </div>
          {isStaff && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY_PLACEMENT);
                setGpsStatus('');
                setFormOpen(true);
                useCurrentGps();
              }}
            >
              <Plus size={16} /> New Placement Drive
            </button>
          )}
        </div>
      </div>

      <div className="grid-3">
        {placements.map((pl) => (
          <div key={pl.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.85rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                <span className="badge badge-info">
                  <Briefcase size={12} /> {pl.package_lpa || 'CTC TBD'}
                </span>
                <span
                  className={`badge ${
                    pl.status === 'ACTIVE' ? 'badge-success' : pl.status === 'CLOSED' ? 'badge-danger' : 'badge-warning'
                  }`}
                >
                  {pl.status}
                </span>
              </div>

              <h3 style={{ margin: '0 0 0.2rem', fontSize: '1.1rem' }}>{pl.company_name}</h3>
              <div style={{ fontWeight: 600, color: 'var(--accent)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>
                {pl.job_role}
              </div>

              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <div><strong>Min CGPA:</strong> {pl.required_cgpa} • <strong>Depts:</strong> {pl.eligible_departments}</div>
                <div><strong>Skills:</strong> {pl.required_skills || 'Any'}</div>
                <div><strong>Criteria:</strong> {pl.eligibility_criteria || 'Standard campus eligibility'}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Calendar size={14} /> {String(pl.placement_date).slice(0, 10)} • {pl.start_time} - {pl.end_time}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <MapPin size={14} /> {pl.venue} (Radius: {pl.radius_meters}m)
                </div>
                {isStaff && (
                  <div>
                    Eligible: <strong>{pl.eligible_count}</strong> • Registered: <strong>{pl.registered_count}</strong> • Present: <strong>{pl.present_count}</strong>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', paddingTop: '0.5rem', borderTop: '1px solid var(--border-color)' }}>
              {isStaff ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setQrTarget({ type: 'placement', id: pl.id, title: `${pl.company_name} - ${pl.job_role}` })}
                  >
                    <QrCode size={14} /> QR Code
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAssignEligible(pl.id)}>
                    <Users size={14} /> Auto-Assign
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openDetails(pl.id)}>
                    Students
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAbsentModal(pl.id)}>
                    <Mail size={14} /> Notify Absent
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setEditingId(pl.id);
                      setForm({ ...pl, placement_date: String(pl.placement_date).slice(0, 10) });
                      setFormOpen(true);
                    }}
                  >
                    Edit
                  </button>
                  {user?.role === 'admin' && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(pl.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </>
              ) : (
                <>
                  {pl.my_attendance_status ? (
                    <span className="badge badge-success">Attendance: {pl.my_attendance_status}</span>
                  ) : pl.my_registration_status && pl.my_registration_status !== 'ASSIGNED' ? (
                    <span className="badge badge-info">
                      <CheckCircle size={13} /> {pl.my_registration_status}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!pl.is_eligible || ['CLOSED', 'CANCELLED'].includes(pl.status)}
                      onClick={() => handleRegister(pl.id)}
                    >
                      {pl.is_eligible ? 'Apply / Register' : 'CGPA / Dept Ineligible'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={formOpen} title={editingId ? 'Edit Placement Drive' : 'Create Placement Drive'} onClose={() => setFormOpen(false)}>
        <form onSubmit={handleSave}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Company Name</label>
              <input className="input" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Job Role</label>
              <input className="input" value={form.job_role} onChange={(e) => setForm({ ...form, job_role: e.target.value })} required />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Package / CTC</label>
              <input className="input" value={form.package_lpa} onChange={(e) => setForm({ ...form, package_lpa: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Required CGPA</label>
              <input type="number" step="0.1" className="input" value={form.required_cgpa} onChange={(e) => setForm({ ...form, required_cgpa: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Eligible Depts</label>
              <input className="input" value={form.eligible_departments} onChange={(e) => setForm({ ...form, eligible_departments: e.target.value })} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Required Skills</label>
            <input className="input" value={form.required_skills} onChange={(e) => setForm({ ...form, required_skills: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Eligibility Criteria</label>
            <textarea className="textarea" rows="2" value={form.eligibility_criteria} onChange={(e) => setForm({ ...form, eligibility_criteria: e.target.value })} />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Date</label>
              <input type="date" className="input" value={form.placement_date} onChange={(e) => setForm({ ...form, placement_date: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Start Time</label>
              <input type="time" className="input" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">End Time</label>
              <input type="time" className="input" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} required />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Venue</label>
            <input className="input" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} required />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Latitude</label>
              <input type="number" step="0.000001" className="input" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Longitude</label>
              <input type="number" step="0.000001" className="input" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">GPS Radius (m)</label>
              <input type="number" className="input" value={form.radius_meters} onChange={(e) => setForm({ ...form, radius_meters: e.target.value })} required />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={useCurrentGps}>
              <MapPin size={14} /> Use My Current GPS Location
            </button>
            {gpsStatus && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{gpsStatus}</span>}
          </div>

          <div className="form-group">
            <label className="form-label">Status</label>
            <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="UPCOMING">UPCOMING</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="CLOSED">CLOSED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            {editingId ? 'Save Changes' : 'Create Placement Drive'}
          </button>
        </form>
      </Modal>

      <Modal
        open={detailsOpen}
        title={details ? `${details.placement.company_name} — Student Lists` : 'Students'}
        onClose={() => setDetailsOpen(false)}
      >
        {details && (
          <div>
            <h4 style={{ marginTop: 0 }}>Registered Students ({details.registeredStudents.length})</h4>
            <div className="table-wrap" style={{ marginBottom: '1.25rem' }}>
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>CGPA</th>
                    <th>Attendance</th>
                    <th>Stage</th>
                  </tr>
                </thead>
                <tbody>
                  {details.registeredStudents.map((s) => (
                    <tr key={s.id}>
                      <td>{s.name} ({s.roll_number})</td>
                      <td>{s.cgpa}</td>
                      <td>{s.attendance_status || 'Pending'}</td>
                      <td>
                        <select
                          className="select"
                          value={s.registration_status}
                          onChange={(e) => updateStudentStage(details.placement.id, s.student_id, e.target.value)}
                        >
                          <option value="REGISTERED">REGISTERED</option>
                          <option value="SHORTLISTED">SHORTLISTED</option>
                          <option value="SELECTED">SELECTED</option>
                          <option value="REJECTED">REJECTED</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h4>All Eligible / Assigned ({details.eligibleStudents.length})</h4>
            <ul>
              {details.eligibleStudents.map((s) => (
                <li key={s.id}>
                  {s.name} ({s.roll_number}, {s.department}, CGPA {s.cgpa}) — {s.registration_status}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>

      <Modal
        open={absentModalOpen}
        title={absentData ? `Notify Absent — ${absentData.placement.company_name} (${absentData.placement.job_role})` : 'Notify Absent Students'}
        onClose={() => setAbsentModalOpen(false)}
      >
        {absentLoading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading absent students...</p>
        ) : absentData && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Send Email &amp; WhatsApp alerts telling students they are absent for{' '}
              <strong>{absentData.placement.company_name} ({absentData.placement.job_role})</strong>.
            </div>

            {alertDispatch?.error && <div className="alert alert-error">{alertDispatch.error}</div>}
            {alertDispatch?.message && <div className="alert alert-success">{alertDispatch.message}</div>}

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
              <span className="badge badge-danger">Marked Absent: {absentData.absentStudents.length}</span>
              <span className="badge badge-warning">Unmarked Registered: {absentData.unmarkedStudents.length}</span>
            </div>

            {absentData.unmarkedStudents.length > 0 && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeUnmarked}
                  onChange={(e) => setIncludeUnmarked(e.target.checked)}
                />
                Also mark &amp; notify {absentData.unmarkedStudents.length} unmarked registered student(s) as ABSENT
              </label>
            )}

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Email / Phone</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...absentData.absentStudents.map((s) => ({ ...s, currentStatus: 'ABSENT' })),
                    ...(includeUnmarked
                      ? absentData.unmarkedStudents.map((s) => ({ ...s, currentStatus: 'UNMARKED → ABSENT' }))
                      : []),
                  ].length === 0 ? (
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No absent students selected for this drive.
                      </td>
                    </tr>
                  ) : (
                    [
                      ...absentData.absentStudents.map((s) => ({ ...s, currentStatus: 'ABSENT' })),
                      ...(includeUnmarked
                        ? absentData.unmarkedStudents.map((s) => ({ ...s, currentStatus: 'UNMARKED → ABSENT' }))
                        : []),
                    ].map((s) => (
                      <tr key={s.student_id}>
                        <td>
                          <strong>{s.name}</strong> ({s.roll_number})
                        </td>
                        <td style={{ fontSize: '0.8rem' }}>
                          <div>{s.email}</div>
                          <div style={{ color: 'var(--text-muted)' }}>{s.phone || 'No phone'}</div>
                        </td>
                        <td>
                          <span className={`badge ${s.currentStatus === 'ABSENT' ? 'badge-danger' : 'badge-warning'}`}>
                            {s.currentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSendAbsentAlerts}
              disabled={sendingAlerts || (absentData.absentStudents.length === 0 && (!includeUnmarked || absentData.unmarkedStudents.length === 0))}
            >
              <Send size={16} />
              {sendingAlerts ? 'Sending Email & WhatsApp...' : 'Send Email & WhatsApp Alerts'}
            </button>

            <AbsentDeliveryPanel dispatch={alertDispatch} />
          </div>
        )}
      </Modal>

      <QrGeneratorModal open={Boolean(qrTarget)} target={qrTarget} onClose={() => setQrTarget(null)} onGenerated={loadPlacements} />
    </DashboardLayout>
  );
}
