'use client';

import { useEffect, useRef } from 'react';

export const PLAYTEST_KEY = 'o-rei:playtest:v1';
const initialTimes = { opening: 0, calendar: 0, reading: 0, minigame: 0, worldCup: 0, optional: 0, ending: 0 };
type Phase = keyof typeof initialTimes;
export interface PlaytestSession {
  startedAt: number;
  updatedAt: number;
  completed: boolean;
  fromCreation: boolean;
  endReason?: 'retired' | 'left';
  years: number;
  decisions: Record<string, number>;
  attempts: number;
  wins: number;
  errors: number;
  ms: Record<Phase, number>;
  loadMs: number;
  pauses: number;
}

export function useCareerPlaytest(phase: Phase | null, years: number, retired: boolean, ready: boolean, creating: boolean) {
  const run = useRef<PlaytestSession | null>(null);
  const sessions = useRef<PlaytestSession[]>([]);
  const enabled = useRef(false);
  const current = useRef<Phase | null>(null);
  const since = useRef<number | null>(null);
  const latestLoad = useRef(0);
  const startingYears = useRef(0);
  const matches = useRef(new Set<string>());

  function write() {
    if (!run.current) return;
    run.current.updatedAt = Date.now();
    try {
      localStorage.setItem(PLAYTEST_KEY, JSON.stringify({ version: 1, sessions: [...sessions.current, run.current] }));
    } catch { /* Playtest storage must never affect the career save. */ }
  }

  function tick() {
    const now = performance.now();
    if (current.current && since.current !== null && run.current) {
      run.current.ms[current.current] += Math.round(Math.max(0, now - since.current));
    }
    since.current = document.hidden || !current.current ? null : now;
  }

  useEffect(() => {
    enabled.current = new URLSearchParams(location.search).get('playtest') === '1';
    if (!enabled.current) return;
    try {
      const saved = JSON.parse(localStorage.getItem(PLAYTEST_KEY) ?? 'null');
      if (saved?.version === 1 && Array.isArray(saved.sessions)) sessions.current = saved.sessions.slice(-19);
    } catch { /* Start a fresh measurement. */ }
    const onVisibility = () => {
      if (document.hidden && run.current && since.current !== null) run.current.pauses++;
      tick();
      write();
    };
    const onExit = () => {
      tick();
      if (run.current && !run.current.completed) run.current.endReason = 'left';
      write();
    };
    const onError = () => { if (run.current) { run.current.errors++; write(); } };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onExit);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onExit);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
    };
  }, []);

  useEffect(() => {
    if (ready && latestLoad.current === 0) latestLoad.current = Math.round(performance.now());
    if (!enabled.current) return;
    tick();
    if (creating && current.current === null && run.current) {
      write();
      sessions.current = [...sessions.current, run.current].slice(-19);
      run.current = null;
      matches.current.clear();
    }
    if (!run.current && phase) {
      const now = Date.now();
      startingYears.current = creating ? 0 : years;
      run.current = { startedAt: now, updatedAt: now, completed: false, fromCreation: creating, years: 0, decisions: {},
        attempts: 0, wins: 0, errors: 0, ms: { ...initialTimes }, loadMs: latestLoad.current, pauses: 0 };
    }
    if (run.current) {
      run.current.years = Math.max(years - startingYears.current, run.current.years);
      run.current.completed ||= retired;
      if (retired) run.current.endReason = 'retired';
      else if (!phase) run.current.endReason = 'left';
      else delete run.current.endReason;
    }
    current.current = phase;
    since.current = phase && !document.hidden ? performance.now() : null;
    write();
    const timer = window.setInterval(() => { tick(); write(); }, 5000);
    return () => window.clearInterval(timer);
  }, [phase, years, retired, ready, creating]);

  return {
    export() {
      if (!enabled.current) return false;
      tick();
      write();
      try {
        const data = localStorage.getItem(PLAYTEST_KEY);
        if (!data) return false;
        const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'o-rei-sessoes.json';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      } catch { return false; }
    },
    decision(id: string) {
      if (!run.current) return;
      run.current.decisions[id] = (run.current.decisions[id] ?? 0) + 1;
      write();
    },
    match(id: string, attempts: number, won: boolean) {
      if (!run.current || matches.current.has(id)) return;
      matches.current.add(id);
      run.current.attempts += attempts;
      if (won) run.current.wins++;
      write();
    },
    error() {
      if (!run.current) return;
      run.current.errors++;
      write();
    },
  };
}
