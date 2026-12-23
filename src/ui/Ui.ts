import '@fontsource/cormorant-garamond/300.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import './style.css';
import type { GameEvent, Vec, View } from '../core/types.ts';
import type { Tally } from '../core/game.ts';
import { inWords, TITLE } from '../core/texts.ts';

export interface UiActions {
  resume(): void; restart(): void; goto(c: number): void; mute(): void; pause(): void; keep(): void; again(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export class Ui {
  private title = el('header', 'title fade');
  private lines = [el('p', 'line fade'), el('p', 'line fade')];
  private menu = el('nav', 'pause fade');
  private end = el('div', 'end fade');
  private tag = el('span', 'tag');
  private sum = el('p', 'tally fade');
  private summed: Tally | null = null;
  private rooms: HTMLButtonElement[] = [];
  private sound: HTMLButtonElement;
  private resume: HTMLButtonElement;
  private at = 0;
  private left = 0;      // seconds the present line stays; stands still in a pause

  constructor(root: HTMLElement, private act: UiActions) {
    const button = (text: string, f: () => void) => {
      const b = el('button', '', text);
      b.type = 'button';
      b.addEventListener('click', () => { b.blur(); f(); });
      return b;
    };
    const low = el('div', 'low');
    low.append(el('h2', '', TITLE.sub), el('p', '', TITLE.hint));
    this.title.append(el('h1', '', TITLE.name), low, el('small', '', matchMedia('(pointer: coarse)').matches ? 'tap to begin' : 'click to begin  ·  mouse, arrows or stick to move  ·  click or space to leap'));

    this.resume = button('Continue', () => act.resume());
    this.sound = button('Sound on', () => act.mute());
    const rooms = el('div', 'rooms');
    ['I', 'II', 'III', 'IV', 'V', 'VI'].forEach((n, i) => {
      const b = button(n, () => act.goto(i));
      b.setAttribute('aria-label', `Chamber ${n}`);
      this.rooms.push(b); rooms.append(b);
    });
    this.menu.append(this.resume, button('Begin this chamber again', () => act.restart()), rooms, this.sound,
      el('small', '', 'mouse, touch, arrows or stick to move  ·  click, tap, space or A to leap, hold to go on  ·  Esc pause  ·  R again  ·  M sound'));
    this.end.append(button('Keep this picture', () => act.keep()), button('Again', () => act.again()));
    const hold = button('II', () => act.pause());
    hold.className = 'hold'; hold.setAttribute('aria-label', 'Pause');
    this.lines.forEach((l) => l.setAttribute('aria-live', 'polite'));
    root.append(this.title, ...this.lines, this.sum, this.tag, this.end, hold, this.menu);
  }

  onEvent(e: GameEvent) {
    if (e.type === 'text') {
      this.lines[this.at].classList.remove('on');
      this.at ^= 1;
      const l = this.lines[this.at];
      l.textContent = e.text;
      l.classList.add('on');
      this.left = e.hold;
    }
    if (e.type === 'phase' && e.phase === 'title') this.hush();
    if (e.type === 'pause') {
      this.menu.classList.toggle('on', e.on);
      if (e.on) this.resume.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }
  hush() { this.left = 0; for (const l of this.lines) l.classList.remove('on'); }
  /** Quietly, while a chamber is shown again: what you did there, and your best. */
  tally(t: Tally | null) {
    this.sum.classList.toggle('on', !!t);
    if (!t || t === this.summed) return;
    this.summed = t;
    const key = 'light-at-large-round:best', k = String(t.chamber);
    let best: Record<string, { lit: number; chain: number }> = {};
    try { best = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { /* first time */ }
    const old = best[k];
    best[k] = { lit: Math.max(t.lit, old?.lit ?? 0), chain: Math.max(t.chain, old?.chain ?? 0) };
    try { localStorage.setItem(key, JSON.stringify(best)); } catch { /* private window */ }
    const you = t.lives === 1 ? 'one of you' : `${inWords(t.lives)} of you`;
    const was = !old ? '' : t.chain > old.chain || t.lit > old.lit ? '  ·  your best yet' : `  ·  best ${old.lit} and ${old.chain}`;
    this.sum.textContent = `${t.lit} of ${t.all} stars  ·  longest chain ${t.chain}  ·  ${you}${was}`;
  }
  muted(m: boolean) { this.sound.textContent = m ? 'Sound off' : 'Sound on'; }

  update(v: View, dt: number, paused: boolean, toScreen?: (p: Vec) => Vec) {
    const light = v.tag && v.lights[v.tag.light];
    this.tag.style.opacity = v.tag && light ? String(v.tag.alpha) : '0';
    if (v.tag && light && toScreen) {
      const p = toScreen(light.pos);
      if (this.tag.textContent !== v.tag.text) this.tag.textContent = v.tag.text;
      this.tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -2.9em)`;
    }
    if (!paused && this.left > 0 && (this.left -= dt) <= 0) this.lines[this.at].classList.remove('on');
    this.title.classList.toggle('on', v.phase === 'title');
    this.end.classList.toggle('on', v.phase === 'end');
    const b = document.body.classList;
    b.toggle('flying', !paused && v.phase !== 'title' && v.phase !== 'end');
    this.rooms.forEach((r, i) => r.classList.toggle('here', i === v.chamber));
  }
}
