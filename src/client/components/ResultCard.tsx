import { useEffect, useState } from 'react';
import type { DayStats, LeaderRow, MyResult, Streak } from '../../shared/api';
import { boardName, type Puzzle } from '../../shared/glint';
import { formatTime } from '../lib/api';

type Props = {
  puzzle: Puzzle;
  result: MyResult;
  streak: Streak;
  stats: DayStats;
  leaders: LeaderRow[];
  username: string | null;
  isToday: boolean;
  busy: string | null;
  commented: boolean;
  onComment: () => void;
  onFlair: () => void;
  onShare: () => void;
  onViewBoard: () => void;
  onComments: () => void;
  onYesterday?: () => void;
  onForge?: () => void;
};

const untilNextUTC = () => {
  const now = new Date();
  const next = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  );
  return next - now.getTime();
};

const Countdown = () => {
  const [ms, setMs] = useState(untilNextUTC);
  useEffect(() => {
    const id = window.setInterval(() => setMs(untilNextUTC()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.floor(ms / 1000);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return (
    <span className="tabular-nums">
      {hh}:{mm}:{ss}
    </span>
  );
};

export const ResultCard = (p: Props) => {
  const [tab, setTab] = useState<'spread' | 'top'>('spread');
  const delta = p.result.mirrors - p.puzzle.par;
  const verdict =
    delta < 0
      ? `${-delta} under par — brilliant!`
      : delta === 0
        ? 'Right on par'
        : `${delta} over par`;
  const keys = Object.keys(p.stats.distribution)
    .map(Number)
    .sort((a, b) => a - b);
  const max = Math.max(1, ...Object.values(p.stats.distribution));
  const parPct = p.stats.solvers
    ? Math.round((p.stats.atPar / p.stats.solvers) * 100)
    : 0;

  return (
    <div
      className="sheet rise w-full max-w-[420px] p-5 flex flex-col gap-4"
      role="dialog"
      aria-label="Your result"
    >
      <div className="flex flex-col items-center gap-1 text-center">
        <div
          className="text-3xl tracking-[0.2em]"
          aria-label={`${p.result.stars} of 3 stars`}
        >
          {[1, 2, 3].map((i) => (
            <span
              key={i}
              style={{
                color: i <= p.result.stars ? 'var(--beam)' : 'var(--line)',
              }}
            >
              ★
            </span>
          ))}
        </div>
        <div className="text-xl font-extrabold">{verdict}</div>
        <div className="text-sm" style={{ color: 'var(--muted)' }}>
          {boardName(p.puzzle)} · {p.result.mirrors} mirrors (par {p.puzzle.par}
          ) · {formatTime(p.result.timeMs)}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat
          label="Rank"
          value={p.result.rank ? `#${p.result.rank}` : '—'}
          sub={`of ${p.stats.solvers}`}
        />
        <Stat
          label="Streak"
          value={String(p.streak.current)}
          sub={`best ${p.streak.best}`}
        />
        <Stat label="At par" value={`${parPct}%`} sub="of solvers" />
      </div>

      <div>
        <div className="flex gap-2 mb-2" role="tablist">
          <button
            className={`chip ${tab === 'spread' ? '!text-[var(--text)] !border-[var(--beam)]' : ''}`}
            onClick={() => setTab('spread')}
            role="tab"
            aria-selected={tab === 'spread'}
          >
            How everyone did
          </button>
          <button
            className={`chip ${tab === 'top' ? '!text-[var(--text)] !border-[var(--beam)]' : ''}`}
            onClick={() => setTab('top')}
            role="tab"
            aria-selected={tab === 'top'}
          >
            Top 10
          </button>
        </div>
        {tab === 'spread' ? (
          <div className="flex flex-col gap-1.5">
            {keys.map((k) => {
              const v = p.stats.distribution[String(k)] ?? 0;
              const me = k === p.result.mirrors;
              return (
                <div key={k} className="flex items-center gap-2 text-xs">
                  <span
                    className="w-16 shrink-0 font-bold"
                    style={{
                      color: k <= p.puzzle.par ? 'var(--good)' : 'var(--muted)',
                    }}
                  >
                    {k} mirror{k === 1 ? '' : 's'}
                  </span>
                  <div
                    className={`bar ${me ? 'bar-me' : ''}`}
                    style={{ width: `${Math.max(8, (v / max) * 100)}%` }}
                  >
                    {v}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <ol className="flex flex-col gap-1 text-sm">
            {p.leaders.map((r) => (
              <li
                key={r.username}
                className="flex items-center justify-between rounded-lg px-2 py-1"
                style={{
                  background:
                    r.username === p.username
                      ? 'rgba(255,181,71,0.15)'
                      : 'transparent',
                }}
              >
                <span className="flex gap-2 min-w-0">
                  <span
                    className="w-6 text-right font-bold"
                    style={{ color: 'var(--faint)' }}
                  >
                    {r.rank}
                  </span>
                  <span className="truncate">u/{r.username}</span>
                </span>
                <span
                  className="tabular-nums"
                  style={{ color: 'var(--muted)' }}
                >
                  {r.mirrors}✦ · {formatTime(r.timeMs)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* one primary action, one secondary row, the rest as quiet links */}
      <div className="flex flex-col items-center gap-2">
        {p.commented ? (
          <button className="btn btn-primary" onClick={p.onComments}>
            Posted ✓ · See everyone&apos;s routes
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={p.onComment}
            disabled={p.busy !== null}
          >
            {p.busy === 'comment'
              ? 'Posting…'
              : 'Post my result + hidden route'}
          </button>
        )}
        <div className="flex gap-2">
          <button className="btn btn-ghost" onClick={p.onShare}>
            Share
          </button>
          {!p.commented && (
            <button className="btn btn-ghost" onClick={p.onComments}>
              See routes
            </button>
          )}
          {p.onForge && (
            <button className="btn btn-ghost" onClick={p.onForge}>
              ⚒ Forge
            </button>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
          <button className="link" onClick={p.onViewBoard}>
            View my board
          </button>
          {p.onYesterday && (
            <button className="link" onClick={p.onYesterday}>
              Yesterday&apos;s puzzle
            </button>
          )}
          {p.isToday && p.streak.current > 0 && (
            <button
              className="link"
              onClick={p.onFlair}
              disabled={p.busy !== null}
            >
              {p.busy === 'flair' ? 'Saving…' : 'Wear streak as flair'}
            </button>
          )}
        </div>
      </div>

      <div className="text-center text-xs" style={{ color: 'var(--faint)' }}>
        Next Mirrorsmith in <Countdown /> · see how others did in the comments
      </div>
    </div>
  );
};

const Stat = ({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) => (
  <div
    className="rounded-xl py-2"
    style={{ background: 'var(--ink-2)', border: '1px solid var(--line)' }}
  >
    <div
      className="text-[0.65rem] uppercase tracking-widest font-bold"
      style={{ color: 'var(--faint)' }}
    >
      {label}
    </div>
    <div className="text-xl font-extrabold tabular-nums">{value}</div>
    <div className="text-[0.7rem]" style={{ color: 'var(--muted)' }}>
      {sub}
    </div>
  </div>
);
