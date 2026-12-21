# Phantom Doorlock

**Door locks for FasterMP: real game doors, locked for everyone,
set up in the game with a radar, and a UI that looks the part.**
Created by BlckPhantom

Walk up to a door, open `/doorlock`, hit Scan and the radar
shows every game door around you. Pick one (or up to four for
double doors and gates), say who gets in, save. From then on the
server holds that door locked for every player with FasterMP's
own door policy: no snap gun, no shoulder barge, no walking
through. People with access press E and it opens.

## Features

- **Finds the doors for you.** The editor's radar lists the
  game's doors around you with their real ids, turned the way
  you face, and labels them in the world so you see which is
  which. No `doorprobe`, no copying hex codes (you still can
  type one in)
- **Floating lock icons** on each door: a small glass orb, red
  when locked and mint when open, that grows into a prompt as
  you walk up: `E Unlock`, `E Keypad`, `G Lockpick` or
  `No access`. Ripples and a shackle that snaps when the state
  changes, a click you hear when someone near you uses a door
- **Access** by job (with lowest grade, and on duty only if you
  want), gang, item (keycards), chosen players, `permissions.txt`
  aces, or everyone. Admins open everything (config)
- **Keypads** with a passcode, for anyone who knows it. Wrong
  codes lock that player out of that keypad for a while
- **Lockpicking** on doors that allow it: a dial minigame
  (easy, normal, hard), a lockpick item that can break, a
  cooldown, and an optional alert to on-duty police
- **Double doors and gates**: up to 4 game doors in one entry,
  always locked together
- **Auto-lock** after a set time, **swing open** for gates and
  garage doors, **hidden** doors that work but show no icon
- **Groups and lockdowns**: lock a whole building from the
  editor (hold to confirm), or `/doorgroup mrpd lock`. Anyone
  with access to every door in the group may do it
- **Activity log**: who opened what, how (key, code, pick,
  auto, group, editor) and when
- Sounds made by the page itself, no audio files. Can be muted
  in the editor
- The server decides everything. The game only asks. Keys and
  passcodes never leave the server, players' games never see
  who has access, and the editor checks every value it gets

## Needs

- A FasterMP server with **`empty_world = true`** in
  `server.toml`. FasterMP only lets scripts hold doors locked in
  an empty world. XEL's ready-to-play pack already has it on
- **XEL** for jobs, gangs and items. Without XEL the doorlock
  still works with players, aces, passcodes and admins
- For the radar scan: a FasterMP build with `world.doors`.
  On an older build the editor says so and you type the id from
  the F9 console's `doorprobe` instead

## Install

1. Copy the `phantomdoorlock` folder into your server's
   `resources/`.
2. In the server console: `refresh`, then `start phantomdoorlock`.
3. In the game, as an admin: `/doorlock`.

## Making a door

1. Stand at the door. `/doorlock`, then **Scan & add**.
2. Press **Scan**. The radar shows the doors around you; the
   numbered labels in the world tell you which is which.
3. Click one (or both halves of a double door), then
   **Create door from selection**.
4. Name it, give it a group if you like, pick who gets in,
   save.

Who can open the editor: server admins, anyone the server's
`permissions.txt` allows `phantomdoorlock.admin`, and with XEL,
staff whose group has `command.doorlock`.

## Commands

```
/doorlock                    the editor (admins)
/doorgroup <group> lock      lock every door in a group
/doorgroup <group> unlock    unlock every door in a group
doorlock                     in the server console: list doors
```

## Config

`phantomdoorlock/config.luau`: keys (`use_key`, `pick_key`), how
far icons show, passcode tries and lockout, lockpick item,
break chance, cooldown, difficulty, which jobs get lockpick
alerts, the items Phantom Doorlock adds to XEL (`lockpick`,
`keycard`), log size, and every text players read.

## Limits

- FasterMP holds at most **256** door rules per server. Each
  game door in an entry is one. The editor shows how many are in
  use
- Only the game's own registered doors. Custom map doors that
  `doorprobe` doesn't list can't be locked
- The lockpick minigame runs in the player's game, so its result
  is a claim. The server makes it cost something: a ticket per
  try, a minimum time, a cooldown, the item, and an alert
- A restart puts every door back in its "locked after a
  restart" state
- "Swing open" needs a FasterMP server with `SixM.SetDoorOpen`.
  On older ones doors still lock and unlock, but don't hold open

## Honest status

v1.0.0. The server side was tested against a real FasterMP server
with XEL and scripted players (access, passcodes, lockouts,
auto-lock, groups, lockpicks, bad input, restarts). The whole UI
was driven in a browser. Not yet checked in the game itself:
the radar scan (`world.doors` is new in FasterMP), the icon
positions over real doors, and the lock holding from both
players' sides. If anything is off, screenshot the console or F9
and send it.

## Licence

MIT, see `LICENSE`. `xel.luau` is XEL's SDK, copied unchanged
as XEL asks, and keeps its own licence (LGPL-3.0-or-later).
