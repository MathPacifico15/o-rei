import React from 'react';
import {createRoot} from 'react-dom/client';
import {MiniGameArena} from '../components/minigame-arena';
import {minigames} from '../game/minigames';
import {createRound} from '../game/minigame-engine';

const game = minigames.find((item) => item.mode === 'shot')!;
const round = {...createRound('shot', 12, 'standard', 1), done: true, won: true};
localStorage.setItem(`o-rei:attempt:career-feedback:${game.id}:12`, JSON.stringify({round, phase: 'playing', difficulty: 'standard'}));
const element = document.createElement('div');
document.body.appendChild(element);
createRoot(element).render(<MiniGameArena game={game} seed={12} context="career-feedback" autoStart onFinish={() => { element.dataset.finished = 'yes'; }}/>);

const codeGame = minigames.find((item) => item.mode === 'code')!;
const stage = createRound('code', 13, 'standard', 2);
localStorage.setItem(`o-rei:attempt:career-code:${codeGame.id}:13`, JSON.stringify({round: stage, phase: 'playing', difficulty: 'standard'}));
const codeElement = document.createElement('div');
document.body.appendChild(codeElement);
createRoot(codeElement).render(<MiniGameArena game={codeGame} seed={13} context="career-code" autoStart onFinish={() => { codeElement.dataset.finished = 'yes'; }}/>);
