# No Outside (now at /)

Eight levels (First Light, Night, The Well, The Other, No Edge, Still, The Mirror, Larger), each about 2 minutes if you survive (Larger about 4): draw loops with your line of light; what you go round becomes you. Three lights to lose; every run adds a gift. A ninth, The Dark, is only at `?level=8`. Rules and look: `docs/NO-OUTSIDE.md`, code: `src/outside/`, tuning: `FEEL` and `ACTS` in `src/outside/game.ts`.
Measure: `LEVEL=0..8 npx vite-node scripts/outside-sim.ts`. Real page: `node scripts/outside-check.mjs hand|end|frames|lost|screen|levels <folder>`. Pictures: `node scripts/outside-reel.mjs`. Sound: `node scripts/outside-listen.mjs`. `?from=1..5` starts at a later part, `?bot=plain` plays by itself, `?first` plays as if for the first time. Full screen: button on the title, or F (`src/outside/screen.ts` also keeps the mouse inside).

Earlier versions: `/everyone.html` and `/round.html`.

---

# Everyone (at /everyone.html)

One level, about 2–3 minutes: everything that hunts you is you. Rules and look: `docs/EVERYONE.md`, code: `src/many/`, tuning: `FEEL` and `MOVES` in `src/many/game.ts`.
Measure: `npx vite-node scripts/many-sim.ts`. Pictures: `node scripts/many-reel.mjs`. `?from=1..5` starts at a later part, `?bot=plain` plays by itself.

---

# Light at Large · The Round (poc v3)

One screen, one light, about 5 minutes. Move, and click to leap from star to star. Every ten seconds time comes round again, and the
ten seconds you just flew fly beside you. No voice; the story is a few lines of text.

    npm install
    npm run dev      # http://127.0.0.1:5203

**Controls:** click or space to leap (hold to chain) · mouse, touch, arrows/WASD or gamepad stick · click to begin · ESC pause and chamber choice · R restart chamber · M sound.

**URL options:** `?chamber=1..6`, `?auto=1` (it plays itself), `?bot=ok|clumsy|perfect`, `?debug=1` (plain picture).

**Checks:** `npm test`, `npm run build`, `node scripts/play.mjs` (whole game with a real pointer, pictures in
`shots/play`), `node scripts/listen.mjs` (renders and measures the score), `node scripts/look.mjs` (pictures).

Design: `docs/DESIGN.md`. Contract between core, render and audio: `src/core/types.ts`.
