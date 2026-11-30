import './index.css';

import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  navigateTo,
  showLoginPrompt,
  showShareSheet,
  showToast,
} from '@devvit/web/client';
import type { InitResponse, SolveResponse } from '../shared/api';
import {
  FORGE_ENABLED,
  boardName,
  difficultyFor,
  stars,
  trace,
  type Mirror,
  type MirrorKind,
} from '../shared/glint';
import { Board } from './components/Board';
import { ResultCard } from './components/ResultCard';
import { ForgeView } from './components/ForgeView';
import {
  fetchInit,
  formatDate,
  formatTime,
  postFlair,
  postProgress,
  postShareComment,
  postSolve,
  store,
} from './lib/api';
import { isMuted, playChime, playTick, setMuted } from './lib/sound';

type Phase = 'playing' | 'result' | 'review';

const nextKind = (k: MirrorKind | undefined): MirrorKind | null =>
  k === undefined ? '/' : k === '/' ? '\\' : null;

const Help = ({ onClose }: { onClose: () => void }) => (
  <div
    className="fixed inset-0 z-20 grid place-items-center p-4 fade"
    style={{ background: 'rgba(31,27,22,0.45)' }}
    onClick={onClose}
  >
    <div
      className="sheet rise max-w-[360px] p-5 flex flex-col gap-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="text-lg font-extrabold">How to play</div>
      <ul
        className="flex flex-col gap-2 text-sm"
        style={{ color: 'var(--muted)' }}
      >
        <li>
          <b style={{ color: 'var(--text)' }}>Light every crystal.</b> The lamp
          on the edge fires one beam.
        </li>
        <li>
          <b style={{ color: 'var(--text)' }}>Tap a tile</b> to drop a mirror.
          Tap again to flip it, a third time to remove it.
        </li>
        <li>
          <b style={{ color: 'var(--text)' }}>Use as few mirrors as you can.</b>{' '}
          Par is the proven minimum. Dark tiles block light.
        </li>
        <li>
          <b style={{ color: 'var(--text)' }}>Lock it in</b> when you're happy.
          Your first locked answer is your score for the day.
        </li>
      </ul>
      <div className="text-xs" style={{ color: 'var(--faint)' }}>
        A new board every day at 00:00 UTC. Monday is gentle, Sunday is
        fiendish.
      </div>
      <button className="btn btn-primary self-center" onClick={onClose}>
        Got it
      </button>
    </div>
  </div>
);

export const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mirrors, setMirrors] = useState<Mirror[]>([]);
  const [phase, setPhase] = useState<Phase>('playing');
  const [solved, setSolved] = useState<SolveResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMutedState] = useState(isMuted);
  const [celebrate, setCelebrate] = useState(0);
  const [history, setHistory] = useState<Mirror[][]>([]);
  // timer only runs after the first tap of this visit and pauses while the tab is hidden
  const startedRef = useRef(false);
  const elapsedRef = useRef(0);
  const saveTimer = useRef<number | null>(null);

  const load = useCallback(() => {
    fetchInit(true)
      .then((data) => {
        setInit(data);
        // the feed card's "vote in the Forge" link asks us to open the Forge straight away
        if (store.get('mirrorsmith:openForge') === '1') {
          store.set('mirrorsmith:openForge', '0');
          setForgeOpen(true);
        }
        if (data.result) {
          setMirrors(data.result.solution);
          setPhase('result');
        } else {
          setMirrors(data.progress);
          const saved = Number(store.get(`glint:t:${data.date}`) ?? 0);
          if (saved > 0) {
            elapsedRef.current = saved;
            setElapsed(saved);
          }
        }
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'Could not load')
      );
  }, []);
  useEffect(load, [load]);

  const puzzle = useMemo(() => (init ? init.puzzle : null), [init]);
  const diff = useMemo(() => (init ? difficultyFor(init.date) : null), [init]);
  const tr = useMemo(
    () => (puzzle ? trace(puzzle, mirrors) : null),
    [puzzle, mirrors]
  );
  const allLit = !!puzzle && !!tr && tr.litCount === puzzle.crystals;

  // timer: accumulates only while playing, started, and visible
  useEffect(() => {
    if (phase !== 'playing' || !init) return;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      if (startedRef.current && document.visibilityState === 'visible') {
        elapsedRef.current += now - last;
        setElapsed(elapsedRef.current);
        store.set(`glint:t:${init.date}`, String(elapsedRef.current));
      }
      last = now;
    }, 500);
    return () => window.clearInterval(id);
  }, [phase, init]);

  const commit = useCallback(
    (next: Mirror[]) => {
      if (!puzzle) return;
      const wasLit = trace(puzzle, mirrors).litCount === puzzle.crystals;
      const nowTrace = trace(puzzle, next);
      if (!wasLit && nowTrace.litCount === puzzle.crystals) {
        setCelebrate((c) => c + 1);
        playChime(nowTrace.order.length);
      } else {
        playTick();
      }
      setHistory((h) => [...h.slice(-49), mirrors]);
      setMirrors(next);
      if (init?.username) {
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(
          () => void postProgress(next).catch(() => {}),
          900
        );
      }
    },
    [puzzle, mirrors, init]
  );

  const tap = useCallback(
    (x: number, y: number) => {
      if (phase !== 'playing') return;
      startedRef.current = true;
      const cur = mirrors.find((m) => m.x === x && m.y === y);
      const rest = mirrors.filter((m) => m !== cur);
      const k = nextKind(cur?.k);
      commit(k ? [...rest, { x, y, k }] : rest);
    },
    [phase, mirrors, commit]
  );

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setMirrors(prev);
    if (init?.username) void postProgress(prev).catch(() => {});
  };

  const lockIn = async () => {
    if (!init || !puzzle) return;
    if (!init.username) {
      showLoginPrompt();
      return;
    }
    setBusy('solve');
    try {
      const timeMs = Math.max(1000, elapsedRef.current);
      const res = await postSolve(mirrors, timeMs);
      setSolved(res);
      setInit({
        ...init,
        result: res.result,
        streak: res.streak,
        stats: res.stats,
        leaders: res.leaders,
      });
      setPhase('result');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(null);
    }
  };

  const shareText = () => {
    if (!init?.result || !puzzle) return '';
    const s = init.result.stars;
    return `${boardName(puzzle)} ${'★'.repeat(s)}${'☆'.repeat(3 - s)} — ${init.result.mirrors} mirrors (par ${puzzle.par}) in ${formatTime(init.result.timeMs)}`;
  };

  const runAction = async (
    name: string,
    fn: () => Promise<{ ok: boolean; message: string }>
  ): Promise<boolean> => {
    setBusy(name);
    try {
      const r = await fn();
      showToast(r.message);
      return r.ok;
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Something went wrong');
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (error) {
    return (
      <div className="h-full grid place-items-center p-6 text-center">
        <div className="flex flex-col gap-3 items-center">
          <div className="wordmark text-3xl">Mirrorsmith</div>
          <div style={{ color: 'var(--muted)' }}>
            The light flickered: {error}
          </div>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setError(null);
              load();
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!init || !puzzle || !tr || !diff) {
    return (
      <div className="h-full grid place-items-center">
        <div className="wordmark text-3xl beam-end">Mirrorsmith</div>
      </div>
    );
  }

  const over = mirrors.length - puzzle.par;
  const hint =
    mirrors.length === 0
      ? 'Tap a tile on the beam to bend the light'
      : tr.litCount === 0
        ? 'Steer the beam into the dashed crystals'
        : `${tr.litCount} of ${puzzle.crystals} lit — keep bending`;

  return (
    <div className="h-full flex flex-col items-center px-3 pt-3 pb-3 gap-2 max-w-[560px] mx-auto">
      {/* header */}
      <header className="w-full flex items-center justify-between gap-2">
        <div className="flex flex-col min-w-0">
          <span className="wordmark text-xl leading-tight">
            {init.kind === 'community'
              ? 'Community Mirrorsmith'
              : 'Mirrorsmith'}
          </span>
          <span className="text-xs truncate" style={{ color: 'var(--muted)' }}>
            {init.kind === 'community'
              ? `forged by u/${puzzle.author ?? '?'} · ${init.pick === 'solver' ? 'picked by the solver (no votes)' : init.pick === 'votes' ? 'top-voted' : formatDate(init.date)}`
              : `#${puzzle.number} · ${formatDate(init.date)} · ${diff.label}`}
            {!init.isToday && ' · archive'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {FORGE_ENABLED && (
            <button
              className="chip !text-[var(--beam)] !border-[var(--beam)]"
              aria-label="Open the Forge: build a board"
              onClick={() => setForgeOpen(true)}
            >
              ⚒ Forge
            </button>
          )}
          <button
            className="icon-btn"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            aria-pressed={muted}
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            className="icon-btn"
            aria-label="How to play"
            onClick={() => setHelp(true)}
          >
            ?
          </button>
        </div>
      </header>

      {/* hud */}
      <div className="w-full flex items-center justify-between gap-2 text-sm">
        <span className="chip" aria-live="polite">
          <span style={{ color: allLit ? 'var(--good)' : 'var(--crystal)' }}>
            ⬢
          </span>
          {tr.litCount}/{puzzle.crystals} lit
        </span>
        <span className="chip">
          <span style={{ color: 'var(--mirror)' }}>⟋</span>
          {mirrors.length} mirror{mirrors.length === 1 ? '' : 's'} · par{' '}
          {puzzle.par}
        </span>
        <span className="chip tabular-nums">
          ⏱{' '}
          {formatTime(
            phase === 'playing' ? elapsed : (init.result?.timeMs ?? elapsed)
          )}
        </span>
      </div>

      {/* board + footer, centred as one block */}
      <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-2">
        <div
          className="relative min-h-0 w-full flex items-center justify-center"
          style={{ flex: '0 1 auto', aspectRatio: '1 / 1', maxHeight: '100%' }}
        >
          <Board
            puzzle={puzzle}
            mirrors={mirrors}
            onTap={tap}
            interactive={phase === 'playing'}
            hintEnd={phase === 'playing' && !allLit && mirrors.length < 2}
            celebrateKey={allLit ? celebrate : 0}
            className="max-h-full max-w-full aspect-square h-full"
          />
          {phase === 'result' && init.result && (
            <div
              className="fixed inset-0 z-10 flex flex-col overflow-y-auto p-3 fade"
              style={{
                background: 'rgba(251,248,241,0.9)',
                alignItems: 'center',
                justifyContent: 'safe center',
              }}
            >
              <ResultCard
                puzzle={puzzle}
                result={init.result}
                streak={init.streak}
                stats={init.stats}
                leaders={init.leaders}
                username={init.username}
                isToday={init.isToday}
                busy={busy}
                commented={init.commented}
                onComment={() =>
                  void runAction('comment', postShareComment).then((ok) => {
                    if (ok)
                      setInit((cur) =>
                        cur ? { ...cur, commented: true } : cur
                      );
                  })
                }
                onFlair={() => void runAction('flair', postFlair)}
                onShare={() =>
                  void showShareSheet({
                    title: boardName(puzzle),
                    text: shareText(),
                  }).catch(() => {})
                }
                onViewBoard={() => setPhase('review')}
                {...(FORGE_ENABLED
                  ? { onForge: () => setForgeOpen(true) }
                  : {})}
                onComments={() => {
                  if (init.subredditName)
                    navigateTo(
                      `https://www.reddit.com/r/${init.subredditName}/comments/${init.postId.replace(/^t3_/, '')}/`
                    );
                }}
                {...(init.yesterdayPostId && init.subredditName
                  ? {
                      onYesterday: () =>
                        navigateTo(
                          `https://www.reddit.com/r/${init.subredditName}/comments/${init.yesterdayPostId!.replace(/^t3_/, '')}/`
                        ),
                    }
                  : {})}
              />
            </div>
          )}
        </div>

        {/* footer */}
        <footer className="w-full min-h-[3.25rem] flex items-center justify-center gap-2">
          {phase === 'playing' && !allLit && (
            <>
              <span
                className="text-sm text-center flex-1"
                style={{ color: 'var(--muted)' }}
              >
                {hint}
              </span>
              {history.length > 0 && (
                <button className="btn btn-ghost" onClick={undo}>
                  Undo
                </button>
              )}
              {mirrors.length > 0 && (
                <button className="btn btn-ghost" onClick={() => commit([])}>
                  Clear
                </button>
              )}
            </>
          )}
          {phase === 'playing' && allLit && (
            <div className="flex items-center gap-3 rise">
              <div className="text-sm leading-tight">
                <div
                  className="font-extrabold"
                  style={{ color: 'var(--good)' }}
                >
                  All lit with {mirrors.length}!{' '}
                  {'★'.repeat(stars(mirrors.length, puzzle.par))}
                </div>
                <div style={{ color: 'var(--muted)' }}>
                  {over > 0
                    ? `Par is ${puzzle.par}. Trim more, or…`
                    : over === 0
                      ? 'That matches par.'
                      : 'Under par?! Lock it in!'}
                </div>
              </div>
              {history.length > 0 && (
                <button className="btn btn-ghost" onClick={undo}>
                  Undo
                </button>
              )}
              <button
                className="btn btn-primary"
                onClick={() => void lockIn()}
                disabled={busy !== null}
              >
                {busy === 'solve'
                  ? 'Saving…'
                  : init.username
                    ? 'Lock it in'
                    : 'Log in to lock in'}
              </button>
            </div>
          )}
          {phase === 'review' && (
            <button
              className="btn btn-ghost"
              onClick={() => setPhase('result')}
            >
              Back to results
            </button>
          )}
          {phase === 'result' && solved && !solved.firstSolve && (
            <span className="text-xs" style={{ color: 'var(--faint)' }}>
              Your first locked answer is the one that counts.
            </span>
          )}
        </footer>
      </div>

      {forgeOpen && (
        <ForgeView
          loggedIn={!!init.username}
          onClose={() => setForgeOpen(false)}
        />
      )}
      {help && (
        <Help
          onClose={() => {
            setHelp(false);
          }}
        />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
