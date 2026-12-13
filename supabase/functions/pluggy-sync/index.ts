// Importação direta do Pluggy: busca as transações dos cartões de cada conexão
// (item do MeuPluggy) e grava na caixa de importação (ingest_import_items_for).
//
// Chamadas aceitas:
//  - Pelo app (botão "Sincronizar agora"): Authorization: Bearer <JWT do usuário> → só as conexões dele.
//  - Pelo agendamento (pg_cron): x-sync-secret: <segredo do Vault> → todas as conexões.
//  - Pelo app com { "acao": "testar" }: só confere se as credenciais do usuário autenticam no Pluggy.
//
// Credenciais do Pluggy: as de cada usuário (Configurações → Pluggy, guardadas no Vault).
// Sem elas, usa os secrets PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET da Edge Function.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm do próprio Supabase.
//
// Só cartões de crédito: conta corrente, saldo e débito nunca são buscados.
// A cada sincronização atualiza pluggy_cards (finais, limite, fechamento e vencimento de cada
// cartão, para o vínculo com o cartão do pocket) e guarda em pluggy_snapshots o retorno bruto
// dos cartões (faturas e transações de 12 meses).

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const PLUGGY = 'https://api.pluggy.ai';
const CHUNK = 500;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type PluggyItemRow = { id: string; user_id: string; item_id: string };
type Totals = { recebidos: number; novos: number; repetidos: number; ignorados: number; erros: unknown[] };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Quem está chamando: o agendamento (todas as conexões) ou um usuário (só as dele)
  let userId: string | null = null;
  const secret = req.headers.get('x-sync-secret');
  if (secret) {
    const { data } = await admin.rpc('verify_sync_secret', { p_secret: secret });
    if (data !== true) return json({ error: 'Não autorizado.' }, 401);
  } else {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    const { data } = token ? await admin.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'Não autorizado.' }, 401);
    userId = data.user.id;
  }

  const body = await req.json().catch(() => ({}));
  if (userId && body?.acao === 'testar') {
    const creds = await credentialsFor(admin, userId);
    if (!creds) return json({ error: 'Nenhuma credencial do Pluggy configurada.' }, 400);
    try {
      await pluggyAuth(creds.clientId, creds.clientSecret);
    } catch (e) {
      return json({ error: `O Pluggy recusou as credenciais: ${message(e)}` }, 400);
    }
    return json({ ok: true, origem: creds.origem });
  }

  let query = admin.from('pluggy_items').select('id, user_id, item_id');
  if (userId) query = query.eq('user_id', userId);
  const { data: rows, error } = await query;
  if (error) return json({ error: error.message }, 500);
  if (!rows?.length) return json({ conexoes: 0, mensagem: 'Nenhuma conexão do Pluggy cadastrada.' });

  // Uma autenticação por usuário, com as credenciais dele
  const byUser = new Map<string, PluggyItemRow[]>();
  for (const row of rows as PluggyItemRow[]) byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row]);

  const results = [];
  for (const [owner, items] of byUser) {
    const creds = await credentialsFor(admin, owner);
    let apiKey: string | null = null;
    let authError = creds ? null : 'Configure as credenciais do Pluggy em Configurações.';
    if (creds) {
      try {
        apiKey = await pluggyAuth(creds.clientId, creds.clientSecret);
      } catch (e) {
        authError = `Falha ao autenticar no Pluggy: ${message(e)}`;
      }
    }
    for (const row of items) {
      if (apiKey) {
        results.push(await syncItem(admin, apiKey, row));
      } else {
        await admin.from('pluggy_items').update({ last_sync_at: new Date().toISOString(), last_error: authError }).eq('id', row.id);
        results.push({ item: row.item_id, erro: authError });
      }
    }
  }
  // Chamada do app sem nenhuma credencial: explica em vez de listar erro por conexão
  if (userId && results.every((r) => 'erro' in r && r.erro === 'Configure as credenciais do Pluggy em Configurações.')) {
    return json({ error: 'Configure as credenciais do Pluggy em Configurações.' }, 400);
  }
  return json({ conexoes: rows.length, resultados: results });
});

/** Credenciais do usuário (Vault); sem elas, as da Edge Function. */
// deno-lint-ignore no-explicit-any
async function credentialsFor(admin: any, userId: string) {
  const { data, error } = await admin.rpc('get_pluggy_credentials_for', { p_user: userId });
  if (error) throw new Error(error.message);
  const row = data?.[0];
  if (row?.client_id && row?.client_secret) {
    return { clientId: row.client_id as string, clientSecret: row.client_secret as string, origem: 'usuario' };
  }
  const clientId = Deno.env.get('PLUGGY_CLIENT_ID');
  const clientSecret = Deno.env.get('PLUGGY_CLIENT_SECRET');
  return clientId && clientSecret ? { clientId, clientSecret, origem: 'servidor' } : null;
}

// deno-lint-ignore no-explicit-any
async function syncItem(admin: any, apiKey: string, row: PluggyItemRow) {
  const totals: Totals = { recebidos: 0, novos: 0, repetidos: 0, ignorados: 0, erros: [] };
  try {
    // Situação da conexão no Pluggy (o MeuPluggy atualiza o banco sozinho a cada 24h)
    const item = await pluggy(apiKey, `/items/${row.item_id}`);
    await admin
      .from('pluggy_items')
      .update({ bank_status: item.status ?? null, bank_updated_at: item.lastUpdatedAt ?? null })
      .eq('id', row.id);

    // Busca desde o que vier antes: a janela da importação ou 12 meses (para o retrato)
    const dateFrom = [await windowStart(admin, row.user_id), monthsAgo(12)].sort()[0];
    const accounts = (await pluggy(apiKey, `/accounts?itemId=${row.item_id}&type=CREDIT`)).results ?? [];
    // deno-lint-ignore no-explicit-any
    const cards = accounts.filter((a: any) => a.subtype === 'CREDIT_CARD');
    const snapshot: { item: unknown; accounts: unknown[] } = { item, accounts: [] };

    for (const card of cards) {
      const txs = await allTransactions(apiKey, card.id, dateFrom);
      const bills = await pluggy(apiKey, `/bills?accountId=${card.id}`).then((r) => r.results ?? [], () => []);
      snapshot.accounts.push({ ...card, bills, transactions: txs });

      // Final do cartão da conta, para transações sem cardNumber
      const accountFinal = String(card.number ?? '').replace(/\D/g, '').slice(-4) || null;
      await saveCard(admin, row, card, bills, txs, accountFinal);

      const items = withInvoices(withPurchaseTime(withSpreadInstallments(txs)), bills).map((t) => {
        const meta = { ...(t.creditCardMetadata ?? {}) };
        if (!meta.cardNumber && accountFinal) meta.cardNumber = accountFinal;
        return { ...t, creditCardMetadata: meta };
      });

      for (let i = 0; i < items.length; i += CHUNK) {
        const { data, error } = await admin.rpc('ingest_import_items_for', {
          p_user: row.user_id,
          p_items: items.slice(i, i + CHUNK),
        });
        if (error) throw new Error(error.message);
        totals.recebidos += data.recebidos;
        totals.novos += data.novos;
        totals.repetidos += data.repetidos;
        totals.ignorados += data.ignorados_antes_do_inicio + data.ignorados_pagamento_fatura;
        totals.erros.push(...data.erros);
      }
    }

    await admin
      .from('pluggy_snapshots')
      .upsert({ pluggy_item_id: row.id, user_id: row.user_id, taken_at: new Date().toISOString(), payload: snapshot });

    await admin
      .from('pluggy_items')
      .update({ last_sync_at: new Date().toISOString(), last_success_at: new Date().toISOString(), last_result: { ...totals, cartoes: cards.length }, last_error: null })
      .eq('id', row.id);
    return { item: row.item_id, cartoes: cards.length, ...totals };
  } catch (e) {
    await admin
      .from('pluggy_items')
      .update({ last_sync_at: new Date().toISOString(), last_error: message(e) })
      .eq('id', row.id);
    return { item: row.item_id, erro: message(e) };
  }
}

/**
 * Guarda o cartão em pluggy_cards (sem mexer no vínculo). Finais: o do cartão, os adicionais e
 * todos os que aparecem nas transações (cartões virtuais não vêm na lista de adicionais).
 * Fechamento: o dia da última fatura fechada. Vencimento: o dia mais comum das últimas faturas.
 */
// deno-lint-ignore no-explicit-any
async function saveCard(admin: any, row: PluggyItemRow, card: any, bills: any[], txs: any[], accountFinal: string | null) {
  const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-4);
  const finals = [
    accountFinal,
    ...(card.creditData?.additionalCards ?? []).map((c: { number?: string }) => digits(c.number)),
    ...txs.map((t) => digits(t.creditCardMetadata?.cardNumber)),
  ].filter((f): f is string => !!f);

  const day = (iso: string) => Number(iso.slice(8, 10));
  const closed = bills.filter((b) => b.billClosingDate).sort((a, b) => b.billClosingDate.localeCompare(a.billClosingDate));
  // Vencimento: o dia mais comum entre as 3 últimas faturas (o banco pode ter mudado o dia: o Inter
  // passou de 15 para 12; e adia para o dia útil seguinte, então uma fatura isolada pode cair em 16, 17...)
  const recent = bills
    .filter((b) => b.dueDate)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    .slice(0, 3);
  const dueDays = new Map<number, number>();
  for (const b of recent) dueDays.set(day(b.dueDate), (dueDays.get(day(b.dueDate)) ?? 0) + 1);
  // Empate: o da fatura mais recente (Map mantém a ordem de inserção)
  const due =
    [...dueDays].sort((a, b) => b[1] - a[1])[0]?.[0] ??
    (card.creditData?.balanceDueDate ? day(card.creditData.balanceDueDate) : null);

  const { error } = await admin.from('pluggy_cards').upsert(
    {
      user_id: row.user_id,
      pluggy_item_id: row.id,
      pluggy_account_id: card.id,
      name: card.name ?? null,
      brand: card.creditData?.brand ?? null,
      finals: [...new Set(finals)],
      credit_limit: card.creditData?.creditLimit ?? null,
      closing_day: closed[0] ? day(closed[0].billClosingDate) : null,
      due_day: due,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,pluggy_account_id' },
  );
  if (error) throw new Error(error.message);
}

// Meia-noite UTC ou de Brasília: data sem horário
const NO_TIME = /T(00:00:00(\.\d+)?|03:00:00\.000)Z$/;
const DAY = 86_400_000;
const brDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
/** Dia ("YYYY-MM-DD") de uma data do Pluggy: sem horário fica como veio; com horário, no fuso de Brasília. */
const localDay = (v: unknown) => {
  const s = String(v ?? '');
  if (!s) return null;
  return NO_TIME.test(s) || s.length === 10 ? s.slice(0, 10) : brDay.format(new Date(s));
};

/**
 * Fatura de cada transação ("billForecastDate", mês do vencimento) pelas faturas reais do cartão:
 * a primeira fatura que fecha DEPOIS do dia em que o banco lançou a transação.
 *
 * Cada banco preenche billForecastDate de um jeito: o Nubank manda o mês do vencimento (o que
 * queremos); o Inter manda o mês da compra. Por isso o campo do banco só é usado quando bate com as
 * faturas reais em pelo menos 90% das transações que já têm fatura fechada. Senão, vale o cálculo:
 * pela fatura real quando ela já fechou; sem ela (fatura aberta), o campo é removido e o banco
 * calcula pelo fechamento e vencimento do cartão.
 */
// deno-lint-ignore no-explicit-any
function withInvoices(txs: any[], bills: any[]) {
  const closings = bills
    .filter((b) => b.billClosingDate && b.dueDate)
    .map((b) => ({ closing: String(b.billClosingDate).slice(0, 10), due: String(b.dueDate).slice(0, 7) }))
    .sort((a, b) => a.closing.localeCompare(b.closing));
  if (!closings.length) return txs;

  const fromBills = (date: string | null) => (date ? closings.find((b) => b.closing > date)?.due ?? null : null);
  const rows = txs.map((t) => ({ t, computed: fromBills(localDay(t.date)), bank: t.creditCardMetadata?.billForecastDate ?? null }));

  const comparable = rows.filter((r) => r.computed && r.bank);
  const agree = comparable.filter((r) => r.computed === r.bank).length;
  if (comparable.length > 0 && agree / comparable.length >= 0.9) return txs;

  return rows.map(({ t, computed }) => {
    const meta = { ...(t.creditCardMetadata ?? {}) };
    if (computed) meta.billForecastDate = computed;
    else delete meta.billForecastDate;
    return { ...t, creditCardMetadata: meta };
  });
}

/** Soma meses a uma data do Pluggy ("2026-11-25T19:17:18.000Z" ou "2026-11-25"), mantendo o horário */
function shiftMonths(v: string, months: number) {
  const [, y, m, d, rest] = v.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/) ?? [];
  if (!y) return v;
  const target = new Date(Date.UTC(Number(y), Number(m) - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const day = String(Math.min(Number(d), last)).padStart(2, '0');
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${day}${rest}`;
}

/**
 * O Inter manda as parcelas futuras de uma compra todas de uma vez e TODAS com a data da compra
 * (o Nubank manda cada parcela com a data já no mês dela). Sem ajuste, todas caíam na mesma fatura e
 * a parcela 2 parecia uma compra de um mês antes (não se juntava às outras).
 * Regra: parcelas irmãs (mesma compra: purchaseDate, loja e nº de parcelas) que chegam com a MESMA
 * data → a parcela n vai para data + (n − 1) meses. Parcelas que já vêm com datas diferentes ficam como estão.
 */
// deno-lint-ignore no-explicit-any
function withSpreadInstallments(txs: any[]) {
  // deno-lint-ignore no-explicit-any
  const info = (t: any) => {
    const m = t.creditCardMetadata ?? {};
    const total = Number(m.totalInstallments) || 0;
    const n = Number(m.installmentNumber) || 0;
    if (total < 2 || n < 1 || !m.purchaseDate) return null;
    return { n, key: [t.accountId, m.purchaseDate, total, baseDescription(t.description)].join('|') };
  };
  // deno-lint-ignore no-explicit-any
  const groups = new Map<string, { n: number; t: any }[]>();
  for (const t of txs) {
    const i = info(t);
    if (i) groups.set(i.key, [...(groups.get(i.key) ?? []), { n: i.n, t }]);
  }
  // deno-lint-ignore no-explicit-any
  const shifted = new Map<any, string>();
  for (const list of groups.values()) {
    const numbers = new Set(list.map((x) => x.n));
    const sameDate = new Set(list.map((x) => String(x.t.date))).size === 1;
    if (numbers.size < 2 || !sameDate) continue;
    for (const { n, t } of list) if (n > 1) shifted.set(t, shiftMonths(String(t.date), n - 1));
  }
  return txs.map((t) => (shifted.has(t) ? { ...t, date: shifted.get(t) } : t));
}

const baseDescription = (d: unknown) => String(d ?? '').replace(/\s*\d+\s*\/\s*\d+\s*$/, '').trim().toLowerCase();

/**
 * Data e hora da compra em "purchasedAt". O Pluggy manda o horário em campos diferentes:
 * transactionDateTime (pendentes), purchaseDate (parceladas) ou date (à vista lançadas).
 * Parcelas futuras às vezes vêm sem horário: herdam o de outra parcela da mesma compra
 * (mesma loja, nº de parcelas e valor, compra até 3 dias de diferença).
 */
// deno-lint-ignore no-explicit-any
function withPurchaseTime(txs: any[]) {
  // deno-lint-ignore no-explicit-any
  const own = (t: any): string | null =>
    [t.creditCardMetadata?.transactionDateTime, t.creditCardMetadata?.purchaseDate, t.date].find(
      (v) => typeof v === 'string' && !NO_TIME.test(v),
    ) ?? null;
  // deno-lint-ignore no-explicit-any
  const installments = (t: any) => {
    const m = t.creditCardMetadata ?? {};
    const parsed = String(t.description ?? '').match(/(\d+)\s*\/\s*(\d+)\s*$/);
    const total = Number(m.totalInstallments) > 1 ? Number(m.totalInstallments) : parsed ? Number(parsed[2]) : 0;
    const n = Number(m.installmentNumber) > 0 ? Number(m.installmentNumber) : parsed ? Number(parsed[1]) : 1;
    return { total, n };
  };

  const timed = txs.map((t) => ({ t, at: own(t), ...installments(t), base: baseDescription(t.description) }));
  return timed.map((x) => {
    if (x.at || x.total < 2) return { ...x.t, purchasedAt: x.at };
    // Dia esperado da compra: o da parcela menos (n - 1) meses
    const expected = new Date(`${String(x.t.date).slice(0, 10)}T12:00:00Z`);
    expected.setUTCMonth(expected.getUTCMonth() - (x.n - 1));
    const sibling = timed
      .filter(
        (o) =>
          o.at &&
          o.total === x.total &&
          o.base === x.base &&
          Math.abs(Math.abs(Number(o.t.amount)) - Math.abs(Number(x.t.amount))) <= 0.01 * x.total &&
          Math.abs(new Date(o.at).getTime() - expected.getTime()) <= 3 * DAY,
      )
      .sort((a, b) => Math.abs(new Date(a.at!).getTime() - expected.getTime()) - Math.abs(new Date(b.at!).getTime() - expected.getTime()))[0];
    return { ...x.t, purchasedAt: sibling?.at ?? null };
  });
}

/**
 * Desde quando buscar: 2 meses antes da fatura mais antiga que o usuário quer importar
 * (compras de uma fatura podem ser bem anteriores a ela). O corte fino fica no banco.
 */
// deno-lint-ignore no-explicit-any
async function windowStart(admin: any, userId: string) {
  const { data } = await admin
    .from('accounts')
    .select('import_since')
    .eq('user_id', userId)
    .eq('type', 'credit_card')
    .not('import_since', 'is', null)
    .order('import_since', { ascending: true })
    .limit(1);
  const since = data?.[0]?.import_since ? new Date(`${data[0].import_since}T12:00:00Z`) : new Date();
  since.setUTCDate(1);
  since.setUTCMonth(since.getUTCMonth() - 2);
  return since.toISOString().slice(0, 10);
}

function monthsAgo(n: number) {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 10);
}

// deno-lint-ignore no-explicit-any
async function allTransactions(apiKey: string, accountId: string, dateFrom: string): Promise<any[]> {
  const out = [];
  let path: string | null = `/v2/transactions?accountId=${accountId}&dateFrom=${dateFrom}`;
  // "next" já vem pronto como query string (?accountId=...&after=...)
  for (let page = 0; path && page < 100; page++) {
    const res = await pluggy(apiKey, path);
    out.push(...(res.results ?? []));
    path = res.next ? `/v2/transactions${res.next}` : null;
  }
  return out;
}

async function pluggyAuth(clientId: string, clientSecret: string) {
  const res = await fetch(`${PLUGGY}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()).apiKey as string;
}

async function pluggy(apiKey: string, path: string) {
  const res = await fetch(`${PLUGGY}${path}`, { headers: { 'X-API-KEY': apiKey } });
  if (!res.ok) throw new Error(`Pluggy ${path.split('?')[0]}: ${res.status} ${await res.text()}`);
  return await res.json();
}

function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
