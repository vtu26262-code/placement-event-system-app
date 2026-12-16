/**
 * Subtle transparent Veltech University crest logo + 3D extruded "VTU" &
 * "VELTECH UNIVERSITY" background watermark rendered behind dashboard pages.
 */
export default function Veltech3DWatermark() {
  return (
    <div className="vtu-3d-backdrop" aria-hidden="true">
      <div className="vtu-3d-stage">
        <svg
          className="vtu-logo-watermark"
          viewBox="0 0 260 260"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="vtuGrad" x1="20" y1="20" x2="240" y2="240" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.55" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.5" />
            </linearGradient>
          </defs>

          {/* Outer institutional seal */}
          <circle cx="130" cy="130" r="114" stroke="url(#vtuGrad)" strokeWidth="3.5" strokeDasharray="8 5" />
          <circle cx="130" cy="130" r="98" stroke="url(#vtuGrad)" strokeWidth="2.5" />

          {/* Academic shield */}
          <path
            d="M130 46 L186 70 V126 C186 164 161 193 130 208 C99 193 74 164 74 126 V70 L130 46 Z"
            fill="url(#vtuGrad)"
            fillOpacity="0.12"
            stroke="url(#vtuGrad)"
            strokeWidth="3.5"
          />
          <path
            d="M130 60 L174 79 V125 C174 156 154 180 130 193 C106 180 86 156 86 125 V79 L130 60 Z"
            stroke="url(#vtuGrad)"
            strokeWidth="1.6"
            strokeOpacity="0.65"
          />

          {/* Graduation cap & open book emblem inside shield */}
          <path
            d="M130 82 L162 96 L130 110 L98 96 L130 82 Z"
            fill="url(#vtuGrad)"
            fillOpacity="0.35"
            stroke="url(#vtuGrad)"
            strokeWidth="2"
          />
          <path
            d="M110 103 V117 C110 122 119 126 130 126 C141 126 150 122 150 117 V103"
            stroke="url(#vtuGrad)"
            strokeWidth="2"
          />
          <path
            d="M102 140 C112 135 122 136 130 142 C138 136 148 135 158 140 V166 C148 161 138 162 130 168 C122 162 112 161 102 166 V140 Z"
            fill="url(#vtuGrad)"
            fillOpacity="0.2"
            stroke="url(#vtuGrad)"
            strokeWidth="2"
          />
          <line x1="130" y1="142" x2="130" y2="168" stroke="url(#vtuGrad)" strokeWidth="2" />

          {/* Laurel arcs */}
          <path
            d="M52 178 C36 150 36 110 52 82"
            stroke="url(#vtuGrad)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M208 178 C224 150 224 110 208 82"
            stroke="url(#vtuGrad)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>

        <div className="vtu-3d-letters">VTU</div>
        <div className="vtu-3d-subtitle">VELTECH UNIVERSITY</div>
      </div>
    </div>
  );
}
