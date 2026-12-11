import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import type { Tables } from './database.types';

/*
 * Parâmetros: regras que SUGEREM a categoria das compras importadas
 * ("se o texto do banco contém / é igual a X, sugerir a categoria Y").
 * O banco grava a regra que serviu em import_items.suggested_rule_id; a categoria só
 * entra quando o usuário aceita a sugestão em Importações.
 * A escolha da regra aqui é a mesma do banco (migração 20261128130000_category_rules).
 */

export type RuleOp = 'contains' | 'equals';
export type CategoryRule = Omit<Tables<'category_rules'>, 'op'> & { op: RuleOp; suggested: number; accepted: number };

export const opLabel: Record<RuleOp, string> = { contains: 'contém', equals: 'é igual a' };

export const normalizeRuleText = (t: string | null | undefined) => (t ?? '').toUpperCase().trim();

/** Texto sem o sufixo de parcela ("LOJA 3/10" → "LOJA"), como o banco compara no "é igual a" */
const withoutInstallment = (t: string) => t.replace(/\s*\d+\s*\/\s*\d+\s*$/, '').trim();

export function ruleMatches(rule: Pick<CategoryRule, 'op' | 'pattern'>, text: string | null | undefined) {
  const pattern = normalizeRuleText(rule.pattern);
  if (!pattern) return false;
  const t = normalizeRuleText(text);
  return rule.op === 'equals' ? withoutInstallment(t) === pattern : t.includes(pattern);
}

/** A regra que vale para o texto: "é igual a" antes de "contém", textos longos antes dos curtos. */
export function pickRule<R extends Pick<CategoryRule, 'op' | 'pattern' | 'created_at'>>(rules: R[], text: string | null | undefined) {
  return rules
    .filter((r) => ruleMatches(r, text))
    .sort(
      (a, b) =>
        (a.op === 'equals' ? 0 : 1) - (b.op === 'equals' ? 0 : 1) ||
        b.pattern.length - a.pattern.length ||
        a.created_at.localeCompare(b.created_at),
    )[0];
}

export function useCategoryRules() {
  return useQuery({
    queryKey: ['category-rules'],
    queryFn: async (): Promise<CategoryRule[]> => {
      const [rules, stats] = await Promise.all([
        supabase.from('category_rules').select('*').order('created_at', { ascending: false }),
        supabase.from('category_rule_stats').select('*'),
      ]);
      if (rules.error) throw rules.error;
      if (stats.error) throw stats.error;
      const byId = new Map(stats.data.map((s) => [s.rule_id, s]));
      return rules.data.map((r) => ({
        ...r,
        op: r.op as RuleOp,
        suggested: byId.get(r.id)?.suggested ?? 0,
        accepted: byId.get(r.id)?.accepted ?? 0,
      }));
    },
  });
}

/** Textos das importações dos últimos 90 dias (sem repetir), para testar regras. */
export function useRecentImportTexts() {
  return useQuery({
    queryKey: ['imports', 'recent-texts'],
    queryFn: async () => {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from('import_items')
        .select('description, type, received_at')
        .gte('received_at', since)
        .order('received_at', { ascending: false })
        .limit(2000);
      if (error) throw error;
      const seen = new Map<string, { text: string; type: string; count: number }>();
      for (const r of data) {
        const text = withoutInstallment(normalizeRuleText(r.description));
        const cur = seen.get(text);
        if (cur) cur.count += 1;
        else seen.set(text, { text, type: r.type, count: 1 });
      }
      return [...seen.values()];
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  // Mudar regras refaz as sugestões das importações pendentes (no banco)
  return () =>
    Promise.all([qc.invalidateQueries({ queryKey: ['category-rules'] }), qc.invalidateQueries({ queryKey: ['imports'] })]);
}

export function useSaveCategoryRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (rule: { id?: string; op: RuleOp; pattern: string; category_id: string }) => {
      const values = { op: rule.op, pattern: normalizeRuleText(rule.pattern), category_id: rule.category_id };
      const { error } = rule.id
        ? await supabase.from('category_rules').update(values).eq('id', rule.id)
        : await supabase.from('category_rules').insert(values);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteCategoryRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('category_rules').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
