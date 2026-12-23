import { Bot, type Skill } from '../src/core/bot.ts';
import { Game } from '../src/core/game.ts';
import type { GameEvent } from '../src/core/types.ts';

/** Plays the whole game (or a part) without a screen. */
export function playThrough(skill: Skill, seed: number, start = 0, maxSeconds = 1500, end = 6, onFrame?: (g: Game) => void, drift = false) {
  const g = new Game(start), bot = new Bot(skill, seed);
  bot.hands = !drift;
  const events: { t: number; e: GameEvent }[] = [];
  g.on((e) => events.push({ t: g.view.time, e }));
  g.update(1 / 60); g.click();
  const dt = 1 / 60;
  onFrame?.(g);
  while (g.view.phase !== 'end' && g.view.time < maxSeconds && g.log.length + start < end) {
    const p = bot.update(g.view, dt);
    // a person's hand is never quite still
    g.setTarget(p.x + (g.view.time > 4 ? 0.4 * Math.sin(g.view.time) * (g.sim.hold ? 1 : 0) : 0), p.y);
    if (bot.tap && g.view.phase === 'play') { g.click(); g.release(); }
    g.update(dt);
    onFrame?.(g);
  }
  return { g, events, rounds: g.log.map((l) => l.rounds), seconds: g.view.time };
}
