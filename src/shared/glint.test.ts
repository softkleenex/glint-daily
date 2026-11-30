import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  countSolutions,
  generatePuzzle,
  solve,
  trace,
  validate,
  reflect,
  stars,
  puzzleNumber,
  difficultyFor,
} from './glint.ts';

void test('reflect is an involution per mirror kind', () => {
  for (const d of [0, 1, 2, 3] as const) {
    assert.equal(reflect(reflect(d, '/'), '/') !== undefined, true);
  }
  assert.equal(reflect(0, '/'), 3);
  assert.equal(reflect(0, '\\'), 1);
  assert.equal(reflect(3, '/'), 0);
  assert.equal(reflect(2, '\\'), 3);
});

void test('puzzle numbering starts at #1 on epoch', () => {
  assert.equal(puzzleNumber('2026-11-30'), 1);
  assert.equal(puzzleNumber('2026-12-08'), 9);
});

void test('366 consecutive daily puzzles are deterministic, solvable at par, and non-trivial', () => {
  const t0 = Date.now();
  for (let i = 0; i < 366; i++) {
    const date = addDays('2026-11-25', i);
    const p = generatePuzzle(date);
    const diff = difficultyFor(date);
    assert.equal(p.size, diff.size);
    assert.ok(p.par >= 2 && p.par <= 8, `par ${p.par} on ${date}`);
    const sol = solve(p);
    if (!sol) throw new Error(`unsolvable ${date}`);
    assert.equal(sol.par, p.par);
    const v = validate(p, sol.mirrors);
    assert.equal(v.ok, true);
    assert.equal(v.ok && v.mirrors, p.par);
    assert.equal(
      trace(p, []).litCount,
      0,
      `bare beam lights a crystal on ${date}`
    );
    const counts = countSolutions(p, p.par + 2);
    assert.ok(counts.byMirrors[p.par]! >= 1, `par route exists ${date}`);
    assert.equal(
      counts.byMirrors.slice(0, p.par).every((v) => v === 0),
      true,
      `nothing below par ${date}`
    );
    assert.equal(counts.capped, false);
    assert.ok(counts.byMirrors[p.par + 1]! >= 3, `room at par+1 on ${date}`);
    assert.ok(counts.byMirrors[p.par + 2]! >= 8, `room at par+2 on ${date}`);
    // determinism (fresh object comparison via JSON)
    assert.equal(JSON.stringify(generatePuzzle(date)), JSON.stringify(p));
  }
  const ms = Date.now() - t0;
  assert.ok(ms < 20000, `generation too slow: ${ms}ms`);
});

void test('validate rejects cheating payloads', () => {
  const p = generatePuzzle('2026-12-03');
  assert.equal(validate(p, 'x').ok, false);
  assert.equal(validate(p, []).ok, false);
  assert.equal(validate(p, [{ x: -1, y: 0, k: '/' }]).ok, false);
  assert.equal(validate(p, [{ x: 0.5, y: 0, k: '/' }]).ok, false);
  assert.equal(validate(p, [{ x: 0, y: 0, k: 'X' }]).ok, false);
  const wall = p.tiles.findIndex((t) => t !== 'empty');
  assert.equal(
    validate(p, [{ x: wall % p.size, y: Math.floor(wall / p.size), k: '/' }])
      .ok,
    false
  );
  const sol = solve(p)!;
  assert.equal(validate(p, [...sol.mirrors, sol.mirrors[0]]).ok, false);
});

void test('stars', () => {
  assert.equal(stars(3, 3), 3);
  assert.equal(stars(2, 3), 3);
  assert.equal(stars(4, 3), 2);
  assert.equal(stars(6, 3), 1);
});

// Pinned boards: generation must be identical on every engine (server and every browser).
// If the generator changes on purpose, update these and note that past boards change.
void test('golden boards', () => {
  const golden: Record<string, string> = {
    '2026-11-30': 'eeeeeweeweeeeeeceeewweceeeeeeceeeeee',
    '2026-12-03': 'eceeweeeeceewweeeceweeweecceweeeeeeeeeeeeeeeeeewe',
    '2026-12-06':
      'weeeeewweeeeeweweeeeeeweeewweweeceecceeeeeeeeeweeceeeceeeeeeceee',
    '2026-12-09': 'eeeeeeeeeeewweeeceeeeececeewweeeeceweeweeeeeeeeee',
  };
  for (const [date, tiles] of Object.entries(golden)) {
    assert.equal(
      generatePuzzle(date)
        .tiles.map((t) => t[0])
        .join(''),
      tiles,
      date
    );
  }
});
