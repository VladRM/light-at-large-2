import '@fontsource/cormorant-garamond/300.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '../ui/style.css';
import './many.css';
import type { GameEvent, Vec, View } from './types.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const KEY = 'light-at-large-everyone:leaps';

export class Ui {
  private title = el('header', 'title fade');
  private lines = [el('p', 'line fade'), el('p', 'line fade')];
  private menu = el('nav', 'pause fade');
  private end = el('div', 'end fade');
  private sum = el('p', 'tally sum fade');
  private bar = el('div', 'goal'); private dots: HTMLElement[] = [];
  private pops: HTMLElement[] = []; private popI = 0;
  private sound: HTMLButtonElement; private resume: HTMLButtonElement;
  private at = 0; private left = 0; private view: View | null = null; 

  constructor(root: HTMLElement, act: { resume(): void; retry(): void; again(): void; mute(): void; pause(): void }, private toScreen: (p: Vec) => Vec) {
    const button = (text: string, f: () => void) => { const b = el('button', '', text); b.type = 'button'; b.addEventListener('click', () => { b.blur(); f(); }); return b; };
    const low = el('div', 'low'); low.append(el('h2', '', 'EVERYONE'), el('p', '', 'Become what hunts you.'));
    this.title.append(el('h1', '', 'LIGHT AT LARGE'), low, el('small', '', matchMedia('(pointer: coarse)').matches ? 'tap to begin' : 'click to begin  ·  mouse to fly  ·  click to leap'));
    this.resume = button('Continue', act.resume); this.sound = button('Sound on', act.mute);
    this.menu.append(this.resume, button('Begin this part again', act.retry), button('From the start', act.again), this.sound, el('small', '', 'mouse, arrows or stick to fly  ·  click, space or A to leap  ·  Esc pause  ·  R again  ·  M sound'));
    this.end.append(button('Again', act.again));
    const hold = button('II', act.pause); hold.className = 'hold'; hold.setAttribute('aria-label', 'Pause');
    for (let i = 0; i < 12; i++) { const d = el('i'); this.dots.push(d); this.bar.append(d); } for (let i = 0; i < 4; i++) this.pops.push(el('span', 'pop'));
    this.lines.forEach((l) => l.setAttribute('aria-live', 'polite'));
    root.append(this.title, this.bar, ...this.pops, ...this.lines, this.sum, this.end, hold, this.menu);
  }
  onEvent(e: GameEvent) {
    if (e.type === 'text') { this.lines[this.at]!.classList.remove('on'); this.at ^= 1; const l = this.lines[this.at]!; l.textContent = e.text; l.classList.add('on'); this.left = e.hold; }
    if (e.type === 'star') {
      
      const p = this.pops[this.popI = (this.popI + 1) % 4]!, at = this.toScreen(e.pos); p.textContent = e.perfect ? 'all in one' : String(e.n);
      p.style.left = `${at.x}px`; p.style.top = `${at.y}px`; p.style.fontSize = `${e.perfect ? 40 : 26 + e.n * 4}px`; p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
    }
    if (e.type === 'leap' && /^(Click|Now become)/.test(this.lines[this.at]!.textContent!) && this.lines[this.at]!.textContent!.match(/^(Click|Now become)/)) this.left = 0.01;
    if (e.type === 'phase' && e.phase === 'title') { this.left = 0; for (const l of this.lines) l.classList.remove('on'); }
    if (e.type === 'phase' && e.phase === 'end' && this.view) {
      const v = this.view; let best = 0; try { best = Number(localStorage.getItem(KEY)) || 0; if (v.wave >= 10) localStorage.setItem(KEY, String(best ? Math.min(best, v.leaps) : v.leaps)); } catch { /* private window */ }
this.sum.textContent = `${v.wave} groups in ${v.leaps} leaps  ·  ${v.perfect} in a single one${!best ? '' : v.leaps < best ? '  ·  your best yet' : `  ·  best ${best} leaps`}`;
    }
    if (e.type === 'pause') { this.menu.classList.toggle('on', e.on); if (e.on) this.resume.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur?.(); }
  }
  muted(m: boolean) { this.sound.textContent = m ? 'Sound off' : 'Sound on'; }
  update(v: View, dt: number, paused: boolean) {
    this.view = v; if (!paused && this.left > 0 && (this.left -= dt) <= 0) this.lines[this.at]!.classList.remove('on');
    const play = (v.phase === 'play' || v.phase === 'down') && v.movement < 5;
    this.title.classList.toggle('on', v.phase === 'title'); this.end.classList.toggle('on', v.phase === 'end'); this.sum.classList.toggle('on', v.phase === 'end');
    this.bar.classList.toggle('on', play);
    this.dots.forEach((d, i) => { d.hidden = i >= v.goal; d.className = i >= v.left ? 'gone' : ''; });
    document.body.classList.toggle('flying', !paused && (v.phase === 'play' || v.phase === 'down'));
  }
}
