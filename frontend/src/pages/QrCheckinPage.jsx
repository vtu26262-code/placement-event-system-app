import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  QrCode,
  Search,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import FaceCaptureBox from '../components/FaceCaptureBox';

export default function QrCheckinPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [session, setSession] = useState(null);
  const [sessionError, setSessionError] = useState('');
  const [verifying, setVerifying] = useState(Boolean(initialToken));

  const [studentInput, setStudentInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [student, setStudent] = useState(null);

  const [phone, setPhone] = useState('');
  const [remarks, setRemarks] = useState('');
  const [faceDescriptor, setFaceDescriptor] = useState(null);

  const [submittingAction, setSubmittingAction] = useState('');
  const [gpsStatus, setGpsStatus] = useState('');
  const [submitResult, setSubmitResult] = useState(null);

  const verifySession = async (tok) => {
    const clean = String(tok || '').trim();
    if (!clean) {
      setSession(null);
      setSessionError('Missing QR token. Scan a valid Veltech University QR code or paste a token below.');
      setVerifying(false);
      return;
    }

    setVerifying(true);
    setSessionError('');
    try {
      const res = await api.get('/attendance/qr/verify', { params: { token: clean } });
      setSession(res.data.session);
    } catch (err) {
      setSession(null);
      setSessionError(err.response?.data?.message || 'Invalid or expired QR code.');
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (initialToken) {
      setToken(initialToken);
      verifySession(initialToken);
    } else {
      setVerifying(false);
    }
  }, [initialToken]);

  const handleLookupStudent = async (e) => {
    e?.preventDefault();
    if (!studentInput.trim()) {
      setLookupError('Please enter your Student ID or Roll Number.');
      return;
    }

    setLookingUp(true);
    setLookupError('');
    setSubmitResult(null);
    setStudent(null);
    setFaceDescriptor(null);
    try {
      const res = await api.get('/attendance/qr/student-lookup', {
        params: { token: token.trim(), studentId: studentInput.trim() },
      });
      const st = res.data.student;
      setStudent(st);
      setPhone(st.phone || '');
      setRemarks('');
    } catch (err) {
      setLookupError(err.response?.data?.message || 'Student not found.');
    } finally {
      setLookingUp(false);
    }
  };

  const getCurrentPosition = () => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by this browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const point = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          };
          setGpsStatus(
            `Location captured (${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)} • ±${point.accuracy}m)`
          );
          resolve(point);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(
              new Error(
                'Location permission denied. Allow GPS access in your browser (or use localhost / HTTPS) to verify venue proximity.'
              )
            );
          } else {
            reject(new Error(`Unable to fetch location: ${err.message}`));
          }
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  };

  const handleSubmitAttendance = async (action) => {
    if (!student) return;
    if (action === 'PRESENT' && !faceDescriptor) {
      setSubmitResult({
        error: true,
        message: 'Please scan your face using the Face Biometric camera before tapping Present.',
      });
      return;
    }

    setSubmittingAction(action);
    setSubmitResult(null);
    setLookupError('');

    try {
      let coords = null;
      if (action === 'PRESENT') {
        coords = await getCurrentPosition();
      } else if (navigator.geolocation) {
        coords = await getCurrentPosition().catch(() => null);
      }

      const res = await api.post('/attendance/qr/checkin', {
        token: token.trim(),
        studentId: student.roll_number || student.id,
        action,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        phone: phone.trim(),
        remarks: remarks.trim(),
        faceDescriptor: action === 'PRESENT' ? faceDescriptor : undefined,
      });

      setSubmitResult(res.data);
      setStudent((prev) =>
        prev
          ? {
              ...prev,
              phone: phone.trim() || prev.phone,
              existingAttendance: res.data.attendance,
            }
          : prev
      );
    } catch (err) {
      setSubmitResult({
        error: true,
        message: err.response?.data?.message || err.message || 'Attendance submission failed.',
      });
    } finally {
      setSubmittingAction('');
    }
  };

  const emailRes = submitResult?.notificationResult?.emailResult;
  const waRes = submitResult?.notificationResult?.whatsappResult;

  return (
    <div className="auth-page" style={{ alignItems: 'flex-start', paddingTop: '2rem', paddingBottom: '2rem' }}>
      <div className="auth-card" style={{ maxWidth: 620, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="brand-icon">
              <QrCode size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Veltech University QR Attendance</h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Enter Student ID to verify details and mark Present or Absent
              </p>
            </div>
          </div>
          <Link to="/login" className="btn btn-secondary btn-sm">
            Portal Login
          </Link>
        </div>

        {!initialToken && !session && (
          <div className="form-group">
            <label className="form-label">Paste QR Token or Check-In URL</label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                className="input"
                placeholder="Paste QR link or token..."
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={() => verifySession(token)}>
                Verify QR
              </button>
            </div>
          </div>
        )}

        {verifying && <div className="alert alert-info">Verifying QR session...</div>}

        {sessionError && (
          <div className="alert alert-error">
            <ShieldAlert size={18} />
            <span>{sessionError}</span>
          </div>
        )}

        {session && (
          <>
            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: '12px',
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border-color)',
                marginBottom: '1.1rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="badge badge-info">
                  {session.targetType === 'placement' ? 'Placement Drive' : 'College Event'}
                </span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  QR Expires: {new Date(session.expiresAt).toLocaleTimeString()}
                </span>
              </div>
              <h3 style={{ margin: '0.45rem 0 0.25rem', fontSize: '1.08rem' }}>{session.targetTitle}</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                <MapPin size={15} />
                <span>
                  Mentioned Location: <strong>{session.venue}</strong> (within <strong>{session.radiusMeters}m</strong> to mark Present)
                </span>
              </div>
            </div>

            <form onSubmit={handleLookupStudent} style={{ marginBottom: '1rem' }}>
              <label className="form-label">Enter Student ID / Roll Number</label>
              <div style={{ display: 'flex', gap: '0.6rem' }}>
                <input
                  className="input"
                  placeholder="Enter your Student ID or Roll No (e.g. CSE2026001)"
                  value={studentInput}
                  onChange={(e) => setStudentInput(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={lookingUp}>
                  <Search size={16} />
                  {lookingUp ? 'Fetching...' : 'Get Details'}
                </button>
              </div>
            </form>

            {lookupError && (
              <div className="alert alert-error">
                <ShieldAlert size={18} />
                <span>{lookupError}</span>
              </div>
            )}

            {student && (
              <div
                style={{
                  padding: '1rem',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-surface)',
                  marginBottom: '1rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <UserCheck size={18} color="var(--accent)" />
                    <strong style={{ fontSize: '1rem' }}>{student.name}</strong>
                  </div>
                  <span className={`badge ${student.isEligible ? 'badge-success' : 'badge-danger'}`}>
                    {student.isEligible ? `Eligible (${student.registrationStatus})` : 'Not Eligible'}
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: '0.5rem',
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div><strong>Roll No:</strong> {student.roll_number}</div>
                  <div><strong>Student ID:</strong> #{student.id}</div>
                  <div><strong>Department:</strong> {student.department} (Yr {student.year_of_study})</div>
                  <div><strong>CGPA:</strong> {Number(student.cgpa).toFixed(2)}</div>
                  <div>
                    <strong>Face Biometric:</strong>{' '}
                    <span className={`badge ${student.faceEnrolled ? 'badge-success' : 'badge-info'}`}>
                      {student.faceEnrolled ? 'Enrolled (Strict Match)' : 'Live Face Check'}
                    </span>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}><strong>Email:</strong> {student.email}</div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Phone / WhatsApp Number</label>
                    <input
                      className="input"
                      placeholder="e.g. +91-9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={Boolean(student.existingAttendance)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Remarks (optional)</label>
                    <input
                      className="input"
                      placeholder="Optional note..."
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      disabled={Boolean(student.existingAttendance)}
                    />
                  </div>
                </div>

                {student.existingAttendance && !submitResult && (
                  <div className="alert alert-info">
                    Attendance already recorded as <strong>{student.existingAttendance.status}</strong>.
                  </div>
                )}

                {!student.existingAttendance && student.isEligible && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginTop: '0.35rem' }}>
                    <FaceCaptureBox
                      capturedDescriptor={faceDescriptor}
                      onCapture={(desc) => setFaceDescriptor(desc)}
                      buttonLabel="Capture Face for Present"
                    />
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1, minWidth: 160, background: 'var(--success)', borderColor: 'var(--success)' }}
                        onClick={() => handleSubmitAttendance('PRESENT')}
                        disabled={Boolean(submittingAction)}
                      >
                        <CheckCircle2 size={17} />
                        {submittingAction === 'PRESENT' ? 'Verifying Face & Location...' : 'Present (Verify Face & Location)'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ flex: 1, minWidth: 160 }}
                        onClick={() => handleSubmitAttendance('ABSENT')}
                        disabled={Boolean(submittingAction)}
                      >
                        <XCircle size={17} />
                        {submittingAction === 'ABSENT' ? 'Marking Absent...' : 'Absent'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {gpsStatus && <div className="alert alert-info">{gpsStatus}</div>}

            {submitResult && (
              <div
                className={`alert ${
                  submitResult.error
                    ? 'alert-error'
                    : submitResult.status === 'PRESENT'
                    ? 'alert-success'
                    : 'alert-error'
                }`}
                style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.6rem' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {submitResult.status === 'PRESENT' ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
                  <span>{submitResult.message}</span>
                </div>

                {submitResult.status === 'ABSENT' && (emailRes || waRes) && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {emailRes?.sent ? (
                      <span className="badge badge-success">Email Alert Sent</span>
                    ) : emailRes?.gmailUrl ? (
                      <a
                        href={emailRes.gmailUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <Mail size={13} /> Open Mail <ExternalLink size={12} />
                      </a>
                    ) : null}

                    {waRes?.sent ? (
                      <span className="badge badge-success">WhatsApp Alert Sent</span>
                    ) : waRes?.whatsappUrl ? (
                      <a
                        href={waRes.whatsappUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <MessageCircle size={13} /> Open WhatsApp <ExternalLink size={12} />
                      </a>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
