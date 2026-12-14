import { roomPhoto, type RoomVibeId } from '../switch/store/cardBack';

/**
 * Full-bleed 80s-cinema atmospheric backdrop stage behind the live card table.
 * Pure pointer-events-none visual layer with rich SVG lighting, silhouettes,
 * anamorphic flares, and gentle GPU-composited motion (paused under reduced motion).
 */
export default function RoomBackdrop({ vibe, active }: { vibe: RoomVibeId; active: boolean }) {
  if (!active || vibe === 'classic') return null;
  const photo = roomPhoto(vibe);
  if (photo) return (
    <div className="room-backdrop room-photo" aria-hidden="true">
      <img src={photo} alt="" draggable={false} />
    </div>
  );

  return (
    <div className={`room-backdrop vibe-${vibe}`} aria-hidden="true">
      {vibe === 'vice' && (
        <svg className="vibe-scene" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="vice-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f0728" />
              <stop offset="32%" stopColor="#2c0d4e" />
              <stop offset="56%" stopColor="#8a1d68" />
              <stop offset="72%" stopColor="#e84b7a" />
              <stop offset="84%" stopColor="#260c3a" />
              <stop offset="100%" stopColor="#090414" />
            </linearGradient>
            <linearGradient id="vice-sun" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff099" />
              <stop offset="42%" stopColor="#ff944d" />
              <stop offset="78%" stopColor="#ff2e88" />
              <stop offset="100%" stopColor="#b01eff" />
            </linearGradient>
            <radialGradient id="vice-sun-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ff5ea8" stopOpacity=".58" />
              <stop offset="48%" stopColor="#ff3b9a" stopOpacity=".22" />
              <stop offset="100%" stopColor="#ff2e88" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="vice-flare" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#18e0ff" stopOpacity="0" />
              <stop offset="30%" stopColor="#18e0ff" stopOpacity=".38" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity=".55" />
              <stop offset="70%" stopColor="#ff4fb0" stopOpacity=".38" />
              <stop offset="100%" stopColor="#ff4fb0" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="vice-grid-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#18e0ff" stopOpacity=".48" />
              <stop offset="45%" stopColor="#ff4fb0" stopOpacity=".24" />
              <stop offset="100%" stopColor="#ff4fb0" stopOpacity="0" />
            </linearGradient>
            <mask id="vice-sun-slices">
              <rect width="1440" height="900" fill="#fff" />
              <rect x="480" y="348" width="480" height="6" fill="#000" />
              <rect x="480" y="370" width="480" height="9" fill="#000" />
              <rect x="480" y="395" width="480" height="12" fill="#000" />
              <rect x="480" y="423" width="480" height="16" fill="#000" />
              <rect x="480" y="455" width="480" height="22" fill="#000" />
            </mask>
          </defs>
          <rect width="1440" height="900" fill="url(#vice-sky)" />
          {/* Twinkling twilight stars */}
          <g fill="#fff8e6" opacity=".6">
            <circle cx="140" cy="72" r="1.5" /><circle cx="290" cy="48" r="1.2" /><circle cx="430" cy="95" r="1.8" />
            <circle cx="990" cy="64" r="1.4" /><circle cx="1160" cy="108" r="1.8" /><circle cx="1320" cy="54" r="1.3" />
            <circle cx="210" cy="160" r="1.1" /><circle cx="1240" cy="172" r="1.4" /><circle cx="840" cy="44" r="1.2" />
          </g>
          {/* Radiant 80s synthwave sun */}
          <circle cx="720" cy="360" r="340" fill="url(#vice-sun-glow)" />
          <circle cx="720" cy="355" r="185" fill="url(#vice-sun)" mask="url(#vice-sun-slices)" opacity=".92" />
          {/* Anamorphic horizontal cinema lens flare */}
          <rect className="vibe-pulse" x="120" y="512" width="1200" height="5" fill="url(#vice-flare)" rx="2" />
          {/* Shimmering twilight ocean & retro horizon perspective grid */}
          <g stroke="url(#vice-grid-fade)" strokeWidth="1.2" opacity=".62">
            <line x1="0" y1="536" x2="1440" y2="536" /><line x1="0" y1="564" x2="1440" y2="564" />
            <line x1="0" y1="600" x2="1440" y2="600" /><line x1="0" y1="648" x2="1440" y2="648" />
            <line x1="0" y1="712" x2="1440" y2="712" /><line x1="0" y1="796" x2="1440" y2="796" />
            <line x1="720" y1="515" x2="720" y2="900" /><line x1="650" y1="515" x2="460" y2="900" />
            <line x1="790" y1="515" x2="980" y2="900" /><line x1="580" y1="515" x2="160" y2="900" />
            <line x1="860" y1="515" x2="1280" y2="900" /><line x1="500" y1="515" x2="-120" y2="900" />
            <line x1="940" y1="515" x2="1560" y2="900" />
          </g>
          {/* Art Deco Miami Ocean Drive Skyline silhouettes */}
          <g fill="#0c051c" opacity=".88">
            <path d="M0 535V350h58v-36h26v36h44v185zm142 0V392l34-18 34 18v143zm82 0V425h70v110zm930 0V410h66v125zm78 0V365l28-24 28 24v170zm70 0V330h58v-28h24v28h56v205z" />
          </g>
          {/* Glowing Art Deco neon hotel stripes */}
          <g opacity=".75">
            <rect x="22" y="368" width="4" height="120" fill="#18e0ff" />
            <rect x="36" y="368" width="4" height="120" fill="#ff4fb0" />
            <rect x="172" y="402" width="8" height="90" fill="#ff4fb0" />
            <rect x="1256" y="380" width="6" height="110" fill="#18e0ff" />
            <rect x="1352" y="346" width="5" height="135" fill="#ff944d" />
            <rect x="1366" y="346" width="5" height="135" fill="#18e0ff" />
          </g>
          {/* Framing swaying Miami palm silhouettes */}
          <g fill="#070211">
            <path d="M58 900c14-180 42-340 102-462-36 16-74 10-108-12 44-22 92-18 128 0-26-36-54-68-98-80 50-12 98 12 126 44-12-50-2-94 24-130 12 44 8 92-6 130 38-32 86-42 132-30-38 20-70 42-94 70 48-12 98-2 136 28-48 6-92 0-126-18-46 112-80 264-92 460z" />
            <path d="M1382 900c-14-180-42-340-102-462 36 16 74 10 108-12-44-22-92-18-128 0 26-36 54-68 98-80-50-12-98 12-126 44 12-50 2-94-24-130-12 44-8 92 6 130-38-32-86-42-132-30 38 20 70 42 94 70-48-12-98-2-136 28 48 6 92 0 126-18 46 112 80 264 92 460z" />
          </g>
        </svg>
      )}

      {vibe === 'festive' && (
        <svg className="vibe-scene" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="festive-bg" cx="50%" cy="22%" r="78%">
              <stop offset="0%" stopColor="#124a30" />
              <stop offset="52%" stopColor="#072819" />
              <stop offset="100%" stopColor="#03130c" />
            </radialGradient>
            <radialGradient id="festive-hearth" cx="50%" cy="100%" r="65%">
              <stop offset="0%" stopColor="#ff6a33" stopOpacity=".46" />
              <stop offset="38%" stopColor="#c42c22" stopOpacity=".24" />
              <stop offset="100%" stopColor="#c42c22" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="bulb-gold" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff8d6" stopOpacity=".95" />
              <stop offset="35%" stopColor="#ffd166" stopOpacity=".6" />
              <stop offset="100%" stopColor="#ffd166" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="bulb-ruby" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffd2cc" stopOpacity=".95" />
              <stop offset="35%" stopColor="#ef473a" stopOpacity=".62" />
              <stop offset="100%" stopColor="#ef473a" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="bulb-emerald" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#d4ffe6" stopOpacity=".9" />
              <stop offset="35%" stopColor="#28c76f" stopOpacity=".52" />
              <stop offset="100%" stopColor="#28c76f" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="1440" height="900" fill="url(#festive-bg)" />
          {/* Warm crackling fireplace glow from below */}
          <rect className="vibe-pulse" width="1440" height="900" fill="url(#festive-hearth)" />
          {/* Scalloped 1980s pine garland wires across top */}
          <path d="M-20 40 Q 220 148 480 44 T 960 44 T 1460 40" fill="none" stroke="#08321e" strokeWidth="26" strokeLinecap="round" opacity=".88" />
          <path d="M-20 40 Q 220 148 480 44 T 960 44 T 1460 40" fill="none" stroke="#18603c" strokeWidth="10" strokeDasharray="6 8" opacity=".7" />
          {/* Glowing 1980s incandescent C9 Christmas bulbs */}
          <g className="vibe-twinkle">
            <circle cx="90" cy="72" r="34" fill="url(#bulb-gold)" /><circle cx="90" cy="72" r="5" fill="#fff7d6" />
            <circle cx="225" cy="96" r="36" fill="url(#bulb-ruby)" /><circle cx="225" cy="96" r="5.5" fill="#ffd8d2" />
            <circle cx="365" cy="76" r="34" fill="url(#bulb-emerald)" /><circle cx="365" cy="76" r="5" fill="#e0ffef" />
            <circle cx="520" cy="54" r="36" fill="url(#bulb-gold)" /><circle cx="520" cy="54" r="5.5" fill="#fff7d6" />
            <circle cx="720" cy="96" r="38" fill="url(#bulb-ruby)" /><circle cx="720" cy="96" r="5.5" fill="#ffd8d2" />
            <circle cx="915" cy="54" r="36" fill="url(#bulb-gold)" /><circle cx="915" cy="54" r="5.5" fill="#fff7d6" />
            <circle cx="1075" cy="78" r="34" fill="url(#bulb-emerald)" /><circle cx="1075" cy="78" r="5" fill="#e0ffef" />
            <circle cx="1215" cy="96" r="36" fill="url(#bulb-ruby)" /><circle cx="1215" cy="96" r="5.5" fill="#ffd8d2" />
            <circle cx="1350" cy="72" r="34" fill="url(#bulb-gold)" /><circle cx="1350" cy="72" r="5" fill="#fff7d6" />
          </g>
          {/* Soft winter snow & golden fireplace bokeh */}
          <g className="vibe-snow" fill="#fff8e8" opacity=".55">
            <circle cx="120" cy="220" r="3" /><circle cx="280" cy="340" r="2.2" /><circle cx="410" cy="190" r="2.8" />
            <circle cx="620" cy="260" r="2" /><circle cx="880" cy="210" r="3.2" /><circle cx="1110" cy="310" r="2.4" />
            <circle cx="1310" cy="240" r="3" /><circle cx="180" cy="580" r="2.6" /><circle cx="1260" cy="610" r="2.8" />
            <circle cx="90" cy="740" r="2.2" /><circle cx="1360" cy="770" r="2.5" /><circle cx="1040" cy="480" r="2" />
          </g>
        </svg>
      )}

      {vibe === 'family' && (
        <svg className="vibe-scene" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="family-room" cx="50%" cy="18%" r="82%">
              <stop offset="0%" stopColor="#6e3e1c" />
              <stop offset="48%" stopColor="#3c1e0c" />
              <stop offset="100%" stopColor="#1b0c05" />
            </radialGradient>
            <linearGradient id="spielberg-beam" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffdfa0" stopOpacity=".28" />
              <stop offset="55%" stopColor="#f5b864" stopOpacity=".08" />
              <stop offset="100%" stopColor="#f5b864" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="lamp-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffe7b0" stopOpacity=".52" />
              <stop offset="45%" stopColor="#e89a42" stopOpacity=".18" />
              <stop offset="100%" stopColor="#e89a42" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="1440" height="900" fill="url(#family-room)" />
          {/* Warm Spielberg tungsten volumetric light rays */}
          <polygon points="0,0 440,0 920,900 320,900" fill="url(#spielberg-beam)" />
          <polygon points="1040,0 1440,0 1440,680 760,900" fill="url(#spielberg-beam)" opacity=".65" />
          {/* Warm table-lamp bokeh orbs */}
          <circle className="vibe-pulse" cx="190" cy="180" r="220" fill="url(#lamp-halo)" />
          <circle className="vibe-pulse" cx="1260" cy="210" r="250" fill="url(#lamp-halo)" />
          <circle cx="140" cy="720" r="140" fill="url(#lamp-halo)" opacity=".6" />
          <circle cx="1310" cy="760" r="160" fill="url(#lamp-halo)" opacity=".65" />
          {/* Subtle drifting warm golden dust motes */}
          <g className="vibe-snow" fill="#ffe8b8" opacity=".42">
            <circle cx="240" cy="260" r="2.2" /><circle cx="380" cy="420" r="1.8" /><circle cx="1180" cy="290" r="2.4" />
            <circle cx="1290" cy="490" r="1.9" /><circle cx="150" cy="540" r="2" /><circle cx="1120" cy="680" r="2.2" />
          </g>
        </svg>
      )}

      {vibe === 'party' && (
        <div className="vibe-party-layer">
          <div className="vibe-party-photo" />
          <div className="vibe-party-flare vibe-pulse" />
        </div>
      )}

      {/* Subtle 35mm cinema film grain overlay */}
      <div className="vibe-film-grain" />
    </div>
  );
}
