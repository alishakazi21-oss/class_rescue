/**
 * Reusable geometric SVG logo & standalone icon for ClassRescue.
 * Transparent background, adapts cleanly to both dark and light surfaces.
 */

export function ClassRescueIcon({ size = 36 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="8"
        y="13"
        width="48"
        height="43"
        rx="10"
        fill="#0F254A"
        stroke="#1E3A6E"
        strokeWidth="2.5"
      />
      <path
        d="M8 23C8 17.4772 12.4772 13 18 13H46C51.5228 13 56 17.4772 56 23V26H8V23Z"
        fill="#173566"
      />
      <rect x="20" y="7" width="5" height="10" rx="2.5" fill="#1E3A6E" />
      <rect x="39" y="7" width="5" height="10" rx="2.5" fill="#06B6D4" />
      <rect x="16" y="32" width="12" height="9" rx="2.5" fill="#1E3A6E" />
      <rect x="31" y="32" width="12" height="9" rx="2.5" fill="#0891B2" fillOpacity="0.45" />
      <path
        d="M44 43.5C41.8 47.4 37.6 50 32.8 50C26.3 50 21 44.7 21 38.2"
        stroke="#22D3EE"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path d="M45.5 39L45.2 46.2L38.6 43.5L45.5 39Z" fill="#22D3EE" />
    </svg>
  );
}

export function ClassRescueLogo({
  size = 38,
  theme = 'dark',
  subtitle = 'Timetable Ops',
  showSubtitle = true,
}) {
  const titleColor = theme === 'dark' ? '#FFFFFF' : '#0F254A';
  const accentColor = theme === 'dark' ? '#22D3EE' : '#0891B2';
  const subColor = theme === 'dark' ? '#8B95A5' : '#64748B';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 11 }}>
      <ClassRescueIcon size={size} />
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
        <div
          style={{
            fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif",
            fontSize: Math.round(size * 0.46),
            fontWeight: 700,
            letterSpacing: '-0.025em',
            color: titleColor,
          }}
        >
          Class<span style={{ color: accentColor }}>Rescue</span>
        </div>
        {showSubtitle && (
          <div style={{ fontSize: 11, color: subColor, marginTop: 2 }}>{subtitle}</div>
        )}
      </div>
    </div>
  );
}
