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

  const mine = init?.result ?? null;
  const solvers = init?.stats.solvers ?? 0;
  const parPct =
    solvers && init ? Math.round((init.stats.atPar / solvers) * 100) : 0;
  const status = !init
    ? '…'
    : mine
      ? `${'★'.repeat(mine.stars)}${'☆'.repeat(3 - mine.stars)} ${mine.mirrors} mirrors${mine.rank ? ` · #${mine.rank} of ${solvers}` : ''}`
      : solvers === 0
        ? 'Nobody has lit it yet today. Be first.'
        : `${solvers} solved · only ${parPct}% hit par`;

  return (
    <div className="h-full flex items-center justify-center gap-3 px-3 py-3">
      <div className="w-[42%] max-w-[260px] max-h-full aspect-square shrink-0">
        <Board
          puzzle={puzzle}
          mirrors={mine?.solution ?? []}
          interactive={false}
          showBeam
          shimmer={!mine}
          className="h-full w-full"
        />
      </div>
      <div className="flex flex-col gap-1.5 min-w-0 max-w-[260px]">
        <div>
          <div className="wordmark text-3xl sm:text-4xl leading-none">
            Glint
          </div>
          <div
            className="text-xs sm:text-sm mt-1"
            style={{ color: 'var(--muted)' }}
          >
            #{puzzle.number} · {formatDate(date)} · {diff.label}
          </div>
        </div>
        <div className="text-xs sm:text-sm" style={{ color: 'var(--text)' }}>
          Bend one beam to wake every crystal. Par: <b>{puzzle.par} mirrors</b>.
        </div>
        <div
          className="text-xs font-bold"
          style={{ color: mine ? 'var(--beam)' : 'var(--crystal)' }}
        >
          {status}
        </div>
        {init && init.streak.current > 0 && (
          <span className="chip self-start">streak {init.streak.current}</span>
        )}
        <button
          className="btn btn-primary self-start mt-1"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          {mine ? 'See results' : 'Play'}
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
