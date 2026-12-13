import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Transaction } from '@/lib/transactions';
import type { Transfer } from '@/lib/transfers';
import { TransactionForm } from './TransactionForm';
import { TransactionView } from './TransactionView';
import { Pencil } from 'lucide-react';
import { TransferForm, type TransferDefaults } from './TransferForm';
import { Dialog } from './ui/dialog';
import { TransactionSheet } from './mobile/TransactionSheet';
import { useIsMobile } from '@/lib/useMediaQuery';

type Editing =
  | { kind: 'transaction'; transaction?: Transaction; readOnly?: boolean }
  | { kind: 'transfer'; transfer?: Transfer; defaults?: TransferDefaults }
  | null;

type Ctx = {
  openTransaction: (transaction?: Transaction) => void;
  openTransfer: (transfer?: Transfer, defaults?: TransferDefaults) => void;
  /** Uma tela pode assumir o atalho "N" (ex.: digitação rápida na tabela); null devolve ao diálogo. Shift+N sempre abre o diálogo. */
  setNewTransactionHandler: (handler: (() => void) | null) => void;
};

const TransactionDialogContext = createContext<Ctx>({
  openTransaction: () => {},
  openTransfer: () => {},
  setNewTransactionHandler: () => {},
});

export const useTransactionDialog = () => useContext(TransactionDialogContext);

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

// Diálogos de transação e transferência para o app inteiro; "N" abre nova transação
export function TransactionDialogProvider({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState<Editing>(null);
  const handlerRef = useRef<(() => void) | null>(null);
  const setNewTransactionHandler = useCallback((h: (() => void) | null) => {
    handlerRef.current = h;
  }, []);
  const openTransaction = useCallback(
    // Transação existente abre primeiro em modo leitura; o lápis libera a edição
    (transaction?: Transaction) => setEditing({ kind: 'transaction', transaction, readOnly: !!transaction }),
    [],
  );
  const openTransfer = useCallback(
    (transfer?: Transfer, defaults?: TransferDefaults) => setEditing({ kind: 'transfer', transfer, defaults }),
    [],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(e.target) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (handlerRef.current && !e.shiftKey) handlerRef.current();
      else setEditing({ kind: 'transaction' });
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // No modo leitura, "E" passa para a edição
  const viewing = editing?.kind === 'transaction' && editing.readOnly ? editing : null;
  useEffect(() => {
    if (!viewing) return;
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'e' || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      setEditing((cur) => (cur?.kind === 'transaction' ? { ...cur, readOnly: false } : cur));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewing]);

  const close = () => setEditing(null);
  const isMobile = useIsMobile();
  const title =
    editing?.kind === 'transfer'
      ? editing.transfer
        ? 'Editar transferência'
        : editing.defaults?.invoice
          ? 'Pagar fatura'
          : 'Nova transferência'
      : editing?.transaction
        ? editing.readOnly
          ? 'Transação'
          : 'Editar transação'
        : 'Nova transação';

  return (
    <TransactionDialogContext.Provider value={{ openTransaction, openTransfer, setNewTransactionHandler }}>
      {children}
      {/* Celular: formulário em tela cheia (redesenho de nov/2026) */}
      {isMobile && editing && (
        <TransactionSheet
          key={
            editing.kind === 'transaction'
              ? (editing.transaction?.id ?? 'new')
              : (editing.transfer?.id ?? 'new-transfer')
          }
          transaction={editing.kind === 'transaction' ? editing.transaction : undefined}
          transfer={editing.kind === 'transfer' ? editing.transfer : undefined}
          transferDefaults={editing.kind === 'transfer' ? editing.defaults : undefined}
          startAs={editing.kind === 'transfer' ? 'transfer' : undefined}
          onClose={close}
        />
      )}
      <Dialog
        open={!isMobile && editing !== null}
        onClose={close}
        title={title}
        className={editing?.kind === 'transaction' ? (editing.readOnly ? 'max-w-lg' : 'max-w-2xl') : undefined}
        actions={
          editing?.kind === 'transaction' && editing.readOnly ? (
            <button
              type="button"
              onClick={() => setEditing({ ...editing, readOnly: false })}
              aria-label="Editar"
              title="Editar (E)"
              className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-md p-1.5 [&_svg]:size-4"
            >
              <Pencil />
            </button>
          ) : undefined
        }
      >
        {editing?.kind === 'transaction' && editing.readOnly && editing.transaction && (
          <TransactionView transaction={editing.transaction} />
        )}
        {editing?.kind === 'transaction' && !editing.readOnly && (
          <TransactionForm key={editing.transaction?.id ?? 'new'} transaction={editing.transaction} onDone={close} />
        )}
        {editing?.kind === 'transfer' && (
          <TransferForm transfer={editing.transfer} defaults={editing.defaults} onDone={close} />
        )}
      </Dialog>
    </TransactionDialogContext.Provider>
  );
}
