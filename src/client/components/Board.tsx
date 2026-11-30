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
        <pattern
          id="hatch"
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="14" height="14" fill="var(--wall)" />
          <line x1="0" y1="0" x2="0" y2="14" stroke="#4a443b" strokeWidth="3" />
        </pattern>
      </defs>

      <rect
        x={M - 10}
        y={M - 10}
        width={n * C + 20}
        height={n * C + 20}
        rx={26}
        fill="var(--panel)"
        stroke="var(--line)"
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
                stroke="var(--wall-edge)"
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
            strokeWidth={24}
            strokeOpacity={0.16}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="beam-draw"
          />
          <polyline
            points={beamPoints}
            fill="none"
            stroke="var(--beam)"
            strokeWidth={10}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="beam-draw"
          />
          <polyline
            points={beamPoints}
            fill="none"
            stroke="var(--beam-core)"
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="beam-draw"
          />
          {shimmer && (
            <polyline
              points={beamPoints}
              fill="none"
              stroke="var(--beam-core)"
              strokeWidth={8}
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
                points={hexPoints(cx, cy, 35)}
                fill="none"
                stroke="var(--crystal-lit)"
                strokeWidth={2}
                opacity={0.5}
              />
            )}
            <polygon
              points={hexPoints(cx, cy, 27)}
              fill={lit ? 'var(--crystal-lit)' : 'var(--panel)'}
              stroke={lit ? 'var(--crystal-lit)' : 'var(--crystal)'}
              strokeWidth={4}
              strokeDasharray={lit ? undefined : '7 6'}
              className={lit ? 'crystal-lit' : undefined}
            />
            {lit && (
              <path
                d={`M${cx - 8} ${cy - 10} L${cx} ${cy - 20} L${cx + 8} ${cy - 10}`}
                stroke="var(--panel)"
                strokeWidth={3.5}
                fill="none"
                strokeLinecap="round"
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
                stroke="var(--crystal-lit)"
                strokeWidth={4}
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
                    stroke={k % 2 ? 'var(--beam)' : 'var(--crystal)'}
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
              stroke="#1f1b16"
              strokeOpacity={0.18}
              strokeWidth={14}
              strokeLinecap="round"
              transform="translate(0 3)"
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
              stroke="#b9c2c9"
              strokeWidth={3}
              strokeLinecap="round"
              transform="translate(-2 -2)"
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
        <circle r={24} fill="var(--beam)" opacity={0.15} />
        <rect
          x={-20}
          y={-17}
          width={30}
          height={34}
          rx={9}
          fill="var(--text)"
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
              fill="rgba(179,55,15,0.12)"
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
