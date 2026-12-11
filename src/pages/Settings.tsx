import { useState, type FormEvent, type ReactNode } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { PluggyCards } from '@/components/PluggyCards';
import { PluggySetup } from '@/components/PluggySetup';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  useDeletePluggyCredentials,
  usePluggyCredentials,
  useSavePluggyCredentials,
  useTestPluggyCredentials,
} from '@/lib/imports';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/lib/useMediaQuery';
import { SettingsMobile } from './mobile/SettingsMobile';
import { useAppVersion, versionLabel } from '@/lib/appVersion';

const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function Settings() {
  if (useIsMobile()) return <SettingsMobile credentialsForm={<PluggyCredentialsForm />} />;
  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title="Configurações" />
      <Section
        title="Pluggy · credenciais da API"
        description="Client ID e Client Secret da sua aplicação no Pluggy (dashboard.pluggy.ai → Applications). O secret fica criptografado no servidor e não aparece mais depois de salvo."
      >
        <PluggyCredentialsForm />
      </Section>
      <Section title="Pluggy · conexões">
        <PluggySetup />
      </Section>
      <Section
        title="Pluggy · cartões"
        description="Os cartões de crédito de cada conexão. Vincule a um cartão do pocket ou crie um novo com os dados do banco: as compras de todos os finais (inclusive cartões virtuais) entram nele."
      >
        <PluggyCards />
      </Section>
      <AppVersionNote />
    </div>
  );
}

function AppVersionNote() {
  const version = useAppVersion();
  return <p className="text-muted-foreground text-xs">pocket {versionLabel(version)}</p>;
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="border-b pb-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function PluggyCredentialsForm() {
  const { data: creds, isLoading } = usePluggyCredentials();
  const save = useSavePluggyCredentials();
  const remove = useDeletePluggyCredentials();
  const test = useTestPluggyCredentials();
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Enquanto não editado, o campo mostra o Client ID salvo
  const idValue = clientId ?? creds?.client_id ?? '';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    test.reset();
    try {
      await save.mutateAsync({ clientId: idValue, clientSecret });
      setClientId(null);
      setClientSecret('');
      test.mutate();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  }

  if (isLoading) return <div className="bg-muted/50 h-24 animate-pulse rounded-md" />;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-[13px]">
        <dt className="text-muted-foreground">Situação</dt>
        <dd>
          {creds ? (
            <>
              Configurado <span className="text-muted-foreground">· secret termina em …{creds.secret_hint}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Não configurado</span>
          )}
        </dd>
        {creds && (
          <>
            <dt className="text-muted-foreground">Atualizado em</dt>
            <dd className="money">{when.format(new Date(creds.updated_at))}</dd>
            <dt className="text-muted-foreground">Teste</dt>
            <dd className={cn(test.isError && 'text-destructive', test.isSuccess && 'text-success')}>
              {test.isPending
                ? 'Testando…'
                : test.isError
                  ? test.error.message
                  : test.isSuccess
                    ? 'Conexão com o Pluggy ok'
                    : '—'}
            </dd>
          </>
        )}
      </dl>

      <form onSubmit={onSubmit} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Client ID" htmlFor="pg-client-id">
          <Input
            id="pg-client-id"
            className="font-mono text-xs"
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            autoComplete="off"
            spellCheck={false}
            value={idValue}
            onChange={(e) => setClientId(e.target.value)}
          />
        </Field>
        <Field label="Client Secret" htmlFor="pg-client-secret">
          <Input
            id="pg-client-secret"
            type="password"
            className="font-mono text-xs"
            placeholder={creds ? 'Em branco mantém o atual' : ''}
            autoComplete="new-password"
            spellCheck={false}
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </Field>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </Button>
      </form>
      {error && <p className="text-destructive -mt-2 text-xs">{error}</p>}

      {creds && (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
            Testar conexão
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className={cn('text-destructive hover:text-destructive', confirmRemove && 'bg-destructive/10')}
            onClick={() => (confirmRemove ? remove.mutate(undefined, { onSettled: () => setConfirmRemove(false) }) : setConfirmRemove(true))}
            onBlur={() => setConfirmRemove(false)}
            disabled={remove.isPending}
          >
            {confirmRemove ? 'Clique de novo para remover' : 'Remover credenciais'}
          </Button>
        </div>
      )}
    </div>
  );
}
