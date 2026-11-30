import { useMemo } from 'react';
import {
  lampSlots,
  mirrorMap,
  trace,
  type Dir,
  type Mirror,
  type Puzzle,
} from '../../shared/glint';

const C = 100; // cell size in svg units
const M = 46; // margin for the emitter

type Props = {
  puzzle: Puzzle;
  mirrors: Mirror[];
  onTap?: (x: number, y: number) => void;
  interactive?: boolean;
  showBeam?: boolean;
  hintEnd?: boolean;
  /** a bright pulse that keeps running along the beam (feed preview) */
  shimmer?: boolean;
  /** bump to replay the solve celebration (crystals burst in beam order); 0 = off */
  celebrateKey?: number;
  /** Forge editor: every tile is tappable */
  onEdit?: (x: number, y: number) => void;
  /** Forge editor: show lamp slots on the edges */
  onLamp?: (slot: { x: number; y: number; dir: Dir }) => void;
  className?: string;
};

const hexPoints = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

export const Board = ({
  puzzle,
  mirrors,
  onTap,
  interactive = true,
  showBeam = true,
  hintEnd,
  shimmer,
  celebrateKey = 0,
  onEdit,
  onLamp,
  className,
}: Props) => {
  const n = puzzle.size;
  const span = n * C + M * 2;
  const result = useMemo(() => trace(puzzle, mirrors), [puzzle, mirrors]);
  const mm = useMemo(() => mirrorMap(n, mirrors), [n, mirrors]);
  const pt = (v: number) => M + (v + 0.5) * C;

  const beamPoints = useMemo(() => {
    const s = result.segments;
    if (!s.length) return '';
    const pts = [`${pt(s[0]!.x1)},${pt(s[0]!.y1)}`];
    for (const seg of s) pts.push(`${pt(seg.x2)},${pt(seg.y2)}`);
    return pts.join(' ');
  }, [result]);
  const last = result.segments[result.segments.length - 1];
  const beamKey = mirrors.map((m) => `${m.x}${m.y}${m.k}`).join('|');

  const e = puzzle.emitter;
  const ex = pt(e.x) - [1, 0, -1, 0][e.dir]! * (C / 2 + 14);
  const ey = pt(e.y) - [0, 1, 0, -1][e.dir]! * (C / 2 + 14);
  const angle = [0, 90, 180, 270][e.dir]!;

  return (
    <svg
      viewBox={`0 0 ${span} ${span}`}
      className={className}
      role="img"
      aria-label={`Mirrorsmith board, ${result.litCount} of ${puzzle.crystals} crystals lit, ${mirrors.length} mirrors placed`}
      style={{
        touchAction: 'manipulation',
        userSelect: 'none',
        display: 'block',
      }}
    >
      <defs>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <linearGradient id="crystalFill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e9fbff" />
          <stop offset="0.5" stopColor="#7be3ff" />
          <stop offset="1" stopColor="#3a7bd5" />
        </linearGradient>
        <pattern
          id="hatch"
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="14" height="14" fill="#0a0c1c" />
          <line x1="0" y1="0" x2="0" y2="14" stroke="#1a1e3d" strokeWidth="5" />
        </pattern>
      </defs>

      <rect
        x={M - 10}
        y={M - 10}
        width={n * C + 20}
        height={n * C + 20}
        rx={26}
        fill="#0e1230"
        stroke="#262c63"
        strokeWidth={2}
      />

      {puzzle.tiles.map((t, i) => {
        const x = i % n;
        const y = Math.floor(i / n);
        const px = M + x * C;
        const py = M + y * C;
        const edit = onEdit
          ? (ev: { preventDefault: () => void }) => {
              ev.preventDefault();
              onEdit(x, y);
            }
          : undefined;
        if (t === 'wall') {
          return (
            <g
              key={i}
              onPointerDown={edit}
              className={onEdit ? 'cell' : undefined}
            >
              <rect
                x={px + 5}
                y={py + 5}
                width={C - 10}
                height={C - 10}
                rx={14}
                fill="url(#hatch)"
                stroke="#2c3268"
                strokeWidth={2}
              />
            </g>
          );
        }
        const empty = t === 'empty';
        return (
          <rect
            key={i}
            className={(empty && interactive) || onEdit ? 'cell' : undefined}
            x={px + 5}
            y={py + 5}
            width={C - 10}
            height={C - 10}
            rx={14}
            fill="var(--tile)"
            onPointerDown={
              edit ??
              (empty && interactive && onTap
                ? (ev) => {
                    ev.preventDefault();
                    onTap(x, y);
                  }
                : undefined)
            }
          />
        );
      })}

      {/* beam (under crystals, over tiles) */}
      {showBeam && beamPoints && (
        <g key={beamKey} pointerEvents="none">
          <polyline
            points={beamPoints}
            fill="none"
            stroke="var(--beam)"
            strokeWidth={26}
            strokeOpacity={0.45}
            strokeLinejoin="round"
            strokeLinecap="round"
            filter="url(#glow)"
            pathLength={1}
            className="beam-draw"
          />
          <polyline
            points={beamPoints}
            fill="none"
            stroke="var(--beam)"
            strokeWidth={11}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="beam-draw"
          />
          <polyline
            points={beamPoints}
            fill="none"
            stroke="var(--beam-core)"
            strokeWidth={4}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="beam-draw"
          />
          {shimmer && (
            <polyline
              points={beamPoints}
              fill="none"
              stroke="#ffffff"
              strokeWidth={9}
              strokeLinejoin="round"
              strokeLinecap="round"
              pathLength={1}
              className="beam-flow"
            />
          )}
        </g>
      )}
      {showBeam && hintEnd && last && (
        <circle
          cx={pt(last.x2)}
          cy={pt(last.y2)}
          r={16}
          fill="var(--beam)"
          className="beam-end"
          pointerEvents="none"
        />
      )}

      {/* crystals */}
      {puzzle.tiles.map((t, i) => {
        if (t !== 'crystal') return null;
        const cx = pt(i % n);
        const cy = pt(Math.floor(i / n));
        const lit = showBeam && result.lit[i];
        return (
          <g key={`c${i}`} pointerEvents="none">
            {lit && (
              <polygon
                points={hexPoints(cx, cy, 34)}
                fill="#7be3ff"
                opacity={0.55}
                filter="url(#glow)"
              />
            )}
            <polygon
              points={hexPoints(cx, cy, 27)}
              fill={lit ? 'url(#crystalFill)' : 'rgba(123,227,255,0.06)'}
              stroke={lit ? '#e9fbff' : 'var(--crystal)'}
              strokeWidth={lit ? 4 : 4}
              strokeDasharray={lit ? undefined : '7 6'}
              className={lit ? 'crystal-lit' : undefined}
            />
            {lit && (
              <path
                d={`M${cx - 8} ${cy - 10} L${cx} ${cy - 20} L${cx + 8} ${cy - 10}`}
                stroke="#fff"
                strokeWidth={3}
                fill="none"
                strokeLinecap="round"
                opacity={0.85}
              />
            )}
          </g>
        );
      })}

      {/* solve celebration */}
      {celebrateKey > 0 &&
        result.order.map((i, j) => {
          const cx = pt(i % n);
          const cy = pt(Math.floor(i / n));
          return (
            <g
              key={`b${i}-${celebrateKey}`}
              pointerEvents="none"
              style={{ animationDelay: `${j * 0.14}s` }}
              className="burst"
            >
              <circle
                cx={cx}
                cy={cy}
                r={30}
                fill="none"
                stroke="#e9fbff"
                strokeWidth={5}
                className="burst-ring"
                style={{ animationDelay: `${j * 0.14}s` }}
              />
              {Array.from({ length: 8 }, (_, k) => {
                const a = (Math.PI / 4) * k;
                return (
                  <line
                    key={k}
                    x1={cx + Math.cos(a) * 30}
                    y1={cy + Math.sin(a) * 30}
                    x2={cx + Math.cos(a) * 52}
                    y2={cy + Math.sin(a) * 52}
                    stroke={k % 2 ? 'var(--beam)' : '#b8f3ff'}
                    strokeWidth={5}
                    strokeLinecap="round"
                    className="burst-ray"
                    style={{
                      animationDelay: `${j * 0.14}s`,
                      transformOrigin: `${cx}px ${cy}px`,
                    }}
                  />
                );
              })}
            </g>
          );
        })}

      {/* mirrors */}
      {mm.map((k, i) => {
        if (!k) return null;
        const px = M + (i % n) * C;
        const py = M + Math.floor(i / n) * C;
        const a = 20;
        const [x1, y1, x2, y2] =
          k === '/'
            ? [px + a, py + C - a, px + C - a, py + a]
            : [px + a, py + a, px + C - a, py + C - a];
        return (
          <g key={`m${i}${k}`} className="pop" pointerEvents="none">
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#000"
              strokeOpacity={0.35}
              strokeWidth={16}
              strokeLinecap="round"
              transform="translate(0 4)"
            />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--mirror)"
              strokeWidth={12}
              strokeLinecap="round"
            />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#ffffff"
              strokeWidth={3}
              strokeLinecap="round"
              transform="translate(-3 -3)"
              opacity={0.9}
            />
          </g>
        );
      })}

      {/* emitter */}
      <g
        transform={`translate(${ex} ${ey}) rotate(${angle})`}
        pointerEvents="none"
      >
        <circle r={26} fill="var(--beam)" opacity={0.35} filter="url(#soft)" />
        <rect
          x={-20}
          y={-17}
          width={30}
          height={34}
          rx={9}
          fill="#2a2f66"
          stroke="var(--beam)"
          strokeWidth={3}
        />
        <path d="M2 -9 L16 0 L2 9 Z" fill="var(--beam)" />
      </g>

      {/* Forge: lamp slots around the edge */}
      {onLamp &&
        lampSlots(n).map((sl) => {
          if (sl.x === e.x && sl.y === e.y && sl.dir === e.dir) return null;
          const sx = pt(sl.x) - [1, 0, -1, 0][sl.dir]! * (C / 2 + 14);
          const sy = pt(sl.y) - [0, 1, 0, -1][sl.dir]! * (C / 2 + 14);
          return (
            <circle
              key={`l${sl.x}-${sl.y}-${sl.dir}`}
              cx={sx}
              cy={sy}
              r={15}
              fill="rgba(255,199,90,0.18)"
              stroke="var(--beam)"
              strokeOpacity={0.6}
              strokeWidth={2}
              className="cell"
              onPointerDown={(ev) => {
                ev.preventDefault();
                onLamp(sl);
              }}
            />
          );
        })}
    </svg>
  );
};
