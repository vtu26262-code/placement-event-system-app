import { useEffect, useState } from 'react';

/**
 * Full-screen 3D parallax background combining the real Veltech University campus
 * photo (left) seamlessly blended toward the glowing bridge, corporate skyline,
 * and floating 3D question mark (right).
 */
export default function CampusToCorporate3D() {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    const handlePointerMove = (e) => {
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      setTilt({
        rx: Number((-ny * 3.5).toFixed(2)),
        ry: Number((nx * 4.5).toFixed(2)),
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        zIndex: 0,
        pointerEvents: 'none',
        background: '#050816',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          transform: `perspective(1400px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.06)`,
          transition: 'transform 0.22s ease-out',
          willChange: 'transform',
        }}
      >
        {/* Right & Bridge: Corporate skyline + glowing 3D Question Mark */}
        <img
          src="/veltech-campus-3d.jpg"
          alt=""
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'right center',
          }}
        />

        {/* Left: Real Veltech University campus photo smoothly feathered into the bridge */}
        <div
          style={{
            position: 'absolute',
            inset: '0 auto 0 0',
            width: '58%',
            height: '100%',
            WebkitMaskImage: 'linear-gradient(to right, rgba(0,0,0,1) 58%, rgba(0,0,0,0.7) 78%, rgba(0,0,0,0) 100%)',
            maskImage: 'linear-gradient(to right, rgba(0,0,0,1) 58%, rgba(0,0,0,0.7) 78%, rgba(0,0,0,0) 100%)',
          }}
        >
          <img
            src="/veltech-real-campus.jpg"
            alt="Veltech University Campus"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center center',
              filter: 'brightness(0.86) contrast(1.06) saturate(1.08)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(11, 20, 48, 0.32) 0%, rgba(11, 20, 48, 0.08) 55%, rgba(5, 8, 22, 0.35) 100%)',
            }}
          />
        </div>
      </div>

      {/* Soft global vignette for crisp login card legibility */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at center, rgba(5, 8, 22, 0.14) 0%, rgba(5, 8, 22, 0.06) 65%, rgba(5, 8, 22, 0.25) 100%)',
        }}
      />
    </div>
  );
}
