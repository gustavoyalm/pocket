import test from 'node:test';
import assert from 'node:assert/strict';
import { safeBatch, pendingReasons } from '../src/lib/approval.ts';
import { shiftDate, shiftMonth, monthBounds } from '../src/lib/dates.ts';

test('aprovação em lote mantém suspeitas e itens incompletos pendentes', () => {
  const ok = { account_id: 'a', category_id: 'c', possible_duplicate: false };
  const items = [
    ...Array(8).fill(ok),
    ...Array(2).fill({ ...ok, possible_duplicate: true }),
    { ...ok, account_id: null },
    { ...ok, category_id: null },
  ];
  assert.deepEqual(safeBatch(items), Array(8).fill(ok));
  assert.equal(pendingReasons(items), '1 sem cartão · 1 sem categoria · 2 para revisar individualmente');
  assert.deepEqual(safeBatch(items.slice(8)), []);
});

test('virada de ano e fevereiro bissexto', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftDate('2028-01-31', 1), '2028-02-29');
  assert.deepEqual(monthBounds('2026-12'), ['2026-12-01', '2027-01-01']);
});
