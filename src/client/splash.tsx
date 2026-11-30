import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import {
  difficultyFor,
  generatePuzzle,
  isDate,
  todayUTC,
} from '../shared/glint';
import { Board } from './components/Board';
import { fetchInit, formatDate } from './lib/api';

const readPostDate = (): unknown => {
  try {
    return context?.postData?.date;
  } catch {
    return undefined;
  }
};

export const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  useEffect(() => {
    fetchInit()
      .then(setInit)
      .catch(() => {});
  }, []);

  // Render the board immediately from postData; stats arrive a moment later.
  const postDate = readPostDate();
  const date = init?.date ?? (isDate(postDate) ? postDate : todayUTC());
  const puzzle = useMemo(() => generatePuzzle(date), [date]);
  const diff = difficultyFor(date);
  const solvedMine = !!init?.result;

  return (
    <div className="h-full flex items-center justify-center gap-4 px-4 py-3">
      <div className="h-full max-h-[260px] aspect-square shrink-0 hidden min-[380px]:block">
        <Board
          puzzle={puzzle}
          mirrors={init?.result?.solution ?? []}
          interactive={false}
          showBeam
          className="h-full w-full"
        />
      </div>
      <div className="flex flex-col gap-2 min-w-0 max-w-[260px]">
        <div>
          <div className="wordmark text-4xl leading-none">Glint</div>
          <div className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
            #{puzzle.number} · {formatDate(date)} · {diff.label}
          </div>
        </div>
        <div className="text-sm" style={{ color: 'var(--text)' }}>
          Bend one beam of light to wake every crystal. Par:{' '}
          <b>{puzzle.par} mirrors</b>.
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">
            {init ? `${init.stats.solvers} solved` : '…'}
          </span>
          {init && init.stats.solvers > 0 && (
            <span className="chip">{init.stats.atPar} at par</span>
          )}
          {init && init.streak.current > 0 && (
            <span className="chip">streak {init.streak.current}</span>
          )}
        </div>
        <button
          className="btn btn-primary self-start mt-1"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          {solvedMine ? 'See results' : 'Play today’s Glint'}
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
