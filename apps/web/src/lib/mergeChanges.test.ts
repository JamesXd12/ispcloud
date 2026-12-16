import { describe, expect, it } from 'vitest';
import { mergeChanges } from '@/lib/mergeChanges';

interface Row { id: string; name: string }
const row = (id: string, name = id): Row => ({ id, name });

describe('mergeChanges', () => {
  const base = { customers: [row('1'), row('2'), row('3')], tasks: [row('t')] };

  it('conserva las altas, ediciones y bajas de ambas personas', () => {
    const mine = { ...base, customers: [row('mío'), row('1', 'editado por mí'), row('2')] };
    const latest = { customers: [row('suyo'), row('1'), row('2', 'editado por otro'), row('3')], tasks: [] as Row[] };
    expect(mergeChanges(base, mine, latest)).toEqual({
      customers: [row('mío'), row('suyo'), row('1', 'editado por mí'), row('2', 'editado por otro')],
      tasks: [],
    });
  });

  it('si ambos editan el mismo registro queda la edición propia', () => {
    const mine = { ...base, tasks: [row('t', 'mía')] };
    const latest = { ...base, tasks: [row('t', 'suya')] };
    expect(mergeChanges(base, mine, latest).tasks).toEqual([row('t', 'mía')]);
  });
});
