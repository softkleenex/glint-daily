// Mirrorsmith — daily light-bending puzzle. Pure logic shared by client and server.

export type Dir = 0 | 1 | 2 | 3; // 0 right, 1 down, 2 left, 3 up
export type Tile = 'empty' | 'wall' | 'crystal';
export type MirrorKind = '/' | '\\';
export type Mirror = { x: number; y: number; k: MirrorKind };

export type Puzzle = {
  date: string; // YYYY-MM-DD (UTC)
  number: number;
  size: number;
  tiles: Tile[]; // row-major, size*size
  emitter: { x: number; y: number; dir: Dir }; // first cell the beam enters
  par: number;
  crystals: number;
  /** community boards built in the Forge */
  forgeId?: number;
  author?: string;
};

export type Segment = { x1: number; y1: number; x2: number; y2: number };
export type TraceResult = {
  lit: boolean[];
  segments: Segment[];
  litCount: number;
  /** crystal cell indices in the order the beam reaches them */
  order: number[];
};

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
export const EPOCH = '2026-11-30';

export const reflect = (d: Dir, k: MirrorKind): Dir => {
  // '/' : right->up, down->left, left->down, up->right
  // '\' : right->down, down->right, left->up, up->left
  if (k === '/') return ([3, 2, 1, 0] as const)[d];
  return ([1, 0, 3, 2] as const)[d];
};

export const mirrorMap = (
  size: number,
  mirrors: Mirror[]
): (MirrorKind | null)[] => {
  const m: (MirrorKind | null)[] = new Array<MirrorKind | null>(
    size * size
  ).fill(null);
  for (const mi of mirrors) m[mi.y * size + mi.x] = mi.k;
  return m;
};

/** Trace the beam. Segments are in cell-center coordinates; the first starts at the board edge. */
export const trace = (p: Puzzle, mirrors: Mirror[]): TraceResult => {
  const n = p.size;
  const mm = mirrorMap(n, mirrors);
  const lit = new Array<boolean>(n * n).fill(false);
  const seen = new Set<number>();
  const segments: Segment[] = [];
  const order: number[] = [];
  let x = p.emitter.x;
  let y = p.emitter.y;
  let d: Dir = p.emitter.dir;
  let sx = x - DX[d]! * 0.5;
  let sy = y - DY[d]! * 0.5;
  for (;;) {
    if (x < 0 || y < 0 || x >= n || y >= n) {
      segments.push({
        x1: sx,
        y1: sy,
        x2: x - DX[d]! * 0.5,
        y2: y - DY[d]! * 0.5,
      });
      break;
    }
    const i = y * n + x;
    const key = i * 4 + d;
    if (seen.has(key)) {
      segments.push({ x1: sx, y1: sy, x2: x, y2: y });
      break;
    }
    seen.add(key);
    const t = p.tiles[i];
    if (t === 'wall') {
      segments.push({
        x1: sx,
        y1: sy,
        x2: x - DX[d]! * 0.5,
        y2: y - DY[d]! * 0.5,
      });
      break;
    }
    if (t === 'crystal' && !lit[i]) {
      lit[i] = true;
      order.push(i);
    }
    const k = mm[i];
    if (k) {
      segments.push({ x1: sx, y1: sy, x2: x, y2: y });
      d = reflect(d, k);
      sx = x;
      sy = y;
    }
    x += DX[d]!;
    y += DY[d]!;
  }
  let litCount = 0;
  for (let i = 0; i < n * n; i++) if (lit[i]) litCount++;
  return { lit, segments, litCount, order };
};

export type Validation =
  | { ok: true; mirrors: number; clean: Mirror[] }
  | { ok: false; reason: string };

export const validate = (p: Puzzle, mirrors: unknown): Validation => {
  if (!Array.isArray(mirrors) || mirrors.length > p.size * p.size)
    return { ok: false, reason: 'bad mirrors' };
  const clean: Mirror[] = [];
  const used = new Set<number>();
  for (const m of mirrors as unknown[]) {
    if (typeof m !== 'object' || m === null)
      return { ok: false, reason: 'bad mirror' };
    const { x, y, k } = m as Record<string, unknown>;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isInteger(x) ||
      !Number.isInteger(y)
    )
      return { ok: false, reason: 'bad coords' };
    if (x < 0 || y < 0 || x >= p.size || y >= p.size)
      return { ok: false, reason: 'out of bounds' };
    if (k !== '/' && k !== '\\') return { ok: false, reason: 'bad kind' };
    const i = y * p.size + x;
    if (p.tiles[i] !== 'empty') return { ok: false, reason: 'occupied tile' };
    if (used.has(i)) return { ok: false, reason: 'duplicate' };
    used.add(i);
    clean.push({ x, y, k });
  }
  const r = trace(p, clean);
  if (r.litCount !== p.crystals) return { ok: false, reason: 'not solved' };
  return { ok: true, mirrors: clean.length, clean };
};

// ---------- dates ----------

export const todayUTC = (now: Date = new Date()): string =>
  now.toISOString().slice(0, 10);

export const isDate = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export const dayIndex = (date: string): number =>
  Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${EPOCH}T00:00:00Z`)) /
      86400000
  );

export const addDays = (date: string, n: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000)
    .toISOString()
    .slice(0, 10);

export const puzzleNumber = (date: string): number => dayIndex(date) + 1;

// ---------- generation ----------

const hashString = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export type Difficulty = {
  size: number;
  crystals: number;
  minPar: number;
  maxPar: number;
  walls: number;
  label: string;
};

/** Difficulty ramps through the week: Monday gentle, Sunday hardest. */
export const difficultyFor = (date: string): Difficulty => {
  const wd = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 Sun
  const table: Difficulty[] = [
    {
      size: 8,
      crystals: 6,
      minPar: 6,
      maxPar: 7,
      walls: 10,
      label: 'Fiendish',
    }, // Sun
    { size: 6, crystals: 3, minPar: 2, maxPar: 2, walls: 4, label: 'Gentle' }, // Mon
    { size: 6, crystals: 4, minPar: 3, maxPar: 3, walls: 5, label: 'Easy' },
    { size: 7, crystals: 4, minPar: 3, maxPar: 4, walls: 6, label: 'Medium' },
    { size: 7, crystals: 5, minPar: 4, maxPar: 5, walls: 7, label: 'Tricky' },
    { size: 7, crystals: 5, minPar: 4, maxPar: 6, walls: 8, label: 'Tough' },
    { size: 8, crystals: 6, minPar: 5, maxPar: 6, walls: 9, label: 'Hard' }, // Sat
  ];
  return table[wd]!;
};

/**
 * Minimum number of mirrors that lights every crystal, by Dijkstra over (cell, dir, litMask).
 * The relaxation ignores self-crossing conflicts, so the result is a lower bound; we reconstruct
 * the path and check it is physically consistent. Returns null if unsolvable or inconsistent.
 */
export const solve = (p: Puzzle): { par: number; mirrors: Mirror[] } | null => {
  const n = p.size;
  const crystalIdx = new Map<number, number>();
  p.tiles.forEach((t, i) => {
    if (t === 'crystal') crystalIdx.set(i, crystalIdx.size);
  });
  const full = (1 << crystalIdx.size) - 1;
  const S = n * n * 4 * (full + 1);
  const dist = new Int32Array(S).fill(1 << 30);
  const prev = new Int32Array(S).fill(-1);
  const prevTurn = new Int8Array(S); // 0 straight, 1 '/', 2 '\'
  const enc = (i: number, d: number, m: number) => (i * 4 + d) * (full + 1) + m;
  // 0-1 BFS deque
  const dq = new Int32Array(S * 4);
  let head = S * 2;
  let tail = S * 2;
  const startI = p.emitter.y * n + p.emitter.x;
  if (p.tiles[startI] === 'wall') return null;
  const m0 = crystalIdx.has(startI) ? 1 << crystalIdx.get(startI)! : 0;
  const s0 = enc(startI, p.emitter.dir, m0);
  dist[s0] = 0;
  dq[tail++] = s0;
  let goal = -1;
  while (head < tail) {
    const s = dq[head++]!;
    const m = s % (full + 1);
    const cd = Math.floor(s / (full + 1));
    const d = cd % 4;
    const i = (cd - d) / 4;
    if (m === full) {
      goal = s;
      break;
    }
    const x = i % n;
    const y = (i - x) / n;
    const options: [number, number][] = [[d, 0]];
    if (p.tiles[i] === 'empty') {
      options.push([reflect(d as Dir, '/'), 1], [reflect(d as Dir, '\\'), 2]);
    }
    for (const [nd, turn] of options) {
      const nx = x + DX[nd]!;
      const ny = y + DY[nd]!;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const ni = ny * n + nx;
      if (p.tiles[ni] === 'wall') continue;
      const nm = crystalIdx.has(ni) ? m | (1 << crystalIdx.get(ni)!) : m;
      const ns = enc(ni, nd, nm);
      const nc = dist[s]! + (turn ? 1 : 0);
      if (nc < dist[ns]!) {
        dist[ns] = nc;
        prev[ns] = s;
        prevTurn[ns] = turn;
        if (turn) dq[tail++] = ns;
        else dq[--head] = ns;
      }
    }
  }
  if (goal < 0) return null;
  // reconstruct
  const mirrors: Mirror[] = [];
  let s = goal;
  while (prev[s]! >= 0) {
    const ps = prev[s]!;
    const turn = prevTurn[s]!;
    if (turn) {
      const pi = Math.floor(Math.floor(ps / (full + 1)) / 4);
      mirrors.push({
        x: pi % n,
        y: Math.floor(pi / n),
        k: turn === 1 ? '/' : '\\',
      });
    }
    s = ps;
  }
  const keys = new Set(mirrors.map((m) => m.y * n + m.x));
  if (keys.size !== mirrors.length) return null;
  if (trace(p, mirrors).litCount !== crystalIdx.size) return null;
  return { par: mirrors.length, mirrors };
};

export type SolutionCounts = { byMirrors: number[]; capped: boolean };

/**
 * Counts distinct mirror placements (up to `maxMirrors`) that light every crystal.
 * Walks the beam and branches only at empty tiles it actually crosses, so every leaf is a
 * unique, physically consistent placement. Stops branching once everything is lit, so
 * "par + a useless mirror" is not counted as a different route.
 */
export const countSolutions = (
  p: Puzzle,
  maxMirrors: number,
  nodeCap = 400_000
): SolutionCounts => {
  const n = p.size;
  const bit = new Int32Array(n * n).fill(-1);
  let k = 0;
  p.tiles.forEach((t, i) => {
    if (t === 'crystal') bit[i] = k++;
  });
  const full = (1 << k) - 1;
  const dec: (MirrorKind | '-' | undefined)[] = new Array(n * n);
  const byMirrors = new Array<number>(maxMirrors + 1).fill(0);
  let nodes = 0;
  let capped = false;
  const maxSteps = n * n * 4;

  const walk = (
    sx: number,
    sy: number,
    sd: Dir,
    used: number,
    litIn: number,
    stepsIn: number
  ) => {
    if (capped) return;
    if (++nodes > nodeCap) {
      capped = true;
      return;
    }
    let x = sx;
    let y = sy;
    let d = sd;
    let lit = litIn;
    let steps = stepsIn;
    const marked: number[] = [];
    for (;;) {
      if (x < 0 || y < 0 || x >= n || y >= n || steps++ > maxSteps) break;
      const i = y * n + x;
      const t = p.tiles[i];
      if (t === 'wall') break;
      if (bit[i]! >= 0) lit |= 1 << bit[i]!;
      if (lit === full) break;
      const cur = dec[i];
      if (cur === '/' || cur === '\\') {
        d = reflect(d, cur);
      } else if (cur === undefined && t === 'empty' && used < maxMirrors) {
        for (const m of ['/', '\\'] as const) {
          dec[i] = m;
          const nd = reflect(d, m);
          walk(x + DX[nd]!, y + DY[nd]!, nd, used + 1, lit, steps);
        }
        dec[i] = '-';
        marked.push(i);
      }
      x += DX[d]!;
      y += DY[d]!;
    }
    if (lit === full) byMirrors[used]!++;
    for (const i of marked) dec[i] = undefined;
  };
  walk(p.emitter.x, p.emitter.y, p.emitter.dir, 0, 0, 0);
  return { byMirrors, capped };
};

const buildCandidate = (
  date: string,
  attempt: number,
  diff: Difficulty
): Puzzle | null => {
  const r = rng(hashString(`glint:${date}:${attempt}`));
  const n = diff.size;
  const ri = (k: number) => Math.floor(r() * k);
  // emitter on a random edge, pointing inward
  const side = ri(4);
  const pos = ri(n);
  const emitter =
    side === 0
      ? { x: 0, y: pos, dir: 0 as Dir }
      : side === 1
        ? { x: pos, y: 0, dir: 1 as Dir }
        : side === 2
          ? { x: n - 1, y: pos, dir: 2 as Dir }
          : { x: pos, y: n - 1, dir: 3 as Dir };
  // random walk producing a beam path with `target` mirrors
  const target = diff.minPar + ri(diff.maxPar - diff.minPar + 2);
  const onPath = new Set<number>();
  const mirrorAt = new Map<number, MirrorKind>();
  const straightCells: number[] = [];
  const segmentCells: number[][] = [[]];
  let x = emitter.x;
  let y = emitter.y;
  let d: Dir = emitter.dir;
  let steps = 0;
  while (x >= 0 && y >= 0 && x < n && y < n && steps < n * n * 2) {
    steps++;
    const i = y * n + x;
    if (mirrorAt.has(i)) return null; // would re-hit a mirror: reject
    const canTurn =
      !onPath.has(i) &&
      mirrorAt.size < target &&
      segmentCells[segmentCells.length - 1]!.length >= 1;
    if (canTurn && r() < 0.38) {
      const k: MirrorKind = r() < 0.5 ? '/' : '\\';
      mirrorAt.set(i, k);
      onPath.add(i);
      d = reflect(d, k);
      segmentCells.push([]);
    } else {
      onPath.add(i);
      straightCells.push(i);
      segmentCells[segmentCells.length - 1]!.push(i);
    }
    x += DX[d]!;
    y += DY[d]!;
  }
  if (mirrorAt.size < diff.minPar) return null;
  // crystals: one in the last segment, rest spread across other segments
  const tiles: Tile[] = new Array<Tile>(n * n).fill('empty');
  // never put a crystal on the lamp's opening line: the first move should be a real decision
  const usable = segmentCells
    .slice(1)
    .filter((s) => s.some((c) => !mirrorAt.has(c)));
  if (usable.length < 2) return null;
  const chosen = new Set<number>();
  const pick = (cells: number[]) => {
    const free = cells.filter((c) => !chosen.has(c) && !mirrorAt.has(c));
    if (free.length) chosen.add(free[ri(free.length)]!);
  };
  pick(usable[usable.length - 1]!);
  // Fisher-Yates with our seeded rng. Never sort() with a random comparator: the call
  // order differs between JS engines, which would give server and browser different boards.
  const order = usable.slice(0, -1);
  for (let i = order.length - 1; i > 0; i--) {
    const j = ri(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  for (const seg of order) if (chosen.size < diff.crystals) pick(seg);
  let guard = 0;
  const laterCells = straightCells.filter((c) => !segmentCells[0]!.includes(c));
  while (chosen.size < diff.crystals && guard++ < 50) pick(laterCells);
  if (chosen.size < diff.crystals) return null;
  for (const c of chosen) tiles[c] = 'crystal';
  // walls off the path
  const offPath: number[] = [];
  for (let i = 0; i < n * n; i++) if (!onPath.has(i)) offPath.push(i);
  for (let w = 0; w < diff.walls && offPath.length; w++) {
    const j = ri(offPath.length);
    tiles[offPath[j]!] = 'wall';
    offPath.splice(j, 1);
  }
  const p: Puzzle = {
    date,
    number: puzzleNumber(date),
    size: n,
    tiles,
    emitter,
    par: 0,
    crystals: chosen.size,
  };
  if (trace(p, []).litCount > 0) return null; // the bare beam must light nothing
  const sol = solve(p);
  if (!sol || sol.par < diff.minPar || sol.par > diff.maxPar) return null;
  // Mirror golf needs room: several near-par routes so scores spread and players compare routes.
  const counts = countSolutions(p, sol.par + 2);
  const plus1 = counts.byMirrors[sol.par + 1]!;
  const plus2 = counts.byMirrors[sol.par + 2]!;
  if (
    counts.capped ||
    plus1 < minNearPar(sol.par)[0] ||
    plus2 < minNearPar(sol.par)[1]
  )
    return null;
  p.par = sol.par;
  return p;
};

/** Required number of distinct routes at par+1 and par+2 (small boards have fewer). */
export const minNearPar = (par: number): [number, number] =>
  par <= 2 ? [2, 4] : [3, 8];

const cache = new Map<string, Puzzle>();

/** Deterministic daily puzzle: same date gives the same board for everyone. */
export const generatePuzzle = (date: string): Puzzle => {
  const hit = cache.get(date);
  if (hit) return hit;
  const diff = difficultyFor(date);
  for (let attempt = 0; attempt < 5000; attempt++) {
    const p = buildCandidate(date, attempt, diff);
    if (p) {
      cache.set(date, p);
      return p;
    }
  }
  // Fallback: relax difficulty bounds (should be practically unreachable)
  for (let attempt = 0; attempt < 5000; attempt++) {
    const p = buildCandidate(date, attempt, { ...diff, minPar: 2, maxPar: 8 });
    if (p) {
      cache.set(date, p);
      return p;
    }
  }
  throw new Error(`could not generate puzzle for ${date}`);
};

export const stars = (mirrors: number, par: number): 1 | 2 | 3 =>
  mirrors <= par ? 3 : mirrors === par + 1 ? 2 : 1;

/**
 * Emoji picture of a board for Reddit comments. With `mirrors`, the route is drawn;
 * callers wrap it in spoiler tags.
 */
export const emojiBoard = (p: Puzzle, mirrors: Mirror[]): string[] => {
  const n = p.size;
  const mm = mirrorMap(n, mirrors);
  const t = trace(p, mirrors);
  const onBeam = new Set<number>();
  for (const s of t.segments) {
    const x1 = Math.round(Math.max(0, Math.min(n - 1, s.x1)));
    const y1 = Math.round(Math.max(0, Math.min(n - 1, s.y1)));
    const x2 = Math.round(Math.max(0, Math.min(n - 1, s.x2)));
    const y2 = Math.round(Math.max(0, Math.min(n - 1, s.y2)));
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++)
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
        onBeam.add(y * n + x);
  }
  const rows: string[] = [];
  for (let y = 0; y < n; y++) {
    let row = '';
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const k = mm[i];
      if (k) row += k === '/' ? '↗️' : '↘️';
      else if (p.tiles[i] === 'wall') row += '⬛';
      else if (p.tiles[i] === 'crystal') row += t.lit[i] ? '💎' : '🔹';
      else row += onBeam.has(i) ? '🟨' : '⬜';
    }
    rows.push(row);
  }
  return rows;
};

// ---------- Forge: community-built boards ----------

/** Turn off to ship without the Forge (server rejects, UI hides). */
export const FORGE_ENABLED = true;
export const FORGE_SIZE = 6;
export const FORGE_RULES = {
  minCrystals: 3,
  maxCrystals: 6,
  minWalls: 2,
  maxWalls: 12,
  minPar: 2,
  maxPar: 7,
  /** more routes than this at par+1 means the board has no real shape */
  maxRoutesNearPar: 24,
};

export type ForgeDraft = {
  tiles: Tile[];
  emitter: { x: number; y: number; dir: Dir };
};
export type ForgeCheck =
  | { ok: true; par: number; routesNearPar: number; puzzle: Puzzle }
  | { ok: false; reason: string };

/** Edge cells a lamp can sit on, with the inward direction. */
export const lampSlots = (n: number) => {
  const out: { x: number; y: number; dir: Dir }[] = [];
  for (let i = 0; i < n; i++) {
    out.push(
      { x: 0, y: i, dir: 0 },
      { x: i, y: 0, dir: 1 },
      { x: n - 1, y: i, dir: 2 },
      { x: i, y: n - 1, dir: 3 }
    );
  }
  return out;
};

/** Validates a player-built board. Used live in the editor and again on the server. */
export const checkForge = (draft: unknown, date: string): ForgeCheck => {
  if (typeof draft !== 'object' || draft === null)
    return { ok: false, reason: 'Empty board' };
  const { tiles, emitter } = draft as Record<string, unknown>;
  const n = FORGE_SIZE;
  if (!Array.isArray(tiles) || tiles.length !== n * n)
    return { ok: false, reason: 'Bad board size' };
  if (!tiles.every((t) => t === 'empty' || t === 'wall' || t === 'crystal'))
    return { ok: false, reason: 'Bad tile' };
  const e = emitter as { x?: unknown; y?: unknown; dir?: unknown } | null;
  const slot = lampSlots(n).find(
    (s) => s.x === e?.x && s.y === e?.y && s.dir === e?.dir
  );
  if (!slot) return { ok: false, reason: 'Place the lamp on an edge' };
  const t = tiles as Tile[];
  const crystals = t.filter((x) => x === 'crystal').length;
  const walls = t.filter((x) => x === 'wall').length;
  const R = FORGE_RULES;
  if (crystals < R.minCrystals)
    return { ok: false, reason: `Add at least ${R.minCrystals} crystals` };
  if (crystals > R.maxCrystals)
    return { ok: false, reason: `At most ${R.maxCrystals} crystals` };
  if (walls < R.minWalls)
    return {
      ok: false,
      reason: `Add at least ${R.minWalls} walls to shape the light`,
    };
  if (walls > R.maxWalls)
    return { ok: false, reason: `At most ${R.maxWalls} walls` };
  if (t[slot.y * n + slot.x] === 'wall')
    return { ok: false, reason: 'The lamp is blocked by a wall' };
  const puzzle: Puzzle = {
    date,
    number: 0,
    size: n,
    tiles: t.slice(),
    emitter: slot,
    par: 0,
    crystals,
  };
  if (trace(puzzle, []).litCount > 0)
    return {
      ok: false,
      reason: 'The bare beam already hits a crystal. Move it',
    };
  // The fast solver is exact when its route is physically consistent; otherwise fall back
  // to the exhaustive beam-walk, which is always exact.
  let par = solve(puzzle)?.par ?? null;
  if (par === null) {
    const all = countSolutions(puzzle, R.maxPar, 400_000);
    if (all.capped)
      return { ok: false, reason: 'Too open: add walls to give it shape' };
    const k = all.byMirrors.findIndex((v) => v > 0);
    par = k >= 0 ? k : null;
  }
  if (par === null)
    return { ok: false, reason: 'No route can light every crystal' };
  if (par < R.minPar)
    return { ok: false, reason: 'Too easy: needs at least 2 mirrors' };
  if (par > R.maxPar)
    return { ok: false, reason: `Too long: par must be ${R.maxPar} or less` };
  const counts = countSolutions(puzzle, par + 1, 200_000);
  if (counts.capped || (counts.byMirrors[par + 1] ?? 0) > R.maxRoutesNearPar)
    return {
      ok: false,
      reason: 'Too open: almost any route works. Add walls to give it shape',
    };
  puzzle.par = par;
  return {
    ok: true,
    par,
    routesNearPar: counts.byMirrors[par + 1] ?? 0,
    puzzle,
  };
};

/** Short display name of a board: "Mirrorsmith #12" or "Community board by u/x". */
export const boardName = (p: Puzzle): string =>
  p.forgeId
    ? `Community Mirrorsmith by u/${p.author ?? '?'}`
    : `Mirrorsmith #${p.number}`;
