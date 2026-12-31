# GWYF Web — Gamble With Your Friends (browser prototype)

A 3D browser version of the *Gamble With Your Friends* loop (Steam app 3892270, TEAM GWYF / TENSTACK): first-person cartoon casino, 5-minute days, shared bank, rising loan-shark quota, playable games of chance, and AI gamblers to lose money with.

**Play:** serve this folder statically and open it (any static server works — `python3 -m http.server 8000`, then http://localhost:8000). No build step, no install; Three.js r149 is vendored in `vendor/`.

## Features

- **First-person movement** — WASD + mouse look (pointer lock), sprint with FOV kick, jump, momentum/friction physics, step-up stairs, head bob, visible body when you look down.
- **The GWYF loop** — 5:00 days, quota `$500 × 1.6^(Day−1)`, new games start with a **$200** shared bank, +3 Tickets on quota / +1 pity Ticket on miss, **VIP mezzanine unlocks at $2,500** with high-stakes tables, save persists in `localStorage`.
- **Visuals (v2)** — procedural textures (felt, wood grain, marble, carpet, wallpaper, starry night sky, pinstripe suits, card faces), real-time shadows, spotlights over tables, city skyline, dust motes in the light, paintings, columns, chandeliers, velvet rope at the VIP stairs.
- **3D props (v2)** — spinning roulette wheel with numbered pockets, slot reels that scroll and stop on the same symbols as the popup, blackjack cards dealt face-up/face-down on the table, bar with bottles and glasses, stools.
- **Characters (v2)** — jointed arms and legs with a walk cycle, celebrate pose on wins, head-shake on losses; `H` opens a how-to-play screen.
- **Four playable minigames** — Blackjack (3:2, dealer stands on 17), Roulette (colors/odd/even/half 2×, straight number 36×), Slots (pairs 1.5×, triples up to 77×), Plinko (0.2×–10× buckets, real bouncing-ball physics). All bets and payouts run through the **shared bank**.
- **AI gamblers** — Ricky, Lola and Dice wander the floor, bet into the shared bank, win/lose with emote jumps and toasts.
- **Custom player** — suit color, skin tone, accent, hat (Top Hat / Bowler / Cap / Crown / Horns), body build — Slim is faster and jumps higher, Chunky is slower and wider. Press **T** to re-open.
- **Admin panel (M)** — +$500/+$5,000, bank reset, +10 tickets, VIP unlock, skip day, respawn, wipe save.
- **Debug overlay (F3)** — FPS, position, speed, day/bank/quota state.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / mouse | Move / look (click canvas to lock) |
| `Shift` | Sprint |
| `Space` | Jump |
| `E` | Play nearest station / limo |
| `T` | Customize player |
| `M` | Admin panel |
| `F3` | Debug overlay |
| `R` | Respawn at plaza |
| `H` | How to play |

## Files

- `index.html` — HUD, start screen, modals
- `style.css` — casino-dark UI theme
- `game.js` — the whole game (scene, movement, systems, minigames, AI)
- `vendor/three.min.js` — Three.js r149 (vendored)

## Roblox version

The Roblox Studio variant of this prototype lives in [`../roblox-gwyf/`](../roblox-gwyf/) (`server-script.lua` — paste into a Script under ServerScriptService).
