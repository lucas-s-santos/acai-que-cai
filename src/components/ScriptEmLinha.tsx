// Script que roda enquanto o HTML é lido (antes da 1ª pintura). No cliente vira text/plain: o React
// não reexecuta nem reclama do <script> na hidratação (ver docs: preventing-flash-before-hydration).
export function ScriptEmLinha({ codigo }: { codigo: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: codigo }}
    />
  );
}
