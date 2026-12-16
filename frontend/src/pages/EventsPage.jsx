import { useEffect, useState } from 'react';
import { Calendar, CheckCircle, MapPin, Plus, QrCode, Search, Trash2, Users } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import Modal from '../components/Modal';
import QrGeneratorModal from '../components/QrGeneratorModal';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const EMPTY_EVENT = {
  title: '',
  description: '',
  category: 'Technical Workshop',
  event_date: new Date().toISOString().slice(0, 10),
  start_time: '10:00',
  end_time: '16:00',
  venue: 'Main Campus Auditorium',
  latitude: 12.9716,
  longitude: 77.5946,
  radius_meters: 200,
  eligible_departments: 'ALL',
  min_cgpa: 0,
  absent_rule: 'ABSENT',
  status: 'ACTIVE',
};

export default function EventsPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'admin' || user?.role === 'coordinator';

  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [alert, setAlert] = useState({ type: '', text: '' });

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [gpsStatus, setGpsStatus] = useState('');

  const [qrTarget, setQrTarget] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedDetails, setSelectedDetails] = useState(null);

  const loadEvents = async () => {
    const res = await api.get('/events', { params: { search, status: statusFilter } });
    setEvents(res.data.events || []);
  };

  useEffect(() => {
    loadEvents();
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
        await api.put(`/events/${editingId}`, form);
        setAlert({ type: 'success', text: 'Event updated successfully.' });
      } else {
        await api.post('/events', form);
        setAlert({ type: 'success', text: 'Event created successfully.' });
      }
      setFormOpen(false);
      loadEvents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Failed to save event.' });
    }
  };

  const handleAssignEligible = async (eventId) => {
    try {
      const res = await api.post(`/events/${eventId}/assign-eligible`, { autoByCriteria: true });
      setAlert({ type: 'success', text: res.data.message });
      loadEvents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Failed to assign eligible students.' });
    }
  };

  const handleRegister = async (eventId) => {
    try {
      const res = await api.post(`/events/${eventId}/register`);
      setAlert({ type: 'success', text: res.data.message });
      loadEvents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Registration failed.' });
    }
  };

  const openDetails = async (eventId) => {
    const res = await api.get(`/events/${eventId}`);
    setSelectedDetails(res.data);
    setDetailsOpen(true);
  };

  const handleDelete = async (eventId) => {
    if (!window.confirm('Delete this event?')) return;
    await api.delete(`/events/${eventId}`);
    loadEvents();
  };

  return (
    <DashboardLayout title="College Events & GPS Configuration">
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
              placeholder="Search event title or venue..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select className="select" style={{ width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Status</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="UPCOMING">UPCOMING</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <button type="button" className="btn btn-secondary" onClick={loadEvents}>
              <Search size={16} /> Filter
            </button>
          </div>
          {isStaff && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY_EVENT);
                setGpsStatus('');
                setFormOpen(true);
                useCurrentGps();
              }}
            >
              <Plus size={16} /> Create Event
            </button>
          )}
        </div>
      </div>

      <div className="grid-3">
        {events.map((ev) => (
          <div key={ev.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.85rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span className="badge badge-info">{ev.category}</span>
                <span
                  className={`badge ${
                    ev.status === 'ACTIVE' ? 'badge-success' : ev.status === 'CLOSED' ? 'badge-danger' : 'badge-warning'
                  }`}
                >
                  {ev.status}
                </span>
              </div>
              <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>{ev.title}</h3>
              <p style={{ margin: '0 0 0.65rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {ev.description}
              </p>

              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Calendar size={14} /> {String(ev.event_date).slice(0, 10)} • {ev.start_time} - {ev.end_time}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <MapPin size={14} /> {ev.venue} (Radius: {ev.radius_meters}m)
                </div>
                <div>
                  Eligibility: <strong>{ev.eligible_departments}</strong> (Min CGPA {ev.min_cgpa})
                </div>
                {isStaff && (
                  <div>
                    Registered: <strong>{ev.registered_count}</strong> • Present: <strong>{ev.present_count}</strong>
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
                    onClick={() => setQrTarget({ type: 'event', id: ev.id, title: ev.title })}
                  >
                    <QrCode size={14} /> QR Code
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAssignEligible(ev.id)}>
                    <Users size={14} /> Auto-Assign
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openDetails(ev.id)}>
                    Lists
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setEditingId(ev.id);
                      setForm({ ...ev, event_date: String(ev.event_date).slice(0, 10) });
                      setFormOpen(true);
                    }}
                  >
                    Edit
                  </button>
                  {user?.role === 'admin' && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(ev.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </>
              ) : (
                <>
                  {ev.my_attendance_status ? (
                    <span className="badge badge-success">Attendance: {ev.my_attendance_status}</span>
                  ) : ev.my_registration_status === 'REGISTERED' ? (
                    <span className="badge badge-info">
                      <CheckCircle size={13} /> Registered
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!ev.is_eligible || ['CLOSED', 'CANCELLED'].includes(ev.status)}
                      onClick={() => handleRegister(ev.id)}
                    >
                      {ev.is_eligible ? 'Register Now' : 'Not Eligible'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={formOpen} title={editingId ? 'Edit Event' : 'Create College Event'} onClose={() => setFormOpen(false)}>
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label className="form-label">Event Title</label>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea className="textarea" rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Category</label>
              <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Venue</label>
              <input className="input" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Date</label>
              <input type="date" className="input" value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} required />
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

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Eligible Departments</label>
              <input className="input" placeholder="ALL or CSE,IT" value={form.eligible_departments} onChange={(e) => setForm({ ...form, eligible_departments: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Min CGPA</label>
              <input type="number" step="0.1" className="input" value={form.min_cgpa} onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })} />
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
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            {editingId ? 'Save Event' : 'Create Event'}
          </button>
        </form>
      </Modal>

      <Modal open={detailsOpen} title={selectedDetails?.event?.title || 'Event Participants'} onClose={() => setDetailsOpen(false)}>
        {selectedDetails && (
          <div>
            <h4>Registered Students ({selectedDetails.registeredStudents.length})</h4>
            <ul>
              {selectedDetails.registeredStudents.map((s) => (
                <li key={s.id}>
                  {s.name} ({s.roll_number} • {s.department}) — Attendance: <strong>{s.attendance_status || 'Pending'}</strong>
                </li>
              ))}
            </ul>
            <h4>All Eligible / Assigned ({selectedDetails.eligibleStudents.length})</h4>
            <ul>
              {selectedDetails.eligibleStudents.map((s) => (
                <li key={s.id}>
                  {s.name} ({s.roll_number}) — {s.registration_status}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>

      <QrGeneratorModal open={Boolean(qrTarget)} target={qrTarget} onClose={() => setQrTarget(null)} onGenerated={loadEvents} />
    </DashboardLayout>
  );
}
