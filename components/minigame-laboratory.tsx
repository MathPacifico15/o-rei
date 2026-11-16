import { useState } from 'react';
import Link from 'next/link';
import { minigames, type MiniGameDefinition } from '@/game/minigames';
import { MiniGameArena } from './minigame-arena';

/** Standalone practice surface. It never reads or writes the career save. */
export function MinigameLaboratory() {
  const [selected, setSelected] = useState<MiniGameDefinition | null>(null);
  return <main className="app-shell laboratory-shell">
    <section className="shop-wrap training-wrap">
      <header className="training-heading"><div><small>O REI · LABORATÓRIO ARCADE</small><h1>Treine os 13 minijogos</h1><p>Escolha um desafio. Os resultados deste laboratório não alteram a carreira.</p></div><Link className="training-close" href="/">VOLTAR AO JOGO</Link></header>
      <div className="training-catalog">{minigames.map((game,index)=><button className={`training-game ${game.exclusive?'training-game-world':''}`} key={game.id} onClick={()=>setSelected(game)}><span className="training-number">{String(index+1).padStart(2,'0')}</span><span><small>{game.exclusive?'MUNDIAIS':'DECISÕES DA CARREIRA'}</small><b>{game.name}</b><p>{game.description}</p></span><span className="training-arrow" aria-hidden="true">↗</span></button>)}</div>
    </section>
    {selected&&<MiniGameArena game={selected} context="treino" onClose={()=>setSelected(null)} onFinish={()=>setSelected(null)}/>}
  </main>;
}
