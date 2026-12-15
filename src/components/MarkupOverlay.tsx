import type { Mark } from "../lib/markup";
import { arrowPath, strokePath } from "../lib/markup.js";

// Draws markup over an image, in the image's own pixel coordinates, so it
// lines up at any size. `fit` matches how the image is shown (contain or cover).

const INK = "#151719"; // brand-ignore: markup text outline and pin numbers, as in Snapback

export function pinSize(m: Mark): number {
  return Math.max(10, m.s * 3.5);
}

export function MarkView({ m }: { m: Mark }) {
  const [x, y] = m.p;
  switch (m.t) {
    case "pen":
      return <path d={strokePath(m.p)} stroke={m.c} strokeWidth={m.s} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
    case "highlight":
      return <path d={strokePath(m.p)} stroke={m.c} strokeWidth={m.s * 5} strokeOpacity={0.32} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
    case "arrow":
      return <path d={arrowPath(m.p, m.s)} stroke={m.c} strokeWidth={m.s} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
    case "box": {
      const [x2, y2] = m.p.slice(-2);
      return <rect x={Math.min(x, x2)} y={Math.min(y, y2)} width={Math.abs(x2 - x)} height={Math.abs(y2 - y)} stroke={m.c} strokeWidth={m.s} fill="none" strokeLinejoin="round" />;
    }
    case "text":
      return (
        <text x={x} y={y} fontSize={m.s} fontWeight={600} fill={m.c} stroke={INK} strokeWidth={Math.max(2, m.s / 9)} paintOrder="stroke" dominantBaseline="hanging" fontFamily="system-ui, sans-serif">
          {m.text}
        </text>
      );
    case "pin": {
      const r = pinSize(m);
      return (
        <g>
          <rect x={x - r} y={y - r} width={r * 2} height={r * 2} fill={m.c} />
          <text x={x} y={y + 1} fontSize={r} fontWeight={600} fill={INK} textAnchor="middle" dominantBaseline="central" fontFamily="system-ui, sans-serif">
            {m.n}
          </text>
        </g>
      );
    }
  }
}

export function MarkupOverlay({ marks, width, height, fit = "contain" }: { marks: Mark[]; width: number; height: number; fit?: "contain" | "cover" }) {
  return (
    <svg className="markup-overlay" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={fit === "cover" ? "xMidYMid slice" : "xMidYMid meet"} aria-hidden>
      {marks.map((m, i) => (
        <MarkView key={i} m={m} />
      ))}
    </svg>
  );
}
