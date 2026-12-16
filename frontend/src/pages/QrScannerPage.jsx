import { useEffect, useRef, useState } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { CheckCircle2, MapPin, QrCode, ShieldAlert } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import FaceCaptureBox from '../components/FaceCaptureBox';
import api from '../services/api';

export default function QrScannerPage() {
  const scannerRef = useRef(null);
  const [tokenInput, setTokenInput] = useState('');
  const [coords, setCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [result, setResult] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);
  const [faceDescriptor, setFaceDescriptor] = useState(null);

  const requestCurrentLocationOnce = () => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by your browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const point = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          };
          setCoords(point);
          setGpsStatus(`Location captured (${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)} • ±${point.accuracy}m)`);
          resolve(point);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error('Location permission denied. Please enable GPS location permission in your browser to mark attendance.'));
          } else {
            reject(new Error(`Unable to fetch GPS location: ${err.message}`));
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });
  };

  const submitAttendance = async (qrToken) => {
    if (!qrToken || !qrToken.trim()) {
      setResult({ type: 'error', text: 'Please scan a QR code or paste a valid QR token.' });
      return;
    }
    if (!faceDescriptor) {
      setResult({ type: 'error', text: 'Please capture your Face Biometric first, then click Verify & Mark Present.' });
      return;
    }

    setSubmitting(true);
    setResult({ type: '', text: '' });
    try {
      const point = await requestCurrentLocationOnce();
      const res = await api.post('/attendance/scan', {
        token: qrToken.trim(),
        latitude: point.latitude,
        longitude: point.longitude,
        faceDescriptor,
      });
      setResult({ type: 'success', text: res.data.message });
    } catch (err) {
      setResult({
        type: 'error',
        text: err.response?.data?.message || err.message || 'Attendance verification failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const scanner = new Html5QrcodeScanner(
      'qr-reader-region',
      { fps: 10, qrbox: { width: 240, height: 240 } },
      false
    );

    scanner.render(
      (decodedText) => {
        setTokenInput(decodedText);
        submitAttendance(decodedText);
      },
      () => {
        // Ignore per-frame scan misses
      }
    );

    scannerRef.current = scanner;
    return () => {
      scanner.clear().catch(() => {});
    };
  }, []);

  return (
    <DashboardLayout title="QR Code & GPS Attendance Check-In">
      <div className="grid-2">
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <QrCode size={20} color="var(--accent)" />
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Camera QR Scanner</h3>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: 0 }}>
            Point your camera at the coordinator&apos;s QR code. Your GPS location is checked once on submission (never tracked continuously).
          </p>
          <div id="qr-reader-region" style={{ borderRadius: '12px', overflow: 'hidden' }} />
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <MapPin size={20} color="var(--accent)" />
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Verify Location &amp; Token</h3>
          </div>

          {result.text && (
            <div className={`alert ${result.type === 'success' ? 'alert-success' : 'alert-error'}`}>
              {result.type === 'success' ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
              <span>{result.text}</span>
            </div>
          )}

          {gpsStatus && <div className="alert alert-info">{gpsStatus}</div>}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAttendance(tokenInput);
            }}
          >
            <div className="form-group">
              <label className="form-label">Scanned / Pasted Signed QR Token</label>
              <textarea
                className="textarea"
                rows="3"
                placeholder="Paste the signed QR token here if testing without a camera..."
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
              />
            </div>

            <div style={{ marginBottom: '0.85rem' }}>
              <FaceCaptureBox
                capturedDescriptor={faceDescriptor}
                onCapture={(desc) => setFaceDescriptor(desc)}
                buttonLabel="Capture Face Biometric"
              />
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  requestCurrentLocationOnce().catch((err) => setResult({ type: 'error', text: err.message }))
                }
              >
                <MapPin size={16} /> Test GPS Permission
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Verifying QR & GPS...' : 'Verify & Mark Present'}
              </button>
            </div>
          </form>

          {coords && (
            <div style={{ marginTop: '1rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Last single check-in coordinate: {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
