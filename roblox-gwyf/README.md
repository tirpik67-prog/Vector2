# Gamble With Your Friends — Roblox Studio Movement Prototype

Inspired by **[Gamble With Your Friends](https://store.steampowered.com/app/3892270/Gamble_With_Your_Friends/)** (TEAM GWYF / TENSTACK, released May 1, 2026) — a 1–6 player co-op "casino crawler" set in *Jeff Booth's Paradise*: shared bank account, 5-minute days, rising daily quota, four themed floors, tickets, sketchy items, goofy first-person physics movement, proximity voice chat, and character customization ([Steam](https://store.steampowered.com/app/3892270/Gamble_With_Your_Friends/), [review](https://www.noobfeed.com/reviews/gamble-with-your-friends-review)).

This is **only the movement prototype + core systems**, no casino minigames yet.

## Install (recommended — one Script, no length limits)

1. Open a place in **Roblox Studio** (Edit mode).
2. In the Explorer, hover **ServerScriptService**, click the **+** button, choose **Script**.
3. Open that Script, delete the default `print("Hello world!")` line, and paste the **entire contents of [`server-script.lua`](server-script.lua)**.
4. (Optional) Rename it `GWYF_Main`.
5. Press **Play**.

That's one script — it runs the server systems, then clones itself into `ReplicatedStorage` with `RunContext = Client`, so the **same file** also runs the first-person movement + HUD on every player automatically (the officially recommended single-client-script pattern).

## Install (alternative — Command Bar)

1. **View → Command Bar** (Edit mode).
2. Paste the entire contents of [`command-bar.lua`](command-bar.lua), click **Run** (or **Ctrl+Enter**).
3. Press **Play**.

Both files contain the same game and are kept in sync. Re-running/re-pasting cleanly rebuilds everything.

## Controls

| Input | Action |
| --- | --- |
| `WASD` | Move (momentum-based, physics-y acceleration/friction) |
| Mouse | Look (auto mouse-lock; click to re-lock after Esc) |
| `Shift` | Sprint (FOV kick + faster bob) |
| `C` / `Ctrl` | Crouch (lower camera, slower) |
| `Space` | Jump (coyote time + jump buffer) |
| `T` | Custom player / camera settings panel |
| `M` | Admin panel (admins only) |
| `F3` | Debug menu |
| `R` | Reset to current floor spawn |
| `ProximityPrompt` | `E` by default — start day, interact with stations/shop |

## Admin panel (`M`)

Press **M** to open a server-validated admin panel with: **+ $500 / + $5,000 Bank**, **Bank = 0**, **+ 10 Tickets**, **Unlock ALL Floors**, **Start Day**, **End Day Now**, **Respawn All**, and **teleport to Lobby / Floor 1–4**. Every command runs on the server and re-checks admin status, so exploits can't fire it.

Who counts as an admin (checked on join and stored as the `GWYF_Admin` player attribute):
- **Everyone in Studio** play-tests as admin (`RunService:IsStudio()`).
- The **game owner** in live games (`game.CreatorId`, user or group-owner rank 255+).
- Anyone you add to the `ADMIN_USERS` table at the top of the admin section, e.g. `{["TheirRobloxName"] = true, [12345678] = true}`.

## Debug menu (`F3`)

Press **F3** for a live debug readout: **FPS**, **ping** (`GetNetworkPing`), **character position**, **speed + grounded state**, and a one-line dump of the shared server state (day/phase/floor/bank/tickets). It also includes two client-side test toggles:

- **Noclip** — walk through walls (falls into the void → void safety net catches you).
- **Fly** — `Space` to rise, `C`/`Ctrl` to descend, WASD + Shift to cruise.

## What's included

**Custom players (no default Roblox avatar)**
- `CharacterAutoLoads = false`; the server builds a welded, goofy stylized rig per player with an invisible `HumanoidRootPart` collision core (`PlatformStand = true`) so movement is fully custom and teammates bump each other physically.
- Randomized appearance on join: 4 skin tones, 6 suit colors, 6 accent/tie colors, 6 hats (None, Top Hat, Bowler, Cap, Crown, Horns), 4 faces (Grin, Blank, Shocked, Shades), 3 body builds.
- **Body builds change movement feel**: Chunky = 15% slower walk/sprint and 8% lower jump; Slim = 10% faster and 6% higher jump.
- Live customization via `T` → `Customize` RemoteEvent → server attributes → rig rebuild in place.
- Accessibility options mirroring the original: **Camera Bob** on/off and **Camera Smoothing** 0–100%.
- Void safety net (falling below Y −80 teleports you back) and auto-respawn on death at your current floor.

**Movement system (client)**
- Ground/air acceleration, friction, air drag, sprint/crouch max speeds, jump with coyote time and input buffer, stair step-up assist (2.3 studs), grounded raycast, scriptable first-person camera with yaw/pitch, head bob, strafe roll, smoothed follow, sprint FOV, and `LocalTransparencyModifier` so your own body never blocks the view.

**Core systems (server)**
- `ReplicatedStorage.GWYF_Proto.State` attributes + `StateChanged` RemoteEvent: `Day`, `Phase` (`Lobby`/`Casino`/`Result`), `TimeLeft`, `Bank`, `Quota`, `Tickets`, `Floor`, `UnlockedFloor`.
- Shared bank (`addBank`), tickets (`addTickets`), 5-minute day loop (`startDay`/`endDay`), quota scaling (`$500 × 1.6^(Day-1)`), floor unlocks at `$500 / $2500 / $10000`.
- Remotes: `StateChanged`, `Customize`, `Action`, `Notify`. `Action` supports `"StartDay"`, `"Elevator"`, `"Station"`, `"BuyItem"`, `"Bet"`.
- `STATION_HANDLERS` table — the hook where each casino minigame will be plugged in later.

**World builds (`GWYF_World`)**
- **Lobby:** platform with the *Jeff Booth's Paradise* gate + neon sign, limo prompt (starts the 5-minute day), customization mirror, item shop placeholder.
- **Grounds:** driveway connecting lobby to the tower, parking lot with painted stalls + 4 colored cars, palm trees, a glowing fountain.
- **Tower:** 4 colored casino floors, each with wall pillars, a floor-name sign, 4 station pedestals (Blackjack, Roulette, Slots, Plinko — prompts are stubs), 3 slot-machine props with neon screens, 2 felt game tables, a bar with back shelf, glowing bottles and stools, and a hanging chandelier.
- **Roof:** slab + giant neon *JEFF BOOTH'S PARADISE* rooftop sign, antenna with beacon, 4 AC units.
- **Movement playground:** stacked staircases with connecting bridges (ground → floor 4), a long slope-testing ramp (ground → floor 2), up/down teleport pads on every floor, and a bounce pad.

## Where to add the next features

1. **Casino minigames:** register functions in `STATION_HANDLERS["F1 BLACKJACK"] = function(pl, amount) ... end` and call `addBank(winnings)` / `addTickets(n)`.
2. **Sketchy items:** implement `"BuyItem"` in `handleAction`, store owned items as player attributes, and apply modifiers to `STATION_HANDLERS`.
3. **Persistence:** save `appearance()` and `G` (bank, tickets, day) with `DataStoreService` on `PlayerRemoving` / `endDay`.
4. **Voice chat / emotes:** add proximity voice via `VoiceChatService`, and emotes by animating the welded rig parts.
