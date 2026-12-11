import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, CalendarClock, CreditCard, PieChart, Tags, type LucideProps } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/lib/useMediaQuery';
import { ReportsHubMobile } from './mobile/ReportsHubMobile';

type ReportCard = {
  to: string;
  title: string;
  description: string;
  icon: ComponentType<LucideProps>;
  /** Relatório da tela antiga (abre lá até ser refeito aqui) */
  legacy?: boolean;
  isNew?: boolean;
};

const sections: { title: string; description: string; reports: ReportCard[] }[] = [
  {
    title: 'Cartões',
    description: 'Entenda para onde foi cada fatura.',
    reports: [
      {
        to: '/relatorios-2/fatura',
        title: 'Analisador de fatura',
        description: 'Escolha uma fatura e veja categorias, dias e horários de compra, estabelecimentos, parcelas e o que mudou desde a anterior.',
        icon: CreditCard,
        isNew: true,
      },
    ],
  },
  {
    title: 'Gastos e receitas',
    description: 'Visões por período.',
    reports: [
      {
        to: '/relatorios',
        title: 'Por categoria',
        description: 'Categorias e subcategorias no período, com variação em relação ao período anterior.',
        icon: PieChart,
        legacy: true,
      },
      {
        to: '/relatorios?r=mensal',
        title: 'Evolução mensal',
        description: 'Receitas, despesas e resultado mês a mês, por data da compra ou saída do caixa.',
        icon: BarChart3,
        legacy: true,
      },
      {
        to: '/relatorios?r=tags',
        title: 'Por tag',
        description: 'Quanto foi gasto em cada tag no período.',
        icon: Tags,
        legacy: true,
      },
    ],
  },
  {
    title: 'Planejamento',
    description: 'O que ainda vai sair.',
    reports: [
      {
        to: '/relatorios?r=a-pagar',
        title: 'Contas a pagar',
        description: 'Contas e faturas pendentes, mês a mês, com destaque para os meses mais pesados.',
        icon: CalendarClock,
        legacy: true,
      },
    ],
  },
];

/** Relatórios 2.0: catálogo de relatórios em cards; cada um abre na própria tela. */
export default function ReportsHub() {
  return useIsMobile() ? <ReportsHubMobile /> : <ReportsHubDesktop />;
}

function ReportsHubDesktop() {
  return (
    <div className="space-y-6">
      <PageHeader title="Relatórios 2.0">
        <span className="text-muted-foreground text-xs">Escolha um relatório para gerar</span>
      </PageHeader>

      {sections.map((s) => (
        <section key={s.title} className="space-y-2">
          <div className="flex items-baseline gap-3">
            <h2 className="text-sm font-medium">{s.title}</h2>
            <p className="text-muted-foreground text-xs">{s.description}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {s.reports.map((r) => (
              <Link
                key={r.to}
                to={r.to}
                className={cn(
                  'group bg-card hover:border-primary/50 flex min-h-36 flex-col rounded-lg border p-4 transition-colors',
                  'focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="bg-primary/10 text-primary flex size-9 items-center justify-center rounded-md">
                    <r.icon className="size-[18px]" />
                  </span>
                  {r.isNew && (
                    <span className="bg-primary/10 text-primary rounded px-1.5 py-0.5 text-[10px] font-medium">Novo</span>
                  )}
                  {r.legacy && (
                    <span className="text-muted-foreground rounded border px-1.5 py-0.5 text-[10px]" title="Abre na tela de Relatórios atual">
                      versão atual
                    </span>
                  )}
                </div>
                <p className="mt-3 text-sm font-medium">{r.title}</p>
                <p className="text-muted-foreground mt-1 line-clamp-3 text-xs">{r.description}</p>
                <span className="text-primary mt-auto flex items-center gap-1 pt-3 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  Abrir <ArrowRight className="size-3" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
