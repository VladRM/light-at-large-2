/** Full screen, with the mouse kept inside while you play. Everything here may be refused by the browser; the game goes on without it. */
type Lockable = Navigator & { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } };
const KEY = 'light-at-large-outside:full';

export class Screen {
  readonly can = !!document.fullscreenEnabled;
  private mine = false; // we let the mouse go ourselves
  constructor(private stage: HTMLElement, private host: { playing(): boolean; changed(on: boolean): void; left(): void }) {
    document.addEventListener('fullscreenchange', () => { this.host.changed(this.on); if (this.on) this.hold(); else { (navigator as Lockable).keyboard?.unlock?.(); this.free(); this.host.left(); } });
    document.addEventListener('pointerlockchange', () => { if (this.held) return; if (!this.mine && this.on) this.host.left(); this.mine = false; });
  }
  get on() { return !!document.fullscreenElement; }
  get held() { return !!document.pointerLockElement; }
  /** you chose full screen the last time */
  get liked() { try { return this.can && localStorage.getItem(KEY) === '1'; } catch { return false; } }
  private like(yes: boolean) { try { localStorage.setItem(KEY, yes ? '1' : '0'); } catch { /* private window */ } }
  async enter() {
    if (!this.can || this.on) return; try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); this.like(true); } catch { return; }
    try { await (navigator as Lockable).keyboard?.lock?.(['Escape']); } catch { /* Esc then leaves full screen, and the game pauses */ }
  }
  toggle() { if (!this.on) { void this.enter(); return; } this.like(false); void document.exitFullscreen().catch(() => {}); }
  /** keep the mouse in; call it on a click */
  hold() { if (!this.on || this.held || !this.host.playing()) return; try { const p = this.stage.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* fine without */ } }
  free() { if (this.held) { this.mine = true; document.exitPointerLock(); } }
}
