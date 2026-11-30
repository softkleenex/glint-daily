import { useCallback, useEffect, useMemo, useState } from 'react';
import { showLoginPrompt, showToast } from '@devvit/web/client';
import type { ForgeResponse } from '../../shared/api';
import {
  FORGE_RULES,
  FORGE_SIZE,
  checkForge,
  type ForgeDraft,
  type Puzzle,
  type Tile,
} from '../../shared/glint';
import { fetchForge, postForgeSubmit, postForgeVote, store } from '../lib/api';
import { Board } from './Board';
import { TryBoard } from './TryBoard';

type Tool = 'crystal' | 'wall' | 'lamp';
const n = FORGE_SIZE;
const DRAFT_KEY = 'mirrorsmith:forgeDraft';

const blankDraft = (): ForgeDraft => ({
  tiles: new Array<Tile>(n * n).fill('empty'),
  emitter: { x: 0, y: 0, dir: 0 },
});

const loadDraft = (): ForgeDraft => {
  try {
    const raw = store.get(DRAFT_KEY);
    if (!raw) return blankDraft();
    const d = JSON.parse(raw) as ForgeDraft;
    return Array.isArray(d.tiles) && d.tiles.length === n * n
      ? d
      : blankDraft();
  } catch {
    return blankDraft();
  }
};

const asPuzzle = (d: ForgeDraft): Puzzle => ({
  date: '',
  number: 0,
  size: n,
  tiles: d.tiles,
  emitter: d.emitter,
  par: 0,
  crystals: d.tiles.filter((t) => t === 'crystal').length,
});

type Props = { onClose: () => void; loggedIn: boolean };

export const ForgeView = ({ onClose, loggedIn }: Props) => {
  const [tab, setTab] = useState<'build' | 'vote'>('build');
  const [draft, setDraft] = useState<ForgeDraft>(loadDraft);
  const [tool, setTool] = useState<Tool>('crystal');
  const [data, setData] = useState<ForgeResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [trying, setTrying] = useState<{
    puzzle: Puzzle;
    title: string;
    voteId?: number;
  } | null>(null);

  const refresh = useCallback(() => {
    fetchForge()
      .then(setData)
      .catch(() => showToast('Could not load the Forge'));
  }, []);
  useEffect(refresh, [refresh]);

  const check = useMemo(() => checkForge(draft, ''), [draft]);
  const preview = useMemo(() => asPuzzle(draft), [draft]);
  const crystals = preview.crystals;
  const walls = draft.tiles.filter((t) => t === 'wall').length;

  const update = (fn: (d: ForgeDraft) => ForgeDraft) => setDraft(fn);
  useEffect(() => store.set(DRAFT_KEY, JSON.stringify(draft)), [draft]);

  const edit = (x: number, y: number) => {
    if (tool === 'lamp') return;
    const i = y * n + x;
    update((d) => {
      const tiles = d.tiles.slice();
      tiles[i] = tiles[i] === tool ? 'empty' : tool;
      return { ...d, tiles };
    });
  };

  const submit = async () => {
    if (!loggedIn) {
      showLoginPrompt();
      return;
    }
    setBusy(true);
    try {
      const r = await postForgeSubmit(draft);
      showToast(r.message);
      if (r.ok) {
        setTab('vote');
        refresh();
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not submit');
    } finally {
      setBusy(false);
    }
  };

  const vote = async (id: number) => {
    if (!loggedIn) {
      showLoginPrompt();
      return;
    }
    try {
      const r = await postForgeVote(id);
      showToast(r.message);
      if (r.ok) refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not vote');
    }
  };

  const submitted = data?.mySubmission != null;

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col items-center p-3 gap-2 fade overflow-y-auto"
      style={{ background: 'var(--ink)' }}
    >
      <header className="w-full max-w-[560px] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="wordmark text-2xl leading-none">The Forge</div>
          <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            Build a board for tomorrow&apos;s Community Mirrorsmith: chosen by
            vote, or by the solver if nobody votes.
          </div>
        </div>
        <button
          className="icon-btn shrink-0"
          aria-label="Close the Forge"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      <div className="flex gap-2" role="tablist">
        <button
          className={`chip ${tab === 'build' ? '!text-[var(--text)] !border-[var(--beam)]' : ''}`}
          role="tab"
          aria-selected={tab === 'build'}
          onClick={() => setTab('build')}
        >
          Build
        </button>
        <button
          className={`chip ${tab === 'vote' ? '!text-[var(--text)] !border-[var(--beam)]' : ''}`}
          role="tab"
          aria-selected={tab === 'vote'}
          onClick={() => setTab('vote')}
        >
          Vote{data ? ` (${data.entries.length})` : ''}
        </button>
      </div>

      {tab === 'build' && (
        <div className="w-full max-w-[420px] flex flex-col items-center gap-2">
          <div className="flex gap-2" role="radiogroup" aria-label="Tool">
            {(['crystal', 'wall', 'lamp'] as const).map((t) => (
              <button
                key={t}
                role="radio"
                aria-checked={tool === t}
                className={`btn btn-ghost ${tool === t ? '!border-[var(--beam)] !text-[var(--beam)]' : ''}`}
                onClick={() => setTool(t)}
              >
                {t === 'crystal'
                  ? '⬢ Crystal'
                  : t === 'wall'
                    ? '▦ Wall'
                    : '◉ Move lamp'}
              </button>
            ))}
          </div>
          <div className="w-full aspect-square max-w-[380px]">
            <Board
              puzzle={preview}
              mirrors={[]}
              interactive={false}
              onEdit={edit}
              {...(tool === 'lamp'
                ? { onLamp: (sl) => update((d) => ({ ...d, emitter: sl })) }
                : {})}
              className="w-full h-full"
            />
          </div>
          <div
            className="text-xs flex gap-2 flex-wrap justify-center"
            style={{ color: 'var(--muted)' }}
          >
            <span className="chip">
              {crystals}/{FORGE_RULES.minCrystals}–{FORGE_RULES.maxCrystals}{' '}
              crystals
            </span>
            <span className="chip">
              {walls}/{FORGE_RULES.maxWalls} walls
            </span>
            {check.ok && (
              <span className="chip !text-[var(--good)]">par {check.par}</span>
            )}
          </div>
          <div
            className="text-sm text-center min-h-[2.5rem]"
            style={{ color: check.ok ? 'var(--good)' : 'var(--muted)' }}
            aria-live="polite"
          >
            {check.ok
              ? `Solvable in ${check.par} mirrors, with ${check.routesNearPar} other route${check.routesNearPar === 1 ? '' : 's'} one mirror longer.`
              : check.reason}
          </div>
          <div className="flex gap-2">
            <button
              className="btn btn-ghost"
              onClick={() => update(blankDraft)}
            >
              Clear
            </button>
            {check.ok && (
              <button
                className="btn btn-ghost"
                onClick={() =>
                  setTrying({ puzzle: check.puzzle, title: 'Test your board' })
                }
              >
                Test it
              </button>
            )}
            <button
              className="btn btn-primary"
              disabled={!check.ok || busy || submitted}
              onClick={() => void submit()}
            >
              {submitted
                ? 'Submitted today'
                : busy
                  ? 'Checking…'
                  : loggedIn
                    ? 'Submit board'
                    : 'Log in to submit'}
            </button>
          </div>
        </div>
      )}

      {tab === 'vote' && (
        <div className="w-full max-w-[560px] flex flex-col gap-3">
          {!data && <div style={{ color: 'var(--muted)' }}>Loading…</div>}
          {data && data.entries.length === 0 && (
            <div className="sheet p-5 flex flex-col items-center gap-3 text-center">
              <div className="text-3xl" aria-hidden>
                ⚒
              </div>
              <div className="font-extrabold">No boards forged today yet</div>
              <div className="text-sm" style={{ color: 'var(--muted)' }}>
                Build one and it competes for tomorrow&apos;s Community
                Mirrorsmith. If nobody votes, the solver picks the board with
                the highest par (then 3–12 near-par routes), and the post says
                so.
              </div>
              <button
                className="btn btn-primary"
                onClick={() => setTab('build')}
              >
                Build the first board
              </button>
            </div>
          )}
          {data && data.entries.length > 0 && data.entries.length < 3 && (
            <div
              className="text-xs text-center"
              style={{ color: 'var(--muted)' }}
            >
              Only {data.entries.length} board
              {data.entries.length === 1 ? '' : 's'} so far.{' '}
              <button className="link" onClick={() => setTab('build')}>
                Forge yours
              </button>{' '}
              and give voters a choice.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {data?.entries.map((e) => {
              const mine = e.author === data.username;
              const voted = data.myVote === e.id;
              return (
                <div
                  key={e.id}
                  className="sheet p-2 flex flex-col gap-2"
                  style={voted ? { borderColor: 'var(--beam)' } : undefined}
                >
                  <Board
                    puzzle={e.puzzle}
                    mirrors={[]}
                    interactive={false}
                    className="w-full aspect-square"
                  />
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span
                      className="truncate"
                      style={{ color: 'var(--muted)' }}
                    >
                      u/{e.author}
                    </span>
                    <span className="font-bold tabular-nums">{e.votes}▲</span>
                  </div>
                  <div
                    className="text-[0.7rem] -mt-1"
                    style={{ color: 'var(--faint)' }}
                  >
                    par {e.puzzle.par} · {e.routesNearPar} routes at par+1
                  </div>
                  <button
                    className="btn btn-ghost !py-1.5 !text-sm"
                    onClick={() =>
                      setTrying({
                        puzzle: e.puzzle,
                        title: `Board by u/${e.author}`,
                        ...(e.author !== data.username && data.myVote !== e.id
                          ? { voteId: e.id }
                          : {}),
                      })
                    }
                  >
                    Try it
                  </button>
                  <button
                    className={`btn ${voted ? 'btn-primary' : 'btn-ghost'} !py-1.5 !text-sm`}
                    disabled={mine}
                    onClick={() => void vote(e.id)}
                  >
                    {mine ? 'Your board' : voted ? 'Voted' : 'Vote'}
                  </button>
                </div>
              );
            })}
          </div>
          <div
            className="text-xs text-center"
            style={{ color: 'var(--faint)' }}
          >
            Try a board before you vote. One vote per day; tap another board to
            move it. At 00:00 UTC the top-voted board becomes the Community
            Mirrorsmith. With no votes, the solver picks the board with the
            highest par (then 3–12 near-par routes), and the post says so.
          </div>
        </div>
      )}
      {trying && (
        <TryBoard
          puzzle={trying.puzzle}
          title={trying.title}
          onClose={() => setTrying(null)}
          {...(trying.voteId !== undefined
            ? { onVote: () => void vote(trying.voteId!) }
            : {})}
        />
      )}
    </div>
  );
};
