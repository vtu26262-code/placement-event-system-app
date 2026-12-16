import { useEffect, useState } from 'react';
import { Download, Edit2, Plus, ScanFace, Search, Trash2, Upload } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import Modal from '../components/Modal';
import FaceCaptureBox from '../components/FaceCaptureBox';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const EMPTY_FORM = {
  name: '',
  email: '',
  roll_number: '',
  department: 'CSE',
  year_of_study: 4,
  cgpa: 8.0,
  skills: '',
  phone: '',
  graduation_year: 2027,
  password: 'Password@123',
};

export default function StudentsPage() {
  const { user } = useAuth();
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState({ type: '', text: '' });

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvFile, setCsvFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const [faceTarget, setFaceTarget] = useState(null);
  const [faceDescriptor, setFaceDescriptor] = useState(null);
  const [savingFace, setSavingFace] = useState(false);

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const res = await api.get('/students', { params: { search, department } });
      setStudents(res.data.students || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [department]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchStudents();
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (st) => {
    setEditingId(st.id);
    setForm({
      name: st.name,
      email: st.email,
      roll_number: st.roll_number,
      department: st.department,
      year_of_study: st.year_of_study,
      cgpa: st.cgpa,
      skills: st.skills || '',
      phone: st.phone || '',
      graduation_year: st.graduation_year || 2027,
      password: '',
    });
    setFormOpen(true);
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    setAlert({ type: '', text: '' });
    try {
      if (editingId) {
        await api.put(`/students/${editingId}`, form);
        setAlert({ type: 'success', text: 'Student updated successfully.' });
      } else {
        await api.post('/students', form);
        setAlert({ type: 'success', text: 'Student added successfully.' });
      }
      setFormOpen(false);
      fetchStudents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Operation failed.' });
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete student ${name}? This removes their user account and records.`)) return;
    try {
      await api.delete(`/students/${id}`);
      setAlert({ type: 'success', text: 'Student deleted.' });
      fetchStudents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Delete failed.' });
    }
  };

  const handleCsvUpload = async (e) => {
    e.preventDefault();
    if (!csvFile) return;
    setUploading(true);
    setAlert({ type: '', text: '' });
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const res = await api.post('/students/upload-csv', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setAlert({ type: 'success', text: res.data.message });
      setCsvOpen(false);
      setCsvFile(null);
      fetchStudents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'CSV upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleEnrollFaceSave = async () => {
    if (!faceTarget || !faceDescriptor) return;
    setSavingFace(true);
    setAlert({ type: '', text: '' });
    try {
      const res = await api.post(`/students/${faceTarget.id}/face-enroll`, { descriptor: faceDescriptor });
      setAlert({ type: 'success', text: res.data.message });
      setFaceTarget(null);
      setFaceDescriptor(null);
      fetchStudents();
    } catch (err) {
      setAlert({ type: 'error', text: err.response?.data?.message || 'Face enrollment failed.' });
    } finally {
      setSavingFace(false);
    }
  };

  const downloadSampleCsv = () => {
    const sample = [
      'name,email,roll_number,department,year_of_study,cgpa,skills,phone,graduation_year',
      'Kiran Kumar,kiran.kumar@smartcampus.edu,CSE2026101,CSE,4,8.75,"React, Node.js, SQL",+91-9876543210,2027',
      'Divya Menon,divya.menon@smartcampus.edu,IT2026102,IT,4,9.10,"Python, ML, Cloud",+91-9876543211,2027',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'students_sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout title="Student Directory & CSV Import">
      {alert.text && (
        <div className={`alert ${alert.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {alert.text}
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
          <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', flex: 1 }}>
            <div style={{ position: 'relative', minWidth: 220, flex: 1 }}>
              <input
                className="input"
                placeholder="Search name, roll number, email, or skills..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select"
              style={{ width: 140 }}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="ALL">All Depts</option>
              <option value="CSE">CSE</option>
              <option value="IT">IT</option>
              <option value="ECE">ECE</option>
              <option value="MECH">MECH</option>
              <option value="EEE">EEE</option>
            </select>
            <button type="submit" className="btn btn-secondary">
              <Search size={16} /> Search
            </button>
          </form>

          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setCsvOpen(true)}>
              <Upload size={16} /> Upload CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} /> Add Student
            </button>
          </div>
        </div>
      </div>

      <div className="card table-wrap">
        {loading ? (
          <p>Loading students...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Roll No</th>
                <th>Name</th>
                <th>Email</th>
                <th>Phone / WhatsApp</th>
                <th>Dept</th>
                <th>Year</th>
                <th>CGPA</th>
                <th>Face Biometric</th>
                <th>Skills</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {students.length === 0 ? (
                <tr>
                  <td colSpan="10" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No matching students found.
                  </td>
                </tr>
              ) : (
                students.map((st) => (
                  <tr key={st.id}>
                    <td><strong>{st.roll_number}</strong></td>
                    <td>{st.name}</td>
                    <td>{st.email}</td>
                    <td>{st.phone || '—'}</td>
                    <td><span className="badge badge-info">{st.department}</span></td>
                    <td>Year {st.year_of_study}</td>
                    <td><strong>{Number(st.cgpa).toFixed(2)}</strong></td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-sm ${st.face_enrolled ? 'btn-secondary' : 'btn-primary'}`}
                        onClick={() => {
                          setFaceDescriptor(null);
                          setFaceTarget(st);
                        }}
                      >
                        <ScanFace size={13} />
                        {st.face_enrolled ? 'Enrolled (Update)' : 'Enroll Face'}
                      </button>
                    </td>
                    <td style={{ maxWidth: 220 }}>{st.skills || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(st)}>
                          <Edit2 size={14} />
                        </button>
                        {user?.role === 'admin' && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDelete(st.id, st.name)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={formOpen} title={editingId ? 'Edit Student' : 'Add Student'} onClose={() => setFormOpen(false)}>
        <form onSubmit={handleSaveStudent}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Roll Number</label>
              <input className="input" value={form.roll_number} onChange={(e) => setForm({ ...form, roll_number: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Department</label>
              <select className="select" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                <option value="CSE">CSE</option>
                <option value="IT">IT</option>
                <option value="ECE">ECE</option>
                <option value="EEE">EEE</option>
                <option value="MECH">MECH</option>
                <option value="CIVIL">CIVIL</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">CGPA</label>
              <input type="number" step="0.01" min="0" max="10" className="input" value={form.cgpa} onChange={(e) => setForm({ ...form, cgpa: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Year of Study</label>
              <input type="number" min="1" max="4" className="input" value={form.year_of_study} onChange={(e) => setForm({ ...form, year_of_study: e.target.value })} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Phone / WhatsApp Number</label>
              <input
                className="input"
                placeholder="e.g. +91-9876543210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Skills</label>
              <input className="input" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
            </div>
          </div>

          {!editingId && (
            <div className="form-group">
              <label className="form-label">Initial Password</label>
              <input className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            {editingId ? 'Save Changes' : 'Create Student'}
          </button>
        </form>
      </Modal>

      <Modal open={csvOpen} title="Bulk Import Students via CSV" onClose={() => setCsvOpen(false)}>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: 0 }}>
          Upload a CSV file with columns: <code>name, email, roll_number, department, year_of_study, cgpa, skills, phone</code>.
          New student accounts default to password <code>Password@123</code>.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={downloadSampleCsv} style={{ marginBottom: '1rem' }}>
          <Download size={14} /> Download Sample CSV
        </button>
        <form onSubmit={handleCsvUpload}>
          <div className="form-group">
            <input
              type="file"
              accept=".csv"
              className="input"
              onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={uploading || !csvFile}>
            {uploading ? 'Importing...' : 'Import Students'}
          </button>
        </form>
      </Modal>
      <Modal
        open={Boolean(faceTarget)}
        title={faceTarget ? `Enroll Face Biometric — ${faceTarget.name} (${faceTarget.roll_number})` : 'Enroll Face'}
        onClose={() => setFaceTarget(null)}
      >
        {faceTarget && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <FaceCaptureBox
              autoStart
              capturedDescriptor={faceDescriptor}
              onCapture={(desc) => setFaceDescriptor(desc)}
              buttonLabel="Capture Student Face"
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!faceDescriptor || savingFace}
              onClick={handleEnrollFaceSave}
            >
              {savingFace ? 'Saving Biometric...' : 'Save Face Biometric Profile'}
            </button>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
