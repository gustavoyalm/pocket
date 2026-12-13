type Candidate = { account_id: string | null; category_id: string | null; possible_duplicate: boolean | null };

export function ready(item: Candidate) {
  return !!item.account_id && !!item.category_id;
}

export function safeBatch<T extends Candidate>(items: T[]) {
  return items.filter((item) => ready(item) && !item.possible_duplicate);
}

export function pendingReasons(items: Candidate[]) {
  return [
    [items.filter((i) => !i.account_id).length, 'sem cartão'],
    [items.filter((i) => !i.category_id).length, 'sem categoria'],
    [items.filter((i) => i.possible_duplicate).length, 'para revisar individualmente'],
  ]
    .filter(([count]) => count)
    .map((pair) => pair.join(' '))
    .join(' · ');
}
