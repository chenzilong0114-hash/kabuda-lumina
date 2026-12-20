import { useId } from 'react';

/**
 * Official Kabuda AI Faceted Titanium-Cobalt K Prism BrandMark
 * 100% synced with https://39.96.211.22 (Kabuda AI Portal) & Kabuda Canvas.
 */
export function KabudaBrandMark({ size = 34 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `kabuda-sq-${uid}`;
  const sheenId = `kabuda-sh-${uid}`;
  const cobaltId = `kabuda-cb-${uid}`;
  const silverId = `kabuda-sv-${uid}`;
  const silverSoftId = `kabuda-sv2-${uid}`;

  return (
    <div
      className="relative flex shrink-0 items-center justify-center transition-transform duration-300 ease-out group-hover:scale-[1.04]"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E212B" />
            <stop offset="48%" stopColor="#121318" />
            <stop offset="100%" stopColor="#0A0B0F" />
          </linearGradient>
          <linearGradient id={sheenId} x1="18" y1="1.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={cobaltId} x1="13" y1="9" x2="27" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="52%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
          <linearGradient id={silverId} x1="10" y1="8" x2="27" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#E4E4E7" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
          <linearGradient id={silverSoftId} x1="10" y1="18" x2="17" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
        </defs>

        {/* Dark Titanium Squircle */}
        <rect x="1" y="1" width="34" height="34" rx="9.5" fill={`url(#${bgId})`} />
        <rect x="1.5" y="1.5" width="33" height="33" rx="9" stroke={`url(#${sheenId})`} strokeWidth="1" />
        <rect x="1" y="1" width="34" height="34" rx="9.5" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="0.75" />

        {/* Subtle Cobalt Back-Glow behind K Prism */}
        <ellipse cx="19.5" cy="18" rx="7.5" ry="7" fill="#2563EB" fillOpacity="0.18" />

        {/* Faceted Geometric K Prism — Left Vertical Stem */}
        <path d="M10.2 10.6L13.5 8.5V16.8L10.2 18.2V10.6Z" fill={`url(#${silverId})`} />
        <path d="M13.5 8.5L15 9.8V16.1L13.5 16.8V8.5Z" fill={`url(#${cobaltId})`} />
        <path d="M10.2 19.8L13.5 21.2V27.5L10.2 25.4V19.8Z" fill={`url(#${silverSoftId})`} />
        <path d="M13.5 21.2L15 20.5V26.2L13.5 27.5V21.2Z" fill={`url(#${cobaltId})`} />

        {/* Faceted Geometric K Prism — Right Chevron Arms */}
        <path d="M13.6 18L22.6 8.5H26.4L17.4 18L26.4 27.5H22.6L13.6 18Z" fill={`url(#${cobaltId})`} />
        <path d="M14.7 18L22.9 9.4H25.2L16.9 18L25.2 26.6H22.9L14.7 18Z" fill="#121318" fillOpacity="0.46" />
        <path
          d="M14.2 18L22.6 8.8H26L17.4 18L26 27.2H22.6L14.2 18Z"
          stroke={`url(#${silverId})`}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path
          d="M17.4 18L20.4 14.8L22.2 18L20.4 21.2L17.4 18Z"
          fill="#FFFFFF"
          fillOpacity="0.16"
          stroke="#E2E8F0"
          strokeOpacity="0.55"
          strokeWidth="0.7"
        />
      </svg>
    </div>
  );
}
