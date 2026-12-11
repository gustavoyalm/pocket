import type { Category } from './categories';
import { DEFAULT_COLOR } from './categories';
import { addDays } from './forecast';
import { isNewPurchase, type Transaction } from './transactions';

/**
 * Análise de uma fatura de cartão. Separa:
 *  • compras novas: feitas no período da fatura (à vista ou 1ª parcela) → contam para dias/horários
 *  • parcelas antigas: 2ª parcela em diante, de compras de faturas anteriores
 *  • créditos: estornos e devoluções (receitas no cartão), que abatem a fatura
 */

export type CategoryRow = {
  id: string;
  name: string;
  color: string;
  total: number;
  previous: number;
  count: number;
  children: { id: string; name: string; total: number; previous: number; count: number }[];
};

export type Merchant = { name: string; total: number; count: number };

export type InvoiceAnalysis = {
  total: number; // despesas − créditos
  expenses: number;
  credits: number;
  newPurchases: number;
  newCount: number;
  oldInstallments: number;
  oldInstallmentCount: number;
  newInstallmentPurchases: number; // compras parceladas iniciadas nesta fatura (valor da 1ª parcela)
  futureCommitted: number; // parcelas que ainda vão cair em faturas futuras
  avgTicket: number;
  previousTotal: number | null;
  categories: CategoryRow[];
  byDay: { date: string; total: number; count: number }[];
  byWeekday: { weekday: number; total: number; count: number }[];
  byHour: { label: string; range: string; total: number; count: number }[] | null;
  merchants: Merchant[];
  biggest: Transaction[];
  installments: Transaction[];
  insights: string[];
};

const isNew = isNewPurchase;
const weekdayNames = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const weekdayShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const brHour = new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' });
const hourBuckets = [
  { label: 'Madrugada', range: '0h–6h', from: 0, to: 6 },
  { label: 'Manhã', range: '6h–12h', from: 6, to: 12 },
  { label: 'Tarde', range: '12h–18h', from: 12, to: 18 },
  { label: 'Noite', range: '18h–24h', from: 18, to: 24 },
];

/** Nome do estabelecimento: tira sufixos de parcela ("PARC 02/10", "2/10") e espaços extras. */
export function merchantName(description: string) {
  return (
    description
      .replace(/\s*-?\s*(PARC(ELA)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Sem descrição'
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const money = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

export function analyzeInvoice({
  transactions,
  previous,
  categories,
  periodStart,
  periodEnd,
}: {
  transactions: Transaction[];
  previous: Transaction[] | null;
  categories: Category[];
  /** Primeiro e último dia do período de compras da fatura ("YYYY-MM-DD") */
  periodStart: string;
  periodEnd: string;
}): InvoiceAnalysis {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const creditsList = transactions.filter((t) => t.type === 'income');
  const sum = (l: Transaction[]) => l.reduce((s, t) => s + t.amount, 0);
  const fresh = expenses.filter(isNew);
  const old = expenses.filter((t) => !isNew(t));
  const installments = expenses
    .filter((t) => (t.installment_total ?? 0) > 1)
    .sort((a, b) => b.amount - a.amount);

  const expenseTotal = sum(expenses);
  const credits = sum(creditsList);
  const total = expenseTotal - credits;
  const previousTotal = previous
    ? sum(previous.filter((t) => t.type === 'expense')) - sum(previous.filter((t) => t.type === 'income'))
    : null;

  // Categorias (pai → sub), com a fatura anterior ao lado
  const byId = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, CategoryRow>();
  const add = (t: Transaction, key: 'total' | 'previous') => {
    const sub = byId.get(t.category_id ?? '');
    const parent = sub?.parent_id ? byId.get(sub.parent_id) : sub;
    const gid = parent?.id ?? 'none';
    let g = groups.get(gid);
    if (!g) {
      g = { id: gid, name: parent?.name ?? 'Sem categoria', color: parent?.color ?? DEFAULT_COLOR, total: 0, previous: 0, count: 0, children: [] };
      groups.set(gid, g);
    }
    g[key] += t.amount;
    if (key === 'total') g.count++;
    const sid = sub?.id ?? 'none';
    let c = g.children.find((x) => x.id === sid);
    if (!c) {
      c = { id: sid, name: sub && sub.parent_id ? sub.name : `${g.name} (geral)`, total: 0, previous: 0, count: 0 };
      g.children.push(c);
    }
    c[key] += t.amount;
    if (key === 'total') c.count++;
  };
  for (const t of expenses) add(t, 'total');
  for (const t of previous?.filter((x) => x.type === 'expense') ?? []) add(t, 'previous');
  const categoryRows = [...groups.values()]
    .filter((g) => g.total > 0)
    .map((g) => ({ ...g, children: g.children.filter((c) => c.total > 0).sort((a, b) => b.total - a.total) }))
    .sort((a, b) => b.total - a.total);

  // Dia a dia no período de compras (só compras novas; parcelas antigas não são gasto "deste" período)
  const dates = fresh.map((t) => t.date).sort();
  const start = dates[0] && dates[0] < periodStart ? dates[0] : periodStart;
  const end = dates.at(-1) && dates.at(-1)! > periodEnd ? dates.at(-1)! : periodEnd;
  const dayMap = new Map<string, { total: number; count: number }>();
  for (const t of fresh) {
    const d = dayMap.get(t.date) ?? { total: 0, count: 0 };
    d.total += t.amount;
    d.count++;
    dayMap.set(t.date, d);
  }
  const byDay: InvoiceAnalysis['byDay'] = [];
  for (let d = start, i = 0; d <= end && i < 62; d = addDays(d, 1), i++) {
    byDay.push({ date: d, ...(dayMap.get(d) ?? { total: 0, count: 0 }) });
  }

  const byWeekday = Array.from({ length: 7 }, (_, weekday) => ({ weekday, total: 0, count: 0 }));
  for (const t of fresh) {
    const [y, m, d] = t.date.split('-').map(Number);
    const w = byWeekday[new Date(y, m - 1, d).getDay()];
    w.total += t.amount;
    w.count++;
  }

  // Horário: só quando a maioria das compras tem hora (importadas do banco)
  const timed = fresh.filter((t) => t.purchased_at);
  const byHour =
    fresh.length > 0 && timed.length / fresh.length >= 0.5
      ? hourBuckets.map((b) => {
          const list = timed.filter((t) => {
            const h = Number(brHour.format(new Date(t.purchased_at!)));
            return h >= b.from && h < b.to;
          });
          return { label: b.label, range: b.range, total: sum(list), count: list.length };
        })
      : null;

  const merchantMap = new Map<string, Merchant>();
  for (const t of expenses) {
    const name = merchantName(t.description ?? '');
    const m = merchantMap.get(name) ?? { name, total: 0, count: 0 };
    m.total += t.amount;
    m.count++;
    merchantMap.set(name, m);
  }
  const merchants = [...merchantMap.values()].sort((a, b) => b.total - a.total);

  const futureCommitted = installments.reduce(
    (s, t) => s + t.amount * Math.max(0, (t.installment_total ?? 0) - (t.installment_number ?? 0)),
    0,
  );
  const newInstallmentPurchases = sum(installments.filter((t) => t.installment_number === 1));
  const biggest = [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 10);

  // Observações automáticas, das mais relevantes para as menos
  const insights: string[] = [];
  if (previousTotal !== null && previousTotal > 0) {
    const diff = (total - previousTotal) / previousTotal;
    if (Math.abs(diff) >= 0.05)
      insights.push(`A fatura ${diff > 0 ? 'subiu' : 'caiu'} ${pct(Math.abs(diff))} em relação à anterior (${money(previousTotal)}).`);
    else insights.push(`A fatura ficou praticamente igual à anterior (${money(previousTotal)}).`);
  }
  const topCat = categoryRows[0];
  if (topCat && expenseTotal > 0)
    insights.push(`${topCat.name} é a maior categoria: ${money(topCat.total)}, ${pct(topCat.total / expenseTotal)} dos gastos.`);
  const riser = categoryRows
    .filter((g) => g.previous > 0 && g.total - g.previous >= 100)
    .sort((a, b) => b.total - b.previous - (a.total - a.previous))[0];
  if (riser)
    insights.push(`${riser.name} foi a categoria que mais cresceu: +${money(riser.total - riser.previous)} (${pct((riser.total - riser.previous) / riser.previous)}).`);
  if (expenseTotal > 0 && old.length > 0)
    insights.push(`${pct(sum(old) / expenseTotal)} da fatura são parcelas de compras antigas (${money(sum(old))}).`);
  if (futureCommitted > 0)
    insights.push(`Parcelas desta fatura ainda comprometem ${money(futureCommitted)} nas próximas faturas.`);
  const topWeekday = [...byWeekday].sort((a, b) => b.total - a.total)[0];
  if (topWeekday.total > 0 && fresh.length >= 5)
    insights.push(`${weekdayNames[topWeekday.weekday][0].toUpperCase()}${weekdayNames[topWeekday.weekday].slice(1)} foi o dia da semana com mais gastos (${money(topWeekday.total)} em ${topWeekday.count} ${topWeekday.count === 1 ? 'compra' : 'compras'}).`);
  const topDay = [...byDay].sort((a, b) => b.total - a.total)[0];
  if (topDay?.total > 0) {
    const [, m, d] = topDay.date.split('-');
    insights.push(`O dia mais pesado foi ${d}/${m}: ${money(topDay.total)}.`);
  }
  const topMerchant = merchants[0];
  if (topMerchant && topMerchant.count > 1)
    insights.push(`Onde mais gastou: ${topMerchant.name} (${money(topMerchant.total)} em ${topMerchant.count} lançamentos).`);
  if (credits > 0) insights.push(`Estornos e créditos abateram ${money(credits)}.`);

  return {
    total,
    expenses: expenseTotal,
    credits,
    newPurchases: sum(fresh),
    newCount: fresh.length,
    oldInstallments: sum(old),
    oldInstallmentCount: old.length,
    newInstallmentPurchases,
    futureCommitted,
    avgTicket: fresh.length ? sum(fresh) / fresh.length : 0,
    previousTotal,
    categories: categoryRows,
    byDay,
    byWeekday,
    byHour,
    merchants,
    biggest,
    installments,
    insights,
  };
}
