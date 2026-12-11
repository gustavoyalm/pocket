import { Capacitor, registerPlugin } from '@capacitor/core';

/** Plugin local do APK (android/.../PocketPrintPlugin.java): manda a página atual para a impressão do Android. */
const PocketPrint = registerPlugin<{ print(opts: { name: string }): Promise<void> }>('PocketPrint');

/**
 * Imprimir / salvar PDF da página atual (usa o CSS @media print).
 * No navegador abre o diálogo de impressão; no APK, o serviço de impressão do Android ("Salvar como PDF").
 */
export function printPage(name = document.title) {
  if (Capacitor.isNativePlatform()) return PocketPrint.print({ name });
  window.print();
  return Promise.resolve();
}
