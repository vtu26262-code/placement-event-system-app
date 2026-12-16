import { useEffect, useState } from 'react';
import { Copy, ExternalLink, MapPin, QrCode, RefreshCw } from 'lucide-react';
import api from '../services/api';
import Modal from './Modal';

export default function QrGeneratorModal({ open, onClose, target, onGenerated }) {
  const [expiresInMinutes, setExpiresInMinutes] = useState(15);
  const [clientOrigin, setClientOrigin] = useState(() => window.location.origin);
  const [lanOrigins, setLanOrigins] = useState([]);
  const [usePresentLocation, setUsePresentLocation] = useState(true);
  const [presentCoords, setPresentCoords] = useState(null);
  const [gpsNote, setGpsNote] = useState('');
  const [qrData, setQrData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const capturePresentLocation = () => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        setGpsNote('Browser geolocation is unavailable; using saved venue coordinates.');
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
          };
          setPresentCoords(coords);
          setGpsNote(`Present GPS captured: ${coords.latitude}, ${coords.longitude}`);
          resolve(coords);
        },
        (err) => {
          setGpsNote(`Could not access present GPS (${err.message}); using saved venue coordinates.`);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });
  };

  useEffect(() => {
    if (open && target) {
      setQrData(null);
      setError('');
      setGpsNote('');
      capturePresentLocation();
      api
        .get('/attendance/qr/network-info')
        .then((res) => {
          const origins = res.data?.lanOrigins || [];
          setLanOrigins(origins);
          if (origins.length > 0 && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
            setClientOrigin(origins[0]);
          }
        })
        .catch(() => {});
    }
  }, [open, target?.type, target?.id]);

  if (!open || !target) return null;

  const handleGenerate = async (overrideOrigin) => {
    const originToUse = typeof overrideOrigin === 'string' ? overrideOrigin : clientOrigin;
    setLoading(true);
    setError('');
    setCopied('');
    try {
      let coordsToSend = null;
      if (usePresentLocation) {
        coordsToSend = presentCoords || (await capturePresentLocation());
      }

      const res = await api.post('/attendance/qr/generate', {
        targetType: target.type,
        targetId: target.id,
        expiresInMinutes: Number(expiresInMinutes) || 15,
        clientOrigin: originToUse,
        ...(coordsToSend ? { latitude: coordsToSend.latitude, longitude: coordsToSend.longitude } : {}),
      });
      setQrData(res.data.qr);
      if (res.data.qr?.lanOrigins?.length) {
        setLanOrigins(res.data.qr.lanOrigins);
      }
      if (onGenerated) onGenerated(res.data.qr);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate QR code.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (value, label) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(''), 2500);
  };

  return (
    <Modal open={open} title={`QR Attendance Code — ${target.title}`} onClose={onClose}>
      <div className="form-group">
        <label className="form-label">QR Expiry Duration (minutes)</label>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <input
            type="number"
            min="1"
            max="240"
            className="input"
            value={expiresInMinutes}
            onChange={(e) => setExpiresInMinutes(e.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => handleGenerate()} disabled={loading}>
            <RefreshCw size={16} />
            {loading ? 'Generating...' : qrData ? 'Regenerate QR' : 'Generate Signed QR'}
          </button>
        </div>
      </div>

      <div
        style={{
          padding: '0.7rem 0.85rem',
          borderRadius: '10px',
          background: 'var(--bg-surface-alt)',
          border: '1px solid var(--border-color)',
          marginBottom: '0.9rem',
          fontSize: '0.84rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={usePresentLocation}
              onChange={(e) => setUsePresentLocation(e.target.checked)}
            />
            Use my present GPS location for this {target.type}
          </label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={capturePresentLocation}>
            <MapPin size={13} /> Refresh Location
          </button>
        </div>
        {gpsNote && <div style={{ marginTop: '0.35rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{gpsNote}</div>}
      </div>

      <div className="form-group">
        <label className="form-label">QR Link Base URL (for Google Lens / Mobile Camera)</label>
        <input
          className="input"
          value={clientOrigin}
          onChange={(e) => setClientOrigin(e.target.value)}
          placeholder="http://192.168.x.x:5173 or https://your-domain"
        />
        {lanOrigins.length > 0 && (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.45rem', alignItems: 'center' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Quick switch:</span>
            {lanOrigins.map((origin) => (
              <button
                key={origin}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setClientOrigin(origin);
                  if (qrData) handleGenerate(origin);
                }}
              >
                Phone / Google Lens ({origin})
              </button>
            ))}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setClientOrigin(window.location.origin);
                if (qrData) handleGenerate(window.location.origin);
              }}
            >
              This PC ({window.location.origin})
            </button>
          </div>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {qrData && (
        <div style={{ textAlign: 'center', marginTop: '1rem' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '1rem',
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid var(--border-color)',
            }}
          >
            <img src={qrData.qrDataUrl} alt="Signed Attendance QR" style={{ width: 240, height: 240 }} />
          </div>

          <div style={{ marginTop: '0.85rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem' }}>
              <MapPin size={15} />
              <span>
                {qrData.venue} ({qrData.latitude}, {qrData.longitude}) • Radius: {qrData.radiusMeters}m
              </span>
            </div>
            <div style={{ marginTop: '0.25rem' }}>
              Expires at: <strong>{new Date(qrData.expiresAt).toLocaleString()}</strong>
            </div>
          </div>

          {qrData.checkInUrl && (
            <div
              style={{
                marginTop: '1rem',
                padding: '0.75rem',
                background: 'var(--bg-surface-alt)',
                borderRadius: '10px',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  QR CHECK-IN URL (opens via Google Lens / Camera)
                </span>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <a
                    href={qrData.checkInUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    Open Page <ExternalLink size={12} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleCopy(qrData.checkInUrl, 'url')}
                  >
                    <Copy size={14} /> {copied === 'url' ? 'Copied!' : 'Copy Link'}
                  </button>
                </div>
              </div>
              <code style={{ fontSize: '0.72rem', wordBreak: 'break-all', color: 'var(--text-secondary)' }}>
                {qrData.checkInUrl}
              </code>
            </div>
          )}

          <div
            style={{
              marginTop: '0.75rem',
              padding: '0.75rem',
              background: 'var(--bg-surface-alt)',
              borderRadius: '10px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                SIGNED QR TOKEN (for in-app scanner / manual fallback)
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleCopy(qrData.signedToken, 'token')}
              >
                <Copy size={14} /> {copied === 'token' ? 'Copied!' : 'Copy Token'}
              </button>
            </div>
            <code style={{ fontSize: '0.72rem', wordBreak: 'break-all', color: 'var(--text-secondary)' }}>
              {qrData.signedToken}
            </code>
          </div>
        </div>
      )}

      {!qrData && !error && (
        <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
          <QrCode size={42} style={{ opacity: 0.45, marginBottom: '0.5rem' }} />
          <p style={{ margin: 0 }}>Click &ldquo;Generate Signed QR&rdquo; to issue a time-limited QR link.</p>
        </div>
      )}
    </Modal>
  );
}
