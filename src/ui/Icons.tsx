// Line icons drawn for Mise: 1.5px strokes, currentColor, no fills except small marks.
// Decorative unless given a label; every icon sits next to a text label.

type P = { size?: number };
const svg = (size: number, children: React.ReactNode) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const RainIcon = ({ size = 20 }: P) => svg(size, <>
  <path d="M7 15a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8a3.5 3.5 0 0 1 .5 7H7Z" />
  <path d="M8.5 18.5 8 20M12.5 18.5 12 20M16.5 18.5 16 20" />
</>);

export const WeekIcon = ({ size = 22 }: P) => svg(size, <>
  <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
  <path d="M3.5 9.5h17M8 3v4M16 3v4" />
  <path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 16.5h2M11 16.5h2" />
</>);

export const SuppliesIcon = ({ size = 22 }: P) => svg(size, <>
  <path d="M3.5 8 12 4l8.5 4v8.5L12 20.5l-8.5-4V8Z" />
  <path d="m3.5 8 8.5 4 8.5-4M12 12v8.5" />
</>);

export const DropsIcon = ({ size = 22 }: P) => svg(size, <>
  <rect x="4" y="4.5" width="16" height="16" rx="2.5" />
  <path d="M4 9.5h16M8.5 3v3M15.5 3v3" />
  <path d="m12 12.5 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4 1.2-2.4Z" />
</>);

export const InventoryIcon = ({ size = 22 }: P) => svg(size, <>
  <rect x="5" y="3.5" width="11" height="15" rx="1.5" />
  <path d="M8 21h10.5a1.5 1.5 0 0 0 1.5-1.5V7" />
  <path d="M8 8h5M8 11h5" />
</>);

export const LeaksIcon = ({ size = 22 }: P) => svg(size, <>
  <path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10Z" />
  <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" />
</>);

export const MoneyIcon = ({ size = 22 }: P) => svg(size, <>
  <rect x="3" y="6.5" width="18" height="11" rx="2.5" />
  <circle cx="12" cy="12" r="2.5" />
  <path d="M6.5 9.5v5M17.5 9.5v5" />
</>);

export const ConnectionsIcon = ({ size = 22 }: P) => svg(size, <>
  <path d="M9 7V3.5M15 7V3.5" />
  <path d="M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0V7Z" />
  <path d="M12 16v4.5" />
</>);

export const DownloadIcon = ({ size = 20 }: P) => svg(size, <>
  <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
  <path d="M5 19.5h14" />
</>);
