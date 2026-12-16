import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, ScanFace, ShieldAlert, VideoOff } from 'lucide-react';
import { extractFaceDescriptor, loadFaceModels } from '../utils/faceRecognition';

export default function FaceCaptureBox({
  onCapture,
  capturedDescriptor,
  buttonLabel = 'Capture Face Biometric',
  autoStart = false,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [status, setStatus] = useState({ type: '', text: '' });

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setStatus({ type: 'info', text: 'Starting camera & loading face biometric models...' });
    try {
      await loadFaceModels();
      setModelsReady(true);

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus({
          type: 'error',
          text: 'Camera access requires a secure browser context (http://localhost or https://).',
        });
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setPreviewUrl('');
      setStatus({ type: 'info', text: 'Look straight into the camera and click Capture Face.' });
    } catch (err) {
      stopCamera();
      setStatus({
        type: 'error',
        text: err.message || 'Unable to start camera. Please allow camera permission.',
      });
    }
  };

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [autoStart]);

  const handleCapture = async () => {
    if (!videoRef.current || !cameraActive) return;
    setCapturing(true);
    setStatus({ type: 'info', text: 'Analyzing 128-point facial biometric signature...' });

    try {
      const result = await extractFaceDescriptor(videoRef.current);
      if (!result) {
        setStatus({
          type: 'error',
          text: 'No face detected. Ensure your face is centered and well-lit, then try again.',
        });
        return;
      }

      // Grab snapshot for visual confirmation
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth || 320;
      canvas.height = videoRef.current.videoHeight || 240;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        setPreviewUrl(canvas.toDataURL('image/jpeg', 0.8));
      }

      if (onCapture) {
        onCapture(result.descriptor, result.score);
      }
      setStatus({
        type: 'success',
        text: `Face biometric captured (${Math.round(result.score * 100)}% detection confidence).`,
      });
      stopCamera();
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Face biometric extraction failed.' });
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div
      style={{
        padding: '0.85rem',
        borderRadius: '12px',
        background: 'var(--bg-surface-alt)',
        border: '1px solid var(--border-color)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.9rem' }}>
          <ScanFace size={18} color="var(--accent)" />
          <span>Face Biometric Verification</span>
        </div>
        {capturedDescriptor ? (
          <span className="badge badge-success">
            <CheckCircle2 size={12} /> Captured
          </span>
        ) : (
          <span className="badge badge-warning">Pending Scan</span>
        )}
      </div>

      {status.text && (
        <div
          className={`alert ${
            status.type === 'error' ? 'alert-error' : status.type === 'success' ? 'alert-success' : 'alert-info'
          }`}
          style={{ marginBottom: '0.65rem', padding: '0.55rem 0.75rem', fontSize: '0.82rem' }}
        >
          {status.type === 'error' ? <ShieldAlert size={15} /> : <CheckCircle2 size={15} />}
          <span>{status.text}</span>
        </div>
      )}

      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 340,
          margin: '0 auto 0.75rem',
          borderRadius: '12px',
          overflow: 'hidden',
          background: '#0f172a',
          aspectRatio: '4 / 3',
          display: cameraActive || previewUrl ? 'block' : 'none',
        }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: 'scaleX(-1)',
            display: cameraActive ? 'block' : 'none',
          }}
        />
        {!cameraActive && previewUrl && (
          <img
            src={previewUrl}
            alt="Captured face preview"
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
          />
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        {!cameraActive ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={startCamera}>
            {capturedDescriptor ? <RefreshCw size={14} /> : <Camera size={14} />}
            {capturedDescriptor ? 'Retake Face Scan' : modelsReady ? 'Start Face Camera' : 'Open Camera for Face Scan'}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCapture} disabled={capturing}>
              <ScanFace size={15} />
              {capturing ? 'Scanning Face...' : buttonLabel}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={stopCamera}>
              <VideoOff size={14} /> Stop Camera
            </button>
          </>
        )}
      </div>
    </div>
  );
}
