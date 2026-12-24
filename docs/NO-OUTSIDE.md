# NO OUTSIDE · what you go round becomes you

Why: The Round and Everyone were well made but not fun: the verb came every 5-10 s and the rest was waiting, nothing grew,
every run was the same. Here the verb never stops, everything you do makes you bigger, and runs differ.
Revision 2 (player: "you can't really lose so there is no stake", loops only "a little bit good" before the gifts): hits cost
something that does not come back, runs can be lost, big loops give a moment of power, gifts come sooner and in threes.

## The toy
You are a light that follows the pointer fast and firmly. Behind you hangs a LINE: where you have just been.
Dark ones cannot cross it. When a loop closes, everybody inside becomes a bead on your line: it gets longer.
Two ways to close: come back to your own line with somebody inside, or CLICK: your two ends meet in a straight line (the CHORD).
A line lying across itself with nobody inside does nothing. A click with nobody inside spends the line.
Many at once are worth much more than one by one (n + n*n/6).

## Ablaze
A loop of three or more sets you on fire for 1-3 s: you fly through the dark ones and take whom you touch (1, 2, 3, 4... beads
in a row), and they flee. So the bold loop is the safe one, and the timid one leaves you cold.

## What is at stake
- Three lights circle you. A touch puts one out AND breaks the whole line: every bead flies off in up to seven pieces.
- A piece remembers you for about four seconds: fly over it, or go round it. Then it forgets you, goes dark and hunts you.
  Going round it still brings back everything that was in it.
- Only a loop of seven or more gives a light back.
- No light left: the last breath, once a run. The world nearly stops; go round somebody in time and you are back, burning,
  with one light. Otherwise the run is over. A click starts the next one at once.
- kin: hunts your head. swift: aims at your LINE and cuts it. heavy: leans on the line until it gives; worth 4. pair: two on
  one thread, only taken together (or burnt). sleeper: harmless.

## Full, and inside out
From act 2 on everybody caught fills you. When full, a CLICK with nobody inside takes everybody OUTSIDE. Keep it for trouble.

## Gifts
After each sky and once in the last one: three pale lights, take one, five in a run.
long, quick, echo, kindle, hold, elsewhere, mend, tide, sun, spark, thorn, many: names and lines in `GIFTS` (game.ts).
Seven are there from the start (`FIRST`). Every run past the first sky adds one of the others (`LATER`), and it is offered first next time.

## The first four levels (`levels.ts`), one more twist each on going round things
The player on revision 2: "we are on the right track", hits mattered, wanted the next run, "too easy but we can add more
difficult levels onwards". So level one stays the way in. Winning a level opens the next; losing begins the same one again.
Choose on the title or in the pause menu. For trying things: `?all` opens every level, `?level=0..8` (8 is The Dark), `?from=0..5` (sky), `?first`.
1. **First Light** · What you go round becomes you. As before.
2. **Night** · You see by your own light: round your head and along your line. A longer line sees more, so a hit takes your sight
   too. Every loop lights up the dark for a moment (`flares`); ablaze you see further. Unseen dark ones keep a faint glint.
3. **The Well** · A dark sun draws you, your line and the dark ones, who swing round it. Touching it costs a light. Going round
   the Well itself takes everybody who circles it. From the fourth sky on it wanders. Last loop: round the Well.
4. **The Other** · Somebody like you, with a line. It flies wide circles round the place where you linger and closes them: get out,
   or fly through its line to cut it (its beads come loose, take them). It also takes dark ones for itself. Going round it breaks
   one of its rings and moves it away; the last ring makes it you. One at a time until the fourth sky, then two.
   Last loop: round the Other, who no longer wants to harm you. "There was never another."
New rule everywhere: a line that has been at rest for 2.5 s slowly draws in. (Sitting in a corner behind it was perfectly safe.)

## Four wilder ones: each bends something the first four take for granted
The player on revision 3: "a solid base to build upon. add more mindbending levels. think bigger, wilder". So no new enemies here:
space, time, self and size.
5. **No Edge** (space) · The sky is one tile of 12 x 7.2 that repeats, and you see a dozen of them (`View.tile`, `zoom` 1.3). There is
   one of everybody: a loop round any copy takes them. Fly straight on for a whole tile and your head meets your own tail: a
   line round the whole world ('round'), it takes everybody close to it and is spent. Last act: only that ends it.
6. **Still** (time) · Time runs as fast as you fly (`flow`): at rest all is still and you can think. Fly back along your own line
   and time runs backwards (`back`): the dark ones return to where they were, your line comes in, and nothing can hurt you
   meanwhile. Lights you lost stay lost. Last act: do nothing at all for a moment.
   Waiting was the best way to play ("motivated to wait more than necessary"), so stillness runs out (`CALM`, `View.calm` 1..0): about
   3 s of full rest, spent in real time by as much as the world is slowed, so creeping is no way round. Whom you take gives it back
   (a loop of three nearly all of it), flying only a little. Empty, time runs on by itself, and stopping works again from 0.4 on. Flying back
   along your line always works, dawdling there does not. Nothing is spent between rounds, while you choose a gift, in the last breath
   and in the last act; every round begins full. You see it as a ring of light round your head that shortens (`render/Calm.ts`): pale blue,
   warm when little is left, undone when it is out, with a mark where stopping works again; gone when full and flying.
7. **The Mirror** (self) · You are two lights, the head and a twin at (-x, -y), each with a line; one pointer moves both. Every loop closes twice. When your head
   reaches the twin's line the two halves join into one shape round the middle, so half a circle there is enough. Never within 0.8 of
   the middle, where the two lights meet. Most dark ones appear in the middle and wait, torn between the two of you, until a light comes
   near or 10 s have passed; the rest hunt from the edges. Three rounds of six groups
   (`MIRROR` in game.ts), a short breath and a light back between them, no gifts: the first to learn on, then sharp ones and pairs, then
   heavy ones and a ring that closes in on both of you. It sounds like First Light, and climbs through all of it (`musicOf`). It took the place of The Dark, so its best is kept under a key of its
   own (`Level.key`).
8. **Larger** (size) · Whom you take makes you larger, so the world shrinks round you. Dust is taken in passing, your equals by a
   loop, giants by a long one, until you have outgrown them. From a grain of dust (10^-5 m) to everything (10^26 m) in five
   leaps (`SCALES`). A touch makes you smaller, and costs more the larger you are. Last act: one is left, and it is everything.
   "Fun but not hard enough", so the giants act (`GIANT`): one aims (a red line, about a second), hurls itself at where you were
   and breaks your line if it passes over it, then lies dazed for 1.7 s: go round it now. Each scale adds something. Dust: no
   giants. Stone: one that lunges. Moon: two smaller ones come off it where it lands. Star: two giants, and what comes off is
   sharp. Galaxy: they often lunge twice. It takes longer to outgrow each scale (`GROW.act`), and every new
   scale gives one light back. After a hit dust stays dust: when it grew back into enemies there were up to 50 of them.
   "Too fast, more time in each size": `GROW.act` went from 2.4 2.4 3 4.8 7 to 4 4.4 5.4 8.4 12. After a leap there is only dust for 3 s
   (`settle`), then what a scale adds comes one after the other: sharp ones, the first giant, the second (`sharp`, `from`, `second`). As dust and as a
   star a ring closes in after a third (`ring`). A light comes back at each third, a touch costs less, and the dark ones are a little slower.

## Not in the list: The Dark (`?level=8` only; `TRIALS` in levels.ts, `DARK` in game.ts)
It was the seventh level until The Mirror took its place. It opens and saves nothing.
You are all the dark ones, and the game flies the light, with the same rules and the same mind as our test
players (`bot.ts`). The pointer pulls all of you (`will`); a CLICK makes you leap apart, and in a leap no line holds you, but
you are slow for a moment after. Touch the light: it loses one of its lights, its line breaks and what it loses is you again.
Whoever puts out its last one lights up and is the next light. All of you taken: over. No gifts here.
Five lights, one after another, with 1, 2, 3, 4 and 5 lives. Each is announced ("Light 2 of 5. It has two lives now.") while
it stands still for `DARK.halt` 3.2 s, the dark ones held `DARK.clear` 2.6 off it; it cannot be hurt for 1.2 s more. Under
your count: which light of five (five marks) and what it has left. The lights (speed of yours / shy from how far / mind):
0.6/0.3/slow, 0.66/0.4/slow, 0.72/0.5/slow, 0.82/0.7/slow, 0.86/0.8/plain. A leap again after `DARK.wait` 1.5 s, slow for
`DARK.tired` 0.35 s. Round 1 can be won by only chasing it (29 of 30 runs of a script that never clicks, about 7 s).
Last act: nobody hunts, let it go round you.

## The end
Nobody left. "Go round once more." `one` runs 0..1, all becomes one light. "There was never an outside."
A click then goes on to the next level; after the last one in the list (Larger) it goes to the main menu. After a lost run it begins again at once.

## Measured (bots that know the lesson and all gifts, 60 runs each; share of runs won)
| | good (practised) | plain | slow (clumsy) |
|---|---|---|---|
| First Light | 63 % | 60 % | 27 % |
| Night | 42 % | 43 % | 8 % |
| The Well | 35 % | 33 % | 8 % |
| The Other | 40 % | 43 % | 8 % |
| No Edge | 72 % | 72 % | 28 % |
| Still (100 runs) | 49 % | 43 % | 20 % |
| The Mirror (100 runs) | 84 % | 57 % | 47 % |
| Larger (100 runs) | 23 % | 28 % | 1 % |
| The Dark, not in the list (40 runs) | 95 % | 90 % | 45 % |
A won run lasts about 2 minutes, of Larger about 4 (45 to 50 s as dust and as a stone, about 40 as the moon, 45 as a star, 60 as a galaxy).
In Still two more styles stop to look: `brief` for a moment, `wait` for as long as anything is left. 100 runs each: `brief` wins 55 % (165 s),
`wait` 46 % (232 s). `FREE=1` measures Still without the limit.
A very first run of First Light (with the lesson) is easier: plain won about 80 %. The bots see
Night better than a person does (they react at once to whatever is faintly visible), so Night is harder than its numbers.
The same goes for No Edge: a bot is never confused by the copies. In The Dark the bots play the pack and a slowed-down bot flies the light.
