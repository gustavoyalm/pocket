import { addDays } from './forecast';
import { supabase } from './supabase';
import type { ImportItem } from './imports';
import { formatMoney } from './utils';

export async function reviewDuplicate(item: ImportItem, card: string) {
  if (!item.date || !item.account_id || !item.type) throw new Error('Confira os dados da compra.');
  const { data, error } = await supabase
    .from('transactions')
    .select('date,description,amount,id')
    .eq('account_id', item.account_id)
    .eq('type', item.type)
    .eq('amount', item.amount)
    .gte('date', addDays(item.date, -3))
    .lte('date', addDays(item.date, 3));
  if (error) throw new Error('Falha ao comparar lançamentos. Tente novamente.');
  const describe = (date: string, title: string | null) =>
    [date.split('-').reverse().join('/'), title || 'Sem descrição', formatMoney(item.amount)].join(' · ');
  return window.confirm(
    [
      'Possível duplicata em ' + card,
      'Importação — ' + describe(item.date, item.description),
      ...data.filter((t) => t.id !== item.transaction_id).map((t) => 'Já lançado — ' + describe(t.date, t.description)),
      'Confirmar que é uma compra diferente e aprovar?',
    ].join('\n\n'),
  );
}
