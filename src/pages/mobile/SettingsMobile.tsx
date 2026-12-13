import { isNative, hideWidgets } from '@/lib/widget';
import { useState, type ReactNode } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Dot, MGroupLabel, MHeader, MList, MNote, MOutlineButton, invoiceLabel } from '@/components/mobile/m';
import { PluggyCards } from '@/components/PluggyCards';
import { PluggySetup } from '@/components/PluggySetup';
import { Dialog } from '@/components/ui/dialog';
import { useAccounts } from '@/lib/accounts';
import { useAppVersion, versionLabel } from '@/lib/appVersion';
import { usePluggyCards, usePluggyCredentials, usePluggyItems, useSyncPluggy, useTestPluggyCredentials } from '@/lib/imports';
import { cn } from '@/lib/utils';

function ago(ts: string | null | undefined) {
  if (!ts) return 'nunca sincronizado';
  const min = Math.round((Date.now() - Date.parse(ts)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

const needsLogin = (status: string | null) => /LOGIN_ERROR|OUTDATED|WAITING_USER_INPUT/.test(status ?? '');

/** Configurações no celular: Open Finance (Pluggy) em linhas; os formulários abrem em diálogo. */
export function SettingsMobile({ credentialsForm }: { credentialsForm: ReactNode }) {
  const { data: creds } = usePluggyCredentials();
  const { data: items } = usePluggyItems();
  const { data: pcards } = usePluggyCards();
  const { data: accounts } = useAccounts();
  const [hidden, setHidden] = useState(() => localStorage.getItem('hideWidgets') === 'true');
  const [privacyError, setPrivacyError] = useState(false);
  const test = useTestPluggyCredentials();
  const sync = useSyncPluggy();
  const [dialog, setDialog] = useState<'creds' | 'items' | 'cards' | null>(null);
  const version = useAppVersion();

  const account = (id: string | null) => accounts?.find((a) => a.id === id);

  return (
    <div>
      <MHeader title="Configurações" back="/mais" />

      {isNative && <section className="px-5">
        <label className="flex min-h-12 items-center justify-between text-sm">Ocultar valores nos widgets
          <input type="checkbox" checked={hidden} onChange={async e => {
            const next = e.target.checked;
            try { await hideWidgets(next); setHidden(next); setPrivacyError(false); }
            catch { setPrivacyError(true); }
          }} />
        </label>
        {privacyError && <p role="alert">Não foi possível atualizar os widgets.</p>}
      </section>}
      <section className="mt-2">
        <MGroupLabel
          right={
            <span className={cn('flex items-center gap-1.5 text-[13px]', creds ? 'text-success' : 'text-muted-foreground')}>
              <Dot color={creds ? 'var(--success)' : '#8e8e93'} className="size-1.5" />
              {creds ? 'Conectado' : 'Não configurado'}
            </span>
          }
        >
          Open Finance · Pluggy
        </MGroupLabel>
        <MList variant="group" className="mb-0">
        <div className="flex h-[52px] items-center justify-between border-t px-5">
          <span className="text-[15px]">Client ID</span>
          <span className="text-muted-foreground font-mono text-sm">
            {creds ? `${creds.client_id.slice(0, 4)}…${creds.client_id.slice(-4)}` : '—'}
          </span>
        </div>
        <div className="flex h-[52px] items-center justify-between border-t px-5">
          <span className="text-[15px]">Client Secret</span>
          <span className="text-muted-foreground font-mono text-sm">{creds ? `••••••${creds.secret_hint}` : '—'}</span>
        </div>
        </MList>
        <div className="flex gap-2 px-4 pt-3">
          {creds && (
            <MOutlineButton disabled={test.isPending} onClick={() => test.mutate()}>
              {test.isPending ? 'Testando…' : 'Testar conexão'}
            </MOutlineButton>
          )}
          <MOutlineButton onClick={() => setDialog('creds')}>{creds ? 'Trocar credenciais' : 'Configurar'}</MOutlineButton>
        </div>
        {(test.isSuccess || test.isError) && (
          <p className={cn('mx-5 mt-2 text-xs', test.isError ? 'text-destructive' : 'text-success')}>
            {test.isError ? test.error.message : 'Conexão com o Pluggy ok'}
          </p>
        )}
        <MNote className="mx-5 mt-2">O secret fica criptografado no servidor; aqui só aparecem os 4 últimos caracteres.</MNote>
      </section>

      <section className="mt-6">
        <MGroupLabel
          right={
            <button type="button" onClick={() => setDialog('items')} className="text-primary text-[13px]">
              + Item ID
            </button>
          }
        >
          Conexões com bancos
        </MGroupLabel>
        <MList variant="group" className="mb-0">
        {items?.map((i) => {
          const r = i.last_result as { novos?: number } | null;
          const warn = !!i.last_error || needsLogin(i.bank_status);
          return (
            <div key={i.id} className="flex min-h-16 items-center gap-3 border-t px-5 py-2.5">
              <Dot color={warn ? 'var(--warning)' : 'var(--success)'} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{i.label || 'Sem nome'}</p>
                <p className={cn('text-xs leading-[17px]', warn ? 'text-warning' : 'text-muted-foreground')}>
                  {warn
                    ? `Último sucesso ${ago(i.last_success_at)} · Falha ${ago(i.last_sync_at)} · ${needsLogin(i.bank_status) ? 'o banco pediu novo login' : i.last_error}`
                    : `Sincronizado ${ago(i.last_success_at)}${r?.novos ? ` · ${r.novos} ${r.novos === 1 ? 'compra nova' : 'compras novas'}` : ''}`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Sincronizar agora"
                disabled={sync.isPending}
                onClick={() => sync.mutate()}
                className="text-muted-foreground flex size-10 items-center justify-center"
              >
                <RefreshCw className={cn('size-5', sync.isPending && 'animate-spin')} />
              </button>
            </div>
          );
        })}
        {!items?.length && <MNote className="border-t px-5 py-4">Nenhuma conexão cadastrada.</MNote>}
        </MList>
        {sync.error && <p className="text-destructive mx-5 mt-2 text-xs">{sync.error.message}</p>}
        <MNote className="mx-5 mt-2">Sincroniza sozinho a cada 6 horas.</MNote>
      </section>

      <section className="mt-6">
        <MGroupLabel>Cartões do banco → cartões do pocket</MGroupLabel>
        <MList variant="group" className="mb-0">
        {pcards?.map((c) => {
          const linked = account(c.account_id);
          const since = linked?.import_since?.slice(0, 7);
          return (
            <button key={c.id} type="button" onClick={() => setDialog('cards')} className="active:bg-muted block w-full border-t px-5 py-3 text-left">
              <p className="flex flex-wrap items-center gap-x-2 text-[15px]">
                <span className="text-muted-foreground">
                  {c.name ?? 'Cartão'} {c.finals.length > 0 && `••${c.finals[0]}`}
                </span>
                <ArrowRight className="text-muted-foreground size-4" />
                {linked ? (
                  <span className="flex items-center gap-1.5">
                    <Dot color={linked.color} />
                    {linked.name}
                  </span>
                ) : (
                  <span className="text-warning">Sem vínculo</span>
                )}
              </p>
              <MNote className="mt-0.5">
                {linked
                  ? [
                      c.closing_day && `fecha ${c.closing_day}`,
                      c.due_day && `vence ${c.due_day}`,
                      c.credit_limit != null && `limite ${Number(c.credit_limit).toLocaleString('pt-BR')}`,
                      since && `importa desde ${invoiceLabel(since)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Escolha um cartão do pocket para importar estas compras'}
              </MNote>
            </button>
          );
        })}
        {!pcards?.length && <MNote className="border-t px-5 py-4">Os cartões aparecem aqui depois da primeira sincronização.</MNote>}
        </MList>
      </section>

      <section className="mt-6">
        <MGroupLabel>Sobre</MGroupLabel>
        <MList variant="group">
          <MNote className="px-5 py-4">pocket {versionLabel(version)}</MNote>
        </MList>
      </section>

      <Dialog open={dialog === 'creds'} onClose={() => setDialog(null)} title="Credenciais do Pluggy">
        {credentialsForm}
      </Dialog>
      <Dialog open={dialog === 'items'} onClose={() => setDialog(null)} title="Conexões do Pluggy">
        <PluggySetup />
      </Dialog>
      <Dialog open={dialog === 'cards'} onClose={() => setDialog(null)} title="Cartões do Pluggy">
        <PluggyCards />
      </Dialog>
    </div>
  );
}
