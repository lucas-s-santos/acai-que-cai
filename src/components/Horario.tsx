'use client';

import { useEffect, useState } from 'react';
import { LOJA, type Loja } from '@/lib/loja';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// semana começando na segunda; o dia de hoje (no relógio de quem abre o site) fica em destaque
export function Horario() {
  const [hoje, setHoje] = useState<number | null>(null);
  useEffect(() => {
    const relogio = window.setTimeout(() => setHoje(new Date().getDay()), 0);
    return () => window.clearTimeout(relogio);
  }, []);
  return (
    <ul className="onde__horario">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = LOJA.horario[d as keyof Loja['horario']];
        return (
          <li key={d} className={d === hoje ? 'hoje' : undefined}>
            <span>{DIAS[d]}</span><span>{h ? `${h[0]} – ${h[1]}` : 'Fechado'}</span>
          </li>
        );
      })}
    </ul>
  );
}
