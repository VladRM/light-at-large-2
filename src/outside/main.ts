import { Input } from '../core/input.ts';
import { Bot, type Style } from './bot.ts';
import { FIRST, Game, GIFTS } from './game.ts';
import { LEVELS, TRIED } from './levels.ts';
import { Screen } from './screen.ts';
import { Ui } from './Ui.ts';
import { Renderer } from './Renderer.ts';
import type { AudioLike } from './types.ts';

const query = new URLSearchParams(location.search);
async function main() {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const renderer = new Renderer(canvas);
  let audio: AudioLike = { start: async () => {}, update() {}, onEvent() {}, setMuted() {} };
  try { audio = new (await import('./Audio.ts')).Score(); } catch (e) { console.warn('no sound:', e); }
  const game = new Game(Math.min(5, Math.max(0, Number(query.get('from') ?? 0) || 0)), Number(query.get('seed')) || Date.now() % 9973);
  const AT = 'light-at-large-outside:level', KNOWN = 'light-at-large-outside:known'; if (!query.has('first')) try { const k = JSON.parse(localStorage.getItem(KNOWN) ?? 'null') as Game['known'] | null; if (k && Array.isArray(k.gifts)) game.known = { lesson: !!k.lesson, gifts: [...new Set([...FIRST, ...k.gifts.filter((g) => g in GIFTS)])], newest: k.newest && k.newest in GIFTS ? k.newest : null, open: typeof k.open === 'number' ? Math.min(LEVELS.length - 1, Math.max(0, k.open)) : k.lesson ? 1 : 0 }; } catch { /* private window */ }
  const keep = () => { if (!bot && game.level < LEVELS.length) try { localStorage.setItem(KNOWN, JSON.stringify(game.known)); localStorage.setItem(AT, String(game.level)); } catch { /* private window */ } };
  const bot = query.has('bot') ? new Bot((query.get('bot') || 'plain') as Style, Number(query.get('seed')) || 3) : null;

  let muted = false, started = false;
  try { muted = localStorage.getItem('light-at-large-round:muted') === '1'; } catch { /* private window */ }
  const wake = () => { if (started) return; started = true; audio.start().catch((e) => { started = false; console.warn('sound could not start:', e); }); };
  const mute = () => { muted = !muted; audio.setMuted(muted); ui.muted(muted); try { localStorage.setItem('light-at-large-round:muted', muted ? '1' : '0'); } catch { /* private window */ } };
  const screen = new Screen(canvas, { playing: () => !game.paused && !bot && game.view.phase !== 'title', changed: (on) => ui.full(screen.can, on), left: () => { if (!bot && game.view.phase !== 'title') game.pause(true); } });
  const ui = new Ui(document.getElementById('ui')!, { resume: () => { game.pause(false); screen.hold(); }, begin: () => { if (!game.settled) return; wake(); void screen.enter(); game.act(); screen.hold(); }, full: () => screen.toggle(), play: (i) => { game.play(i); if (game.view.phase !== 'title') screen.hold(); }, again: () => { game.pause(false); game.retry(); screen.hold(); }, mute, pause: () => game.pause() }, (p) => renderer.toScreen(p));
  const input = new Input({
    toField: (x, y) => renderer.toField(x, y), pos: () => (game.view.will ?? game.view.head).pos, vel: () => (game.view.will ? { x: 0, y: 0 } : game.view.head.vel),
    field: () => game.field, setTarget: (x, y) => game.setTarget(x, y), act: () => { if (game.view.phase === 'title' && game.settled && screen.liked) void screen.enter(); game.act(); screen.hold(); }, let: () => {}, wake,
    key: (k) => { if (k === 'pause') game.pause(); else if (k === 'mute') mute(); else game.retry(); },
  }, canvas);
  audio.setMuted(muted); ui.muted(muted); ui.full(screen.can, screen.on);
  addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) screen.toggle(); });
  game.on((e) => { renderer.onEvent(e); audio.onEvent(e); ui.onEvent(e); if ((e.type === 'pause' && e.on) || (e.type === 'phase' && e.phase === 'title')) screen.free(); if (e.type === 'act' || e.type === 'phase' || e.type === 'open' || e.type === 'level') { keep(); ui.levels(game.known.open, game.level); } });
  if (query.has('all')) game.known.open = LEVELS.length - 1; const ask = query.get('level'); game.level = Math.min(ask === null ? Number(localStorage.getItem(AT)) || 0 : Math.max(0, Number(ask) || 0), ask === null ? game.known.open : TRIED); if (query.has('first')) game.level = 0; ui.levels(game.known.open, game.level);
  game.again(); // the first sky, now that it is known what you know
  const size = () => renderer.resize(innerWidth, innerHeight); size(); addEventListener('resize', size);
  addEventListener('blur', () => { if (!bot && !game.paused && game.view.phase !== 'title') { ui.away(); game.pause(true); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(true); });
  Object.assign(window, { __game: game });

  let last = performance.now();
  const speed = Number(query.get('speed')) || 1;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; const shown = game.paused ? 0 : dt;
    input.enabled = !game.paused && !bot;
    for (let i = 0; i < speed; i++) { input.update(dt); if (!game.paused) bot?.update(game, dt); game.update(dt); }
    audio.update(game.view, shown); renderer.render(game.view, shown); ui.update(game.view, dt, game.paused);
  };
  requestAnimationFrame(frame);
}
void main();
