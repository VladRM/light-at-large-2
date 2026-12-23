import type { AudioLike, RendererLike } from './core/types.ts';
import { Bot, type Skill } from './core/bot.ts';
import { DebugRenderer } from './core/debugRenderer.ts';
import { Game } from './core/game.ts';
import { Input } from './core/input.ts';
import { Ui } from './ui/Ui.ts';

const query = new URLSearchParams(location.search);
const flag = (k: string) => query.has(k) && query.get(k) !== '0';

const silence: AudioLike = { start: async () => {}, update() {}, onEvent() {}, setMuted() {} };

let canvas = document.getElementById('stage') as HTMLCanvasElement;

async function makeRenderer(): Promise<RendererLike> {
  if (!flag('debug')) {
    try {
      const { Renderer } = await import('./render/Renderer.ts');
      return new Renderer(canvas);
    } catch (e) {
      console.warn('drawing plainly:', e);
      // a canvas which has held one kind of context cannot hold another
      const fresh = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(fresh); canvas = fresh;
    }
  }
  return new DebugRenderer(canvas);
}
async function makeAudio(): Promise<AudioLike> {
  try {
    const { Score } = await import('./audio/Audio.ts');
    return new Score();
  } catch (e) {
    console.warn('no sound:', e);
    return silence;
  }
}

async function main() {
  const [renderer, audio] = await Promise.all([makeRenderer(), makeAudio()]);
  const game = new Game(Math.min(5, Math.max(0, Number(query.get('chamber') ?? 1) - 1 || 0)));
  const auto = flag('auto');
  const skills: Skill[] = ['perfect', 'ok', 'clumsy'];
  const bot = new Bot(skills.find((s) => s === query.get('bot')) ?? 'ok', Number(query.get('seed') ?? 7));

  let muted = false;
  try { muted = localStorage.getItem('light-at-large-round:muted') === '1'; } catch { /* private window */ }
  let started = false;
  const wake = () => {
    if (started) return;
    started = true;
    audio.start().catch((e) => { started = false; console.warn('sound could not start:', e); });
  };
  const mute = () => {
    muted = !muted;
    audio.setMuted(muted); ui.muted(muted);
    try { localStorage.setItem('light-at-large-round:muted', muted ? '1' : '0'); } catch { /* fine */ }
  };

  const ui = new Ui(document.getElementById('ui')!, {
    resume: () => game.pause(false),
    restart: () => { ui.hush(); game.restart(); },
    goto: (c) => { ui.hush(); game.goto(c); },
    mute,
    pause: () => game.pause(true),
    keep: async () => {
      try {
        const url = URL.createObjectURL(await renderer.snapshot());
        const a = document.createElement('a');
        a.href = url; a.download = 'light-at-large.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (e) { console.warn('the picture could not be kept:', e); }
    },
    again: () => { game.click(); },
  });
  audio.setMuted(muted); ui.muted(muted);

  const input = new Input({
    toField: (x, y) => renderer.toField(x, y),
    pos: () => game.pos, vel: () => game.vel,
    setTarget: (x, y) => { if (!auto && !hook.taken) game.setTarget(x, y); },
    // at the end the quiet buttons decide; a click anywhere else also begins again
    act: () => { if (!auto && !hook.taken) game.click(); },
    let: () => game.release(),
    key: (k) => {
      if (k === 'pause') game.pause();
      else if (k === 'mute') mute();
      else if (!game.paused) { ui.hush(); game.restart(); }
    },
    wake,
  }, canvas);

  game.on((e) => { renderer.onEvent(e); audio.onEvent(e); ui.onEvent(e); });

  const resize = () => renderer.resize(innerWidth, innerHeight);
  addEventListener('resize', resize);
  resize();
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(true); });

  /** for tests: look, steer, hurry */
  const hook = {
    game, view: game.view, bot, renderer, audio, speed: Math.max(0.1, Number(query.get('speed') ?? 1) || 1), taken: false,
    /** advise(): where the bot would point now, in field units; the test moves the real pointer there */
    advising: false, advice: { x: 0, y: 0 },
    setTarget(x: number, y: number) { hook.taken = true; game.setTarget(x, y); },
    frames: [] as number[], taps: 0,
  };
  (window as unknown as { __game: typeof hook }).__game = hook;

  let last = performance.now();
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const real = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(real, 1 / 20);
    if (hook.advising) hook.frames.push(real * 1000);
    input.enabled = !game.paused;
    input.update(dt);
    let left = dt * hook.speed;
    if (!game.paused) while (left > 1e-6) {
      const d = Math.min(left, 1 / 30);
      left -= d;
      if (auto || hook.advising) {
        const p = bot.update(game.view, d);
        hook.advice.x = p.x + (game.sim.hold ? Math.sin(now / 700) * 0.6 : 0); hook.advice.y = p.y;
        if (bot.tap) hook.taps++;
        if (auto) {
          game.setTarget(hook.advice.x, hook.advice.y);
          if (game.view.phase === 'title' ? game.view.time > 2 : bot.tap && game.view.phase === 'play') { game.click(); game.release(); }
        }
      }
      game.update(d);
    }
    const shown = game.paused ? 0 : dt * hook.speed;
    audio.update(game.view, shown);
    renderer.render(game.view, shown);
    ui.tally(game.tally);
    ui.update(game.view, shown, game.paused, renderer.toScreen ? (p) => renderer.toScreen(p) : undefined);
  };
  requestAnimationFrame(frame);
}
void main();
