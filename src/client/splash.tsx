import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import {
  FORGE_ENABLED,
  difficultyFor,
  generatePuzzle,
  isDate,
  todayUTC,
} from '../shared/glint';
import { Board } from './components/Board';
import { fetchInit, formatDate, store } from './lib/api';

const readPostData = (): { date?: unknown; forgeId?: unknown } => {
  try {
    return context?.postData ?? {};
  } catch {
    return {};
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
  const pd = readPostData();
  const date = init?.date ?? (isDate(pd.date) ? pd.date : todayUTC());
  const isCommunity = init
    ? init.kind === 'community'
    : typeof pd.forgeId === 'number';
  // daily boards can render instantly from the date; community boards wait for the server
  const generated = useMemo(() => generatePuzzle(date), [date]);
  const puzzle = init?.puzzle ?? (isCommunity ? null : generated);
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
    <div className="splash h-full flex items-center justify-center gap-3 px-3 py-3">
      <div className="splash-board w-[42%] max-w-[260px] max-h-full aspect-square shrink-0">
        {puzzle ? (
          <Board
            puzzle={puzzle}
            mirrors={mine?.solution ?? []}
            interactive={false}
            showBeam
            shimmer={!mine}
            className="h-full w-full"
          />
        ) : (
          <div
            className="h-full w-full rounded-2xl"
            style={{ background: 'var(--panel)' }}
          />
        )}
      </div>
      <div className="flex flex-col gap-1.5 min-w-0 max-w-[260px]">
        <div>
          <div className="wordmark text-2xl sm:text-4xl leading-none">
            Mirrorsmith
          </div>
          {isCommunity && (
            <div
              className="text-[0.65rem] uppercase tracking-widest font-bold mt-1"
              style={{ color: 'var(--beam)' }}
            >
              Community board
            </div>
          )}
          <div
            className="text-xs sm:text-sm mt-1"
            style={{ color: 'var(--muted)' }}
          >
            {isCommunity
              ? `forged by u/${puzzle?.author ?? '…'} · ${init?.pick === 'solver' ? 'picked by the solver (no votes)' : init?.pick === 'votes' ? 'top-voted' : formatDate(date)}`
              : `#${generated.number} · ${formatDate(date)} · ${diff.label}`}
          </div>
        </div>
        <div className="text-xs sm:text-sm" style={{ color: 'var(--text)' }}>
          Bend one beam to wake every crystal. Par:{' '}
          <b>{puzzle ? `${puzzle.par} mirrors` : '…'}</b>.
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
        {FORGE_ENABLED && init && (
          <button
            className="link self-start !text-xs !text-[var(--beam)]"
            onClick={(e) => {
              store.set('mirrorsmith:openForge', '1');
              requestExpandedMode(e.nativeEvent, 'game');
            }}
          >
            ⚒{' '}
            {init.forgeCount === 0
              ? 'Forge tomorrow’s board'
              : `${init.forgeCount} board${init.forgeCount === 1 ? '' : 's'} forged today · vote`}
          </button>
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
