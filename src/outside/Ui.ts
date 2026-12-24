import '@fontsource/cormorant-garamond/300.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '../ui/style.css';
import './outside.css';
import { GIFTS, LAST } from './game.ts';
import { LEVELS, SCALES, levelAt } from './levels.ts';
import type { GameEvent, Gift, Vec, View } from './types.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const TOP = 'light-at-large-outside:top', touch = matchMedia('(pointer: coarse)').matches;

export class Ui {
  private title = el('header', 'title fade'); private lines = [el('p', 'line fade'), el('p', 'line fade')]; private menu = el('nav', 'pause fade');
  private card = el('section', 'card fade'); private head = el('h2'); private sum = el('p', 'sum'); private skies = el('div', 'skies'); private fresh = el('p', 'fresh'); private go = el('small', '', touch ? 'tap to begin again' : 'click to begin again');
  private you = el('div', 'you'); private num = el('b', '', '1'); private lives = el('i', 'lives'); private round = el('i', 'round'); private rounds = el('span'); private turn = -1; private pops: HTMLElement[] = []; private popI = 0; private tags = [el('div', 'gift'), el('div', 'gift'), el('div', 'gift')];
  private wide: HTMLButtonElement; private start: HTMLButtonElement; private note = el('p', 'note'); private gone = false; private can = false;
  private sound: HTMLButtonElement; private resume: HTMLButtonElement; private at = 0; private left = 0; private shown = 1; private view: View | null = null; private most = 0; private unlocked: Gift | null = null; private lit = -1;
  private about = el('p', '', LEVELS[0]!.line); private rows: HTMLButtonElement[][] = []; private open = 0; private level = 0; private label = el('span', '', 'you are'); private out = 0; private said = '';

  constructor(root: HTMLElement, act: { resume(): void; begin(): void; full(): void; again(): void; mute(): void; pause(): void; play(level: number): void }, private toScreen: (p: Vec) => Vec) {
    const button = (text: string, f: () => void) => { const b = el('button', '', text); b.type = 'button'; b.addEventListener('click', () => { b.blur(); f(); }); return b; };
    const low = el('div', 'low'); low.append(el('h2', '', 'NO OUTSIDE'), this.about); const row = () => { const r = el('div', 'levels'), bs = LEVELS.map((l, i) => button(l.name, () => act.play(i))); r.append(...bs); this.rows.push(bs); return r; }; this.start = button('Play full screen', act.begin); this.start.className = 'wide'; const foot = el('div', 'foot'); foot.append(row(), this.start, el('small', '', touch ? 'tap to begin' : 'or click anywhere to begin')); this.title.append(el('h1', '', 'LIGHT AT LARGE'), low, foot); this.wide = button('Full screen', () => { act.full(); act.resume(); });
    this.resume = button('Continue', act.resume); this.sound = button('Sound on', act.mute);
    this.menu.append(this.note, this.resume, this.wide, button('New run', act.again), this.sound, row(), el('small', '', 'mouse to fly  ·  click to join your two ends  ·  Esc pause  ·  R new run  ·  F full screen  ·  M sound')); this.menu.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('button')) act.resume(); }); // one click anywhere goes on
    for (let i = 0; i < LAST; i++) this.skies.append(el('i')); this.card.append(this.head, this.sum, this.skies, this.fresh, this.go);
    const hold = button('II', act.pause); hold.className = 'hold'; hold.setAttribute('aria-label', 'Pause'); this.round.append(this.rounds, ...Array.from({ length: LAST }, () => el('u'))); this.you.append(this.label, this.num, this.round, this.lives); for (let i = 0; i < 6; i++) this.pops.push(el('span', 'pop')); this.lines.forEach((l) => l.setAttribute('aria-live', 'polite'));
    root.append(this.title, this.you, ...this.tags, ...this.pops, ...this.lines, this.card, hold, this.menu);
  }
  private pop(text: string, pos: Vec, size: number, cls = '') { const p = this.pops[this.popI = (this.popI + 1) % this.pops.length]!, at = this.toScreen(pos); p.textContent = text; p.style.left = `${at.x}px`; p.style.top = `${at.y}px`; p.style.fontSize = `${size}px`; p.className = `pop ${cls}`; void p.offsetWidth; p.classList.add('go'); }
  private beat(cls: string) { this.num.classList.remove('up', 'less'); void this.num.offsetWidth; this.num.classList.add(cls); }
  private hush() { this.left = 0; for (const l of this.lines) l.classList.remove('on'); }
  onEvent(e: GameEvent) {
    if (e.type === 'text') { this.lines[this.at]!.classList.remove('on'); this.at ^= 1; const l = this.lines[this.at]!; l.textContent = e.text; l.classList.add('on'); this.left = e.hold; }
    const dark = !!this.view?.will;
    if (e.type === 'gather' && dark) { this.pop(`−${e.n}`, e.pos, Math.min(70, 24 + e.n * 4), 'lost'); this.beat('less'); }
    else if (e.type === 'gather') { this.most = Math.max(this.most, e.n); if (e.gain > 1) this.pop(`+${e.gain}`, e.pos, Math.min(84, 20 + e.gain * 3)); this.beat('up'); }
    if (e.type === 'passed') this.out++;
    if (e.type === 'burn' && dark) { this.pop('−1', e.pos, 26, 'lost'); this.beat('less'); } else if (e.type === 'burn') { this.pop(`+${e.gain}`, e.pos, Math.min(56, 20 + e.n * 4), 'hot'); this.beat('up'); }
    if (e.type === 'heal') this.pop('a light comes back', { x: e.pos.x, y: e.pos.y + 0.7 }, 26, 'soft');
    if (e.type === 'hurt' || e.type === 'cut') this.beat(dark ? 'up' : 'less');
    if (e.type === 'snap' && this.lines[this.at]!.textContent!.startsWith('Click.')) this.left = 0.01;
    if (e.type === 'last') this.left = 0.01;
    if (e.type === 'unlock') { this.unlocked = e.gift; this.told(); }
    if (e.type === 'act' && e.index === 0 || e.type === 'phase' && e.phase === 'title') { this.most = 0; this.shown = 1; this.unlocked = null; this.out = 0; }
    if (e.type === 'phase' && e.phase !== 'end') this.hush();
    if (e.type === 'phase' && e.phase === 'down') for (const l of this.lines) l.textContent = ''; // the lines move up for the last breath: nothing old may jump there
    if (e.type === 'phase' && (e.phase === 'over' || e.phase === 'end') && this.view) this.told(e.phase === 'end', true);
    if (e.type === 'pause') { const tell = e.on && this.gone && this.can && !document.fullscreenElement; this.gone = false; this.note.textContent = !e.on ? this.note.textContent : tell ? 'Your mouse left the game. Full screen keeps it in.' : 'Click anywhere to go on.'; this.wide.classList.toggle('wide', tell || !e.on && this.wide.classList.contains('wide')); this.menu.classList.toggle('on', e.on); if (e.on) this.resume.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur?.(); }
  }
  /** the card after a run */
  private told(won = this.view?.phase === 'end', count = false) {
    const v = this.view!; if (count) {
      let best = 0; try { const id = levelAt(this.level).key ?? this.level, key = TOP + (id ? `:${id}` : ''); best = Number(localStorage.getItem(key)) || 0; localStorage.setItem(key, String(Math.max(best, v.top))); } catch { /* private window */ }
      this.go.textContent = `${touch ? 'tap' : 'click'} ${won && this.level + 1 < LEVELS.length ? `to go on to ${LEVELS[this.level + 1]!.name}` : won && this.level < LEVELS.length ? 'for the main menu' : 'to begin again'}`; this.head.textContent = won ? 'Everyone.' : v.will ? 'It went round all of you.' : 'You forgot that they are you.'; this.sum.textContent = v.will ? this.out ? `You put the light out ${['', 'once', 'twice'][this.out] ?? `${this.out} times`}` : won ? 'You were the light, and all of the dark' : 'The light still shines' : v.twist === 'scale' ? `You became ${SCALES[Math.min(SCALES.length - 1, won ? 5 : v.act)]!.name}` : `You became ${v.top}${this.most > 2 ? `  ·  ${this.most} in one loop` : ''}${!best ? '' : v.top > best ? '  ·  the most yet' : `  ·  most yet ${best}`}`;
      [...this.skies.children].forEach((c, i) => { c.className = won || i < v.act ? 'on' : i === v.act ? 'here' : ''; });
    }
    this.fresh.replaceChildren(); if (this.unlocked) { const g = GIFTS[this.unlocked]; this.fresh.append(el('span', '', 'Next time, a new gift: '), el('b', '', g.name), el('span', '', `, ${g.line}.`)); }
  }
  /** which levels may be played, and which one it is */
  levels(open: number, level: number) {
    this.open = open; this.level = level; this.about.textContent = levelAt(level).line; const n = levelAt(level).acts.length; this.skies.style.display = n > 1 ? '' : 'none'; [...this.skies.children].forEach((c, i) => { (c as HTMLElement).style.display = i < n ? '' : 'none'; }); for (const r of this.rows) { r.forEach((b, i) => { b.disabled = i > open; b.classList.toggle('here', i === level); b.title = i > open ? `Win ${LEVELS[i - 1]!.name} first` : LEVELS[i]!.line; }); r[0]!.parentElement!.hidden = open < 1; }
  }
  /** the pause that comes now is because the mouse was clicked outside */
  away() { this.gone = true; }
  full(can: boolean, on: boolean) { this.can = can; this.start.hidden = !can || on; this.start.nextElementSibling!.textContent = touch ? 'tap to begin' : can && !on ? 'or click anywhere to begin' : 'click to begin'; this.wide.hidden = !can; this.wide.textContent = on ? 'Leave full screen' : 'Full screen'; }
  muted(m: boolean) { this.sound.textContent = m ? 'Sound off' : 'Sound on'; }
  update(v: View, dt: number, paused: boolean) {
    this.view = v; if (!paused && this.left > 0 && (this.left -= dt) <= 0) this.lines[this.at]!.classList.remove('on'); const play = v.phase === 'play' || v.phase === 'down';
    this.title.classList.toggle('on', v.phase === 'title'); this.card.classList.toggle('on', (v.phase === 'over' && v.phaseT > 0.7) || (v.phase === 'end' && v.phaseT > 6.8 && this.left <= 0)); this.card.classList.toggle('won', v.phase === 'end');
    this.you.classList.toggle('on', play && (v.you + v.top > 2 || v.twist === 'scale' || !!v.will) && v.one === 0); this.you.classList.toggle('its', !!v.will); this.you.classList.toggle('both', v.twist === 'mirror'); this.you.classList.toggle('size', v.twist === 'scale'); this.you.classList.toggle('full', v.full >= 1); document.body.classList.toggle('gasp', v.phase === 'down');
    const rounds = v.will ? LAST : v.twist === 'mirror' ? levelAt(v.level).acts.length : 0, turn = v.act < rounds ? v.act : -1, id = turn < 0 ? -1 : rounds * 10 + turn; if (id !== this.turn) { this.turn = id; this.round.classList.toggle('on', turn >= 0); this.rounds.textContent = turn >= 0 ? `${v.will ? 'light' : 'round'} ${turn + 1} of ${rounds}` : ''; this.round.querySelectorAll('u').forEach((u, i) => { u.className = i < turn ? 'done' : i === turn ? 'here' : ''; u.style.display = i < rounds ? '' : 'none'; }); }
    const lit = v.lives * 10 + v.most; if (lit !== this.lit) { this.lit = lit; this.lives.replaceChildren(...Array.from({ length: v.most }, (_, i) => el('u', i < v.lives ? 'on' : ''))); this.lives.classList.toggle('one', v.lives === 1); }
    this.shown += (v.you - this.shown) * Math.min(1, dt * 12); const a = Math.min(SCALES.length - 1, Math.floor(v.scale)), n0 = SCALES[a]!.ten, n1 = SCALES[a + 1]?.ten ?? n0, large = v.twist === 'scale', name = large ? `you are ${SCALES[a]!.name}` : 'you are'; if (this.label.textContent !== name) this.label.textContent = name;
    const t = large ? String(Math.round(n0 + (n1 - n0) * (v.scale - a))).replace('-', '−') : String(Math.abs(v.you - this.shown) < 0.6 ? v.you : Math.round(this.shown)), key = large ? `m${t}` : t; if (this.said !== key) { this.said = key; if (large) this.num.replaceChildren('10', el('sup', '', t), ' m'); else this.num.textContent = t; }
    const g = v.bodies.filter((b) => b.gift); this.tags.forEach((q, i) => { const b = g[i]; q.classList.toggle('on', !!b && v.choosing); if (!b || !v.choosing) return; const p = this.toScreen({ x: b.pos.x, y: b.pos.y - 1.2 }), x = GIFTS[b.gift!]; if (q.dataset.g !== b.gift) { q.dataset.g = b.gift!; q.replaceChildren(el('b', '', x.name), el('span', '', x.line)); } q.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, 0)`; });
    document.body.classList.toggle('flying', !paused && play);
  }
}
