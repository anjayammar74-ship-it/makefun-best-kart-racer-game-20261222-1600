# 🌱 Sprout Circuit GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/anjayammar74-ship-it/makefun-best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/anjayammar74-ship-it/makefun-best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Sow seeds behind your kart as you race — they sprout into vine boost pads
that anyone can ride.** The racing line is something the whole grid grows,
lap by lap: plant your boost line where rivals can't steal it, ride theirs
when they plant carelessly, or drop a Rain Cloud and grow every seed on the
track at once.

An original garden kart racer for the desktop browser. No downloads, no
network requests, no libraries — open `game/index.html` and race, or serve
it locally:

```sh
node serve.ts        # then open http://localhost:8080
```

## What's in the garden (66 content units)

- **8 tracks** — Clover Loop, Pumpkin Hollow, Lilypond Circuit, Berry
  Bramble Run, Sunflower Spiral, Mushroom Mile, Frost Fern Falls and the
  Firefly Night GP, each with its own hand-tuned silhouette and palette
- **12 racers** — you (Pip) plus 11 AI gardeners with names, colours and
  personalities (Bramble shoves, Sage farms vines, Fern calls the rain…)
- **10 items** from floating seed crates — Seed Satchel, Rain Cloud,
  Sunbeam Boost, Acorn Mine, Honey Slick, Pollen Shield, Magnet Glove,
  Gust Fan, Frost Fern and the Golden Carrot
- **8 modes** — Grand Prix, Sprint, Endurance, Time Trial, Reverse,
  Mirror, Night GP and Rainy GP (wet soil sprouts seeds twice as fast)
- **12 scenery/hazard kinds** — pines, mushrooms, boulders, puddles, hay
  bales, signposts, lanterns, flower patches, stumps, beehives, fences
  and reeds
- **16 named bends** signposted around every lap, from Snail Hairpin to
  Harvest Home

Plus: a start grid, lap counter and race clock, live standings with gaps,
a minimap that shows grown vines, drift physics, kart-on-kart shoving,
synthesised engine/item sounds, and a full results board with best laps.

## Controls

| Input | Action |
|---|---|
| WASD / arrow keys | Drive |
| **E** or right-click | Sow a seed behind your kart |
| Space | Use the held item |
| Shift | Drift |
| Hold mouse | Steer toward the pointer |
| P / Esc | Pause · R restart · M mute |
| Enter / arrows / click | Menu: start, pick track & mode |

## How a race works

You start 6th of 12 with six seeds in your pouch. Sow them on the racing
line out of corners; about a second and a half later each sprouts into a
glowing vine pad that boosts whoever rides over it — you next lap, or the
rival right behind you if you plant in the open. Crates refill your pouch
and hand out items; trailing racers draw stronger items, so no lead is
safe. First across the line after the final lap wins; the results board
shows everyone's time and best lap.

## Layout

- `game/index.html` — the page (static, offline)
- `game/src/main.js` — engine, physics, AI, rendering, HUD, menus
- `game/src/data.js` — all named content (tracks, racers, items, modes…)
- `main.ts` — entry program: copies `game/` + `screenshots/` to `/output`
  and writes the dossier with `vendor/makefun-game.ts`
- `serve.ts` — tiny local static server for play-testing
- `screenshots/` — real renders of the game (`?shot=grid|race|finish|menu`)

## License

MIT — see [LICENSE](LICENSE).
