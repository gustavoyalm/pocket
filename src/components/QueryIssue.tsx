export function QueryIssue({ retry, children }: { retry: () => void; children: React.ReactNode }) {
  return (
    <div role="alert" className="bg-muted mx-4 my-3 flex items-center justify-between gap-3 rounded-xl px-4 text-sm">
      <span>{children}</span>
      <button type="button" className="text-primary min-h-11 shrink-0 font-medium" onClick={retry}>
        Tentar novamente
      </button>
    </div>
  );
}
