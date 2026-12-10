"use client";

import { CalendarDays, Heart, ShoppingBag, Trophy } from 'lucide-react';

export type CareerTab = 'career' | 'life' | 'shop' | 'archive';
const items = [
  { id: 'career', label: 'Carreira', Icon: CalendarDays },
  { id: 'life', label: 'Vida', Icon: Heart },
  { id: 'shop', label: 'Loja', Icon: ShoppingBag },
  { id: 'archive', label: 'Legado', Icon: Trophy },
] as const;

export function CareerNavigation({ active, onNavigate, disabled }: {
  active: CareerTab;
  onNavigate: (tab: CareerTab) => void;
  disabled: boolean;
}) {
  return <nav className="ore-nav" aria-label="Navegação da carreira">
    {items.map(({ id, label, Icon }) => <button key={id} type="button" disabled={disabled}
      aria-controls="career-content" aria-current={active === id ? 'page' : undefined} onClick={() => onNavigate(id)}>
      <Icon size={19} strokeWidth={1.75} aria-hidden="true" /><span>{label}</span>
    </button>)}
  </nav>;
}
