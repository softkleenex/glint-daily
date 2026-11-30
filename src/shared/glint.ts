// Glint — daily light-bending puzzle. Pure logic shared by client and server.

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
};

export type Segment = { x1: number; y1: number; x2: number; y2: number };
export type TraceResult = {
  lit: boolean[];
  segments: Segment[];
  litCount: number;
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
    if (t === 'crystal') lit[i] = true;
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
  return { lit, segments, litCount };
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
      minPar: 5,
      maxPar: 7,
      walls: 10,
      label: 'Fiendish',
    }, // Sun
    { size: 6, crystals: 3, minPar: 2, maxPar: 3, walls: 4, label: 'Gentle' }, // Mon
    { size: 6, crystals: 4, minPar: 3, maxPar: 3, walls: 5, label: 'Easy' },
    { size: 7, crystals: 4, minPar: 3, maxPar: 4, walls: 6, label: 'Medium' },
    { size: 7, crystals: 5, minPar: 4, maxPar: 5, walls: 7, label: 'Tricky' },
    { size: 7, crystals: 5, minPar: 4, maxPar: 6, walls: 8, label: 'Hard' },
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
  const usable = segmentCells.filter((s) => s.some((c) => !mirrorAt.has(c)));
  if (usable.length < 2) return null;
  const chosen = new Set<number>();
  const pick = (cells: number[]) => {
    const free = cells.filter((c) => !chosen.has(c) && !mirrorAt.has(c));
    if (free.length) chosen.add(free[ri(free.length)]!);
  };
  pick(usable[usable.length - 1]!);
  const order = usable.slice(0, -1).sort(() => r() - 0.5);
  for (const seg of order) if (chosen.size < diff.crystals) pick(seg);
  let guard = 0;
  while (chosen.size < diff.crystals && guard++ < 50) pick(straightCells);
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
  if (trace(p, []).litCount === p.crystals) return null; // trivial
  const sol = solve(p);
  if (!sol || sol.par < diff.minPar || sol.par > diff.maxPar) return null;
  p.par = sol.par;
  return p;
};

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
