import type { ReactNode } from "react";

// Stroke icons in the suite's style: 24-unit grid, round caps and joins, 2px
// at 16px. They take the text color (muted at rest, strong on hover).

const PATHS = {
  arrow: <path d="M12 19V5M6 11l6-6 6 6" />,
  at: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M15.5 8.5V13a2.5 2.5 0 0 0 5 0v-1a8.5 8.5 0 1 0-3.3 6.7" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 21h4" />
    </>
  ),
  "bell-off": (
    <>
      <path d="M8.5 6.2A6 6 0 0 1 18 11v4M6 11v5l-1.5 2H16" />
      <path d="M10 21h4M4 4l16 16" />
    </>
  ),
  "bell-ring": (
    <>
      <path d="M7 16v-5a5 5 0 0 1 10 0v5l1.5 2h-13z" />
      <path d="M10 21h4M3 8a8 8 0 0 1 2.5-4.5M21 8a8 8 0 0 0-2.5-4.5" />
    </>
  ),
  bookmark: <path d="M7 4h10v16l-5-4-5 4z" />,
  chat: <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4z" />,
  check: <path d="m5 12 4 4L19 6" />,
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  "chevron-left": <path d="m14 6-6 6 6 6" />,
  "chevron-right": <path d="m10 6 6 6-6 6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  copy: (
    <>
      <path d="M8 8h11v11H8z" />
      <path d="M5 16H4V5h11v1" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l11-11-4-4L4 16z" />
      <path d="m13 7 4 4" />
    </>
  ),
  flag: (
    <>
      <path d="M5 21V4" />
      <path d="M5 5h13l-3 4 3 4H5" />
    </>
  ),
  folder: (
    <>
      <path d="M3 6h7l2 2h9v10H3z" />
      <path d="M3 11h18" />
    </>
  ),
  hash: <path d="M9.5 4 7.5 20M16.5 4l-2 16M4.5 9h16M3.5 15h16" />,
  image: (
    <>
      <path d="M4 5h16v14H4z" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m5 18 5-5 3 2 3-3 4 4" />
    </>
  ),
  inbox: (
    <>
      <path d="M4 13h4l1.5 3h5l1.5-3h4" />
      <path d="M6 5h12l2 8v6H4v-6z" />
    </>
  ),
  layers: (
    <>
      <path d="m12 4 8 4.5-8 4.5-8-4.5z" />
      <path d="m4 13.5 8 4.5 8-4.5" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10.9 5.03" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07l1.22-1.22" />
    </>
  ),
  more: (
    <g fill="currentColor">
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </g>
  ),
  paperclip: <path d="M20 11.5 11.7 19.8a5 5 0 0 1-7.07-7.07l8.49-8.49a3.5 3.5 0 0 1 4.95 4.95l-8.49 8.49a2 2 0 0 1-2.83-2.83l7.78-7.78" />,
  plus: <path d="M12 5v14M5 12h14" />,
  reply: (
    <>
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h10a6 6 0 0 1 6 6" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4-4" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2M9 9.5h.01M15 9.5h.01" />
    </>
  ),
  star: <path d="m12 4 2.5 5.1 5.5.8-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.5-.8z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="m6 7 1 13h10l1-13M9 7V4h6v3" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8a6 6 0 0 1 3 5.2" />
    </>
  ),
  x: <path d="m6 6 12 12M18 6 6 18" />
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

/** `filled` marks something that's on: a starred channel, a saved message. */
export function Icon({ name, filled }: { name: IconName; filled?: boolean }) {
  return (
    <svg className={`icon${filled ? " filled" : ""}`} aria-hidden="true" viewBox="0 0 24 24">
      {PATHS[name]}
    </svg>
  );
}
