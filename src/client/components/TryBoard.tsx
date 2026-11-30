import { useMemo, useState } from 'react';
import {
  trace,
  type Mirror,
  type MirrorKind,
  type Puzzle,
} from '../../shared/glint';
import { Board } from './Board';

const nextKind = (k: MirrorKind | undefined): MirrorKind | null =>
  k === undefined ? '/' : k === '/' ? '\\' : null;

type Props = {
  puzzle: Puzzle;
  title: string;
  onClose: () => void;
  onSolved?: () => void;
  /** shown once solved: vote for the board you just tried */
  onVote?: () => void;
};

/** Play a board without saving anything: used to try Forge boards before voting or submitting. */
export const TryBoard = ({
  puzzle,
  title,
  onClose,
  onSolved,
  onVote,
}: Props) => {
  const [mirrors, setMirrors] = useState<Mirror[]>([]);
  const tr = useMemo(() => trace(puzzle, mirrors), [puzzle, mirrors]);
  const solved = tr.litCount === puzzle.crystals;

  const tap = (x: number, y: number) => {
    const cur = mirrors.find((m) => m.x === x && m.y === y);
    const rest = mirrors.filter((m) => m !== cur);
    const k = nextKind(cur?.k);
    const next = k ? [...rest, { x, y, k }] : rest;
    setMirrors(next);
    if (trace(puzzle, next).litCount === puzzle.crystals) onSolved?.();
  };

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 p-3 fade"
      style={{ background: 'rgba(244,238,225,0.97)' }}
      role="dialog"
      aria-label={title}
    >
      <div className="w-full max-w-[420px] flex items-center justify-between">
        <div>
          <div className="font-extrabold">{title}</div>
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            Practice only, nothing is saved · par {puzzle.par}
          </div>
        </div>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="w-full max-w-[420px] aspect-square">
        <Board
          puzzle={puzzle}
          mirrors={mirrors}
          onTap={tap}
          className="w-full h-full"
        />
      </div>
      <div
        className="text-sm text-center min-h-[1.5rem]"
        aria-live="polite"
        style={{ color: solved ? 'var(--good)' : 'var(--muted)' }}
      >
        {solved
          ? `Solved with ${mirrors.length} mirror${mirrors.length === 1 ? '' : 's'} (par ${puzzle.par})`
          : `${tr.litCount}/${puzzle.crystals} lit · ${mirrors.length} mirror${mirrors.length === 1 ? '' : 's'}`}
      </div>
      <div className="flex gap-2">
        {mirrors.length > 0 && (
          <button className="btn btn-ghost" onClick={() => setMirrors([])}>
            Clear
          </button>
        )}
        {solved && onVote && (
          <button
            className="btn btn-primary"
            onClick={() => {
              onVote();
              onClose();
            }}
          >
            Vote for this board
          </button>
        )}
        <button
          className={`btn ${solved && onVote ? 'btn-ghost' : 'btn-primary'}`}
          onClick={onClose}
        >
          {solved ? 'Done' : 'Back'}
        </button>
      </div>
    </div>
  );
};
