'use client';

import { useEffect, useState } from 'react';
import { situacao } from '@/lib/loja';

// "Aberto até 23:00" / "Abre amanhã às 14:00": depende do relógio de quem abre o site, então só é
// calculado no navegador (o HTML do servidor sai com a reserva). Atualiza a cada minuto.
export function Situacao({ className, reserva }: { className: string; reserva: string }) {
  const [s, setS] = useState<{ aberto: boolean; texto: string } | null>(null);
  useEffect(() => {
    const atualizar = () => setS(situacao());
    atualizar();
    const relogio = window.setInterval(atualizar, 60_000);
    return () => window.clearInterval(relogio);
  }, []);
  return <span className={`${className}${s?.aberto ? ' situacao--aberto' : ''}`}>{s?.texto ?? reserva}</span>;
}
