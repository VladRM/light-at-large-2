import { Input } from '../core/input.ts';
import { Bot, type Style } from './bot.ts';
import { Game } from './game.ts';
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
  const bot = query.has('bot') ? new Bot((query.get('bot') || 'plain') as Style, 3) : null;

  let muted = false, started = false;
  try { muted = localStorage.getItem('light-at-large-round:muted') === '1'; } catch { /* private window */ }
  const wake = () => { if (started) return; started = true; audio.start().catch((e) => { started = false; console.warn('sound could not start:', e); }); };
  const mute = () => { muted = !muted; audio.setMuted(muted); ui.muted(muted); try { localStorage.setItem('light-at-large-round:muted', muted ? '1' : '0'); } catch { /* private window */ } };
  const ui = new Ui(document.getElementById('ui')!, { resume: () => game.pause(false), retry: () => { game.pause(false); game.retry(); }, again: () => { game.pause(false); game.again(); }, mute, pause: () => game.pause() }, (p) => renderer.toScreen(p));
  const input = new Input({
    toField: (x, y) => renderer.toField(x, y), pos: () => game.you.pos, vel: () => game.you.vel,
    setTarget: (x, y) => game.setTarget(x, y), act: () => game.act(), let: () => {}, wake,
    key: (k) => { if (k === 'pause') game.pause(); else if (k === 'mute') mute(); else game.retry(); },
  }, canvas);
  audio.setMuted(muted); ui.muted(muted);
  game.on((e) => { renderer.onEvent(e); audio.onEvent(e); ui.onEvent(e); });
  const size = () => renderer.resize(innerWidth, innerHeight); size(); addEventListener('resize', size);
  addEventListener('blur', () => { if (!bot) game.pause(true); });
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
