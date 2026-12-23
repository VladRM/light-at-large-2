// headless measuring: npx vite-node scripts/many-sim.ts
import { Game } from '../src/many/game.ts'; import { Bot, type Style } from '../src/many/bot.ts';
for (const st of ['patient', 'plain', 'clumsy', 'panic', 'still'] as Style[]) for (let seed = 1; seed <= 4; seed++) {
  const g = new Game(0, seed), b = new Bot(st, seed); let hurt = 0, down = 0, near = 0, live = 0; const at: string[] = []; let t0 = 0;
  g.on((e) => { if (e.type === 'hurt') hurt++; if (e.type === 'phase' && e.phase === 'down') { down++; at.push('X'); } if (e.type === 'star' && e.clear) { at.push((g.view.time - t0).toFixed(0) + (e.perfect ? '*' : '')); t0 = g.view.time; } });
  let t = 0; for (; t < 420 && g.view.phase !== 'end'; t += 1 / 60) { b.update(g, 1 / 60); g.update(1 / 60); if (g.view.phase === 'play') { live++; near += g.view.bodies.length - 1; } }
  console.log(`${st.padEnd(8)} ${t.toFixed(0)}s mv${g.view.movement} [${at.join(' ')}] leaps ${g.view.leaps} perfect ${g.view.perfect} hurt ${hurt} down ${down} crowd ${(near / live).toFixed(1)}`);
}
