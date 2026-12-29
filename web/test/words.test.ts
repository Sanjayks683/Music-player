import { describe, expect, it } from 'vitest';
import { meant, partsOf, rowAt, rowsOf, spelled } from '../src/ui/words';
import { buildSong, titleSong, type RawLine } from '../src/core/timing';
import type { SyncKind } from '../src/core/types';
import { FIXTURES } from '../src/dev/fixtures';

const make = (lines: RawLine[], duration = 200, sync: SyncKind = 'line') => buildSong({ title: 'Little Ferry', artist: 'Harbour Choir', duration, sync, lines });
const V = [['The harbour lamps are counting ships', 'A kettle hums behind the door', 'My coat still smells of yesterday', 'And sand is scattered on the floor', 'You left a note in pencil lead'], ['The tram goes by with empty seats', 'A baker whistles down the lane', 'I trade my watch for better shoes', 'Then walk the long way through the rain', 'Some river keeps a list of names'], ['Somebody painted all the stairs', 'In blue and orange, green and white', 'We climb until each city shrinks', 'To pocket change plus candlelight', 'Our pigeons argue out of sight']];
const verse = (n: number) => V[n - 1];
const chorus = ['Slow down, slow down, little ferry', 'There is room for one more light', 'Carry us across the night'];
const sung = (blocks: string[][], every = 3, pause = 0) => { const out: RawLine[] = []; let t = 2; for (const b of blocks) { for (const text of b) { out.push({ text, start: t, end: t + every * 0.8 }); t += every; } t += pause; } return out; };

describe('rows of the list', () => {
  it('gives long instrumental stretches a row, short ones none', () => {
    const s = make([{ text: 'one two', start: 9, end: 11 }, { text: 'three four', start: 15, end: 17 }, { text: 'five six', start: 30, end: 32 }], 60), r = rowsOf(s);
    expect(r.map(x => x.line?.i ?? 'gap')).toEqual(['gap', 0, 1, 'gap', 2, 'gap']); expect(r[0]).toMatchObject({ start: 0, end: 9 }); expect(r[3]).toMatchObject({ start: 17.5, end: 30 }); expect(r[5].end).toBe(60);
    r.forEach((x, i) => { expect(x.end).toBeGreaterThan(x.start); if (i) expect(x.start).toBeGreaterThanOrEqual(r[i - 1].start); });
  });
  it('trusts no gap where the times are guesses, and none after the end when the length is unknown', () => { const L = [{ text: 'one two', start: 20 }, { text: 'three four', start: 60 }]; expect(rowsOf(make(L, 200, 'none')).every(x => x.line)).toBe(true); expect(rowsOf(make(L, 0)).at(-1)!.line).not.toBeNull(); });
  it('every demo song: one row per line, in order', () => { for (const f of Object.values(FIXTURES)) { const s = f(); expect(rowsOf(s).filter(x => x.line).map(x => x.line!.i)).toEqual(s.lines.map(l => l.i)); } });
  it('finds the row now', () => { const r = rowsOf(FIXTURES.en()); expect(rowAt(r, 0)).toBe(-1); expect(rowAt(r, 1)).toBe(0); expect(rowAt(r, 4.19)).toBe(0); expect(rowAt(r, 4.2)).toBe(1); expect(rowAt(r, 999)).toBe(r.length - 1); expect(rowAt([], 5)).toBe(-1); });
});
describe('parts of the song', () => {
  it('names verses and choruses once a chorus has come back', () => { const p = partsOf(make(sung([verse(1), chorus, verse(2), chorus]))); expect(p.map(x => x.name)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus']); expect(p[1]).toMatchObject({ from: 5, to: 7, start: 17 }); });
  it('does not number an only verse, nor call the halves of a long one two', () => { const v = [...verse(1), ...verse(2), ...verse(3)], p = partsOf(make(sung([chorus, v, chorus]))); expect(p.map(x => x.name)).toEqual(['Chorus', 'Verse', 'Chorus']); });
  it('says nothing where the reading is not sure', () => { expect(partsOf(make(sung([verse(1), verse(2), verse(3)])))).toEqual([]); expect(partsOf(make(sung([chorus, chorus, chorus])))).toEqual([]); expect(partsOf(FIXTURES.ta())).toEqual([]); expect(partsOf(titleSong('Song', 'Artist', 200))).toEqual([]); });
});
describe('taps', () => {
  const at = { x: 100, y: 100, rolled: false, i: 3 };
  it('a tap may tremble a little', () => { expect(meant(at, { x: 104, y: 107 })).toBe(true); });
  it('a drag, or a touch that stops the rolling list, is no tap', () => { expect(meant(at, { x: 100, y: 130 })).toBe(false); expect(meant(at, { x: 160, y: 101 })).toBe(false); expect(meant({ ...at, rolled: true }, { x: 100, y: 100 })).toBe(false); });
});
describe('Latin spelling', () => {
  it('spells what can be spelled', () => { expect(spelled(FIXTURES.ta().lines[0])).toMatch(/^[a-z' ]+$/); expect(spelled(FIXTURES.ko().lines[0])).toMatch(/^[a-z' ]+$/); });
  it('stays silent for Latin, Arabic and Chinese', () => { for (const id of ['en', 'ar', 'zh']) expect(spelled(FIXTURES[id]().lines[0])).toBe(''); });
});
