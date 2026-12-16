import { useEffect, useState } from 'react';

/**
 * Official Veltech University startup splash animation using the official university logo.
 */
export default function VeltechSplashLoader({ durationMs = 2400 }) {
  const [fading, setFading] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), durationMs - 450);
    const hideTimer = setTimeout(() => setVisible(false), durationMs);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [durationMs]);

  if (!visible) return null;

  return (
    <div
      className={`vtu-splash-overlay ${fading ? 'vtu-splash-fade' : ''}`}
      role="status"
      aria-label="Loading Vel Tech University Portal"
    >
      <div className="vtu-splash-ambient" />

      <div className="vtu-splash-content">
        <div className="vtu-official-logo-stage">
          <div className="vtu-logo-shine" />
          <img
            src="/veltech-official-logo.jpg"
            alt="Vel Tech Rangarajan Dr. Sagunthala R&D Institute of Science and Technology"
            className="vtu-official-logo-img"
          />
        </div>

        <p className="vtu-splash-subtitle">
          VELTECH UNIVERSITY • EVENT &amp; PLACEMENT PORTAL
        </p>

        <div className="vtu-splash-progress-track">
          <div className="vtu-splash-progress-bar" />
        </div>
        <span className="vtu-splash-status">Initializing Campus Portal...</span>
      </div>
    </div>
  );
}
