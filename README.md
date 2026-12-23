# Phantom Doorlock

**Door locks for FasterMP: real game doors, locked for everyone,
set up in the game with a radar, and a UI that looks the part.**
Created by BlckPhantom

![Phantom Doorlock: the editor, entity finder, keypad, lockpick and door prompts](docs/showcase.jpg)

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
- **Entity finder.** A second radar in the editor that shows
  everything around you, not just doors: map objects (furniture,
  props, posts), vehicles, people, players, ATMs and fuel pumps,
  each with its id, model, position, heading and distance. Filter
  by kind, search, copy any value or the whole thing as a Luau
  table, and show it in the world. **Aim mode** hides the editor:
  look at anything, press E, and you get what's there
- **Move any window.** Drag the editor by its header or the grip,
  and the keypad and lockpick by their grips. Each one stays
  where you put it. Double-click a grip, or press Reset position,
  to put it back in the middle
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
- **Keep open or keep unlocked**: two switches in a door's
  editor (or the Hold button in the door list, or `/doorhold`).
  A held door stays that way until someone switches it off:
  keys, keypads, auto-lock and group lockdowns leave it alone.
  Saved, so it survives restarts. Good for shop fronts during
  opening hours and gates on event nights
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

## Screenshots

From the real page, with demo data. In the game, the game is behind it.

| The door list | Entity finder | Aim mode |
|---|---|---|
| ![The door list](docs/screenshots/door-editor.jpg) | ![Entity finder](docs/screenshots/entity-finder.jpg) | ![Aim mode](docs/screenshots/aim-mode.jpg) |
| Door settings | Scanning for doors | Keypad |
| ![Door settings](docs/screenshots/door-settings.jpg) | ![Scanning for doors](docs/screenshots/scan-doors.jpg) | ![Keypad](docs/screenshots/keypad.jpg) |
| Lockpick | Door icons and alerts | A window moved aside |
| ![Lockpick](docs/screenshots/lockpick.jpg) | ![Door icons and alerts](docs/screenshots/door-icons.jpg) | ![A window moved aside](docs/screenshots/moved-window.jpg) |

## Needs

- A FasterMP server with **`empty_world = true`** in
  `server.toml`. FasterMP only lets scripts hold doors locked in
  an empty world. XEL's ready-to-play pack already has it on
- **Phantom Inventory** or **XEL** for items (keycards, lockpicks).
  With Phantom Inventory, using a keycard or lockpick from the
  inventory or a hotkey works on the door you stand at. With both,
  they share XEL's items. `items_from` in the config picks one
- **Onyx** or **XEL** for jobs and gangs. Without them the doorlock
  still works with players, aces, passcodes and admins
- For the radar scan: a FasterMP build with `world.doors`.
  On an older build: stand at the door, press F9, type
  `doorprobe`, and paste the id (or the whole line) into the box
  under the radar

### On today's FasterMP release (p11.202, build 197)

Locks, access, keypads, lockpicks, groups, auto-lock, the log
and the editor all work. A few parts wait for functions that
release doesn't have yet, and fill in by themselves once it does:

| Part | Needs | On p11.202 |
|---|---|---|
| Lock icons on the doors | `world.project` | One prompt low in the middle of the screen for the door you stand at |
| Radar door scan | `world.doors` | Type or paste the id from `doorprobe` |
| Map objects in the finder | `world.parts` | Not listed. Cars, people, players and ATMs are |
| Aim mode | `world.raycast` | Picks from what the scan found, by where your camera looks |

## The entity finder

Open `/doorlock` and go to **Entity finder**. **Scan everything**
lists what's around you, up to 50 m:

| Kind | Where it comes from | What you get |
|---|---|---|
| Doors | your game (`world.doors`) | door id, position, the game's lock state |
| Objects | your game (`world.parts`) | model, position. The nearest 300 |
| Vehicles, people | the server's shared objects | object id, model, position, heading, who made it, whose game runs it |
| Players | the server | id, name, position, heading |
| ATMs, pumps | your game (`atm.near`, `pump.near`) | the nearest one of each, within 10 m |

**Aim at it** reads what your camera points at (`world.raycast`):
the entity's id when you look at a car, person or object, and the
point and distance otherwise. Press E to take it, Backspace to go
back. Doors and objects at that point are added too. On a build
without `world.raycast` it picks, from what the scan found, the
thing nearest the line your camera looks along.

Only editors (the same people who can open `/doorlock`) can scan,
and once a second at most.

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
`permissions.txt` allows `phantomdoorlock.admin`, with XEL
staff whose group has `command.doorlock`, and with Onyx its
staff from admin up.

## Commands

```
/doorlock                    the editor (admins)
/doorgroup <group> lock      lock every door in a group
/doorgroup <group> unlock    unlock every door in a group
/doorhold <door|group> open      keep a door (or group) wide open
/doorhold <door|group> unlocked  keep it unlocked
/doorhold <door|group> off       back to normal
doorlock                     in the server console: list doors
```

`<door>` is the door's number from the console list (`12` or
`#12`). `/doorhold` works for editors, and for anyone with
access to every door it covers, so a shop owner can open up in
the morning without an admin.

## With Onyx

On a server with [Onyx](https://github.com/BlackPhantomm/Onyx)
0.12.0 or later this works by itself, whichever starts first:

- **Jobs, duty and gangs** are Onyx's. The editor lists them, with
  the grades by name: "Police · Sergeant and up"
- **Players** you add to a door are the character they play now.
  Their other characters don't get in. Players added before that,
  by account, still do
- **Lockpick alerts** go to those on duty in the jobs in `alert_jobs`
- **Onyx's staff** from admin up open the editor, the radar and the
  entity finder included, with `/doorlock`
  or from the admin menu (F10, World). Another rank, or none:
  `staff` in the config
- **Onyx's log** has door edits, holds, lockdowns, lockpicks and
  code lockouts. Every lock and unlock stays in Activity

With XEL there too, XEL's jobs and gangs count. `onyx.on = false`
in the config ignores Onyx.

### For other scripts

Server scripts can use these with `call("phantomdoorlock", ...)`.
What can't be done gives `nil` and why.

| Call | Gives |
|---|---|
| `"GetDoors"` | A list of `{ id, name, group, locked, held, x, y, z }` |
| `"GetDoor", id` | One of them |
| `"IsDoorLocked", id` | true or false |
| `"CanOpenDoor", source, id` | Has this player access? Codes and lockpicks don't count |
| `"SetDoorLocked", id, locked, source?` | true |
| `"SetGroupLocked", group, locked, source?` | How many doors changed |

The last two need Onyx, and the owner's yes in the server console:
`onyx allow my_shop doors`. `source` is who did it, for the log.
A held door gives `nil, "held"`.

## Other Phantom scripts

None of them is needed. This one works on its own, and works with the others
when they are on the same server. `phantom_scripts` at the top of the config has
a yes or no for each:

| Script | What you get together |
|---|---|
| `inventory` | Keycards open doors. Lockpicks are needed, start from the inventory and can break |
| `postal` | Lockpick alerts to the police say the nearest postal |

`true` works with it when it runs, `false` ignores it. Start order doesn't matter.

## Config

`phantomdoorlock/config.luau`: keys (`use_key`, `pick_key`), how
far icons show, passcode tries and lockout, lockpick item,
break chance, cooldown, difficulty, which jobs get lockpick
alerts, what comes from Onyx (`onyx`), whose items count (`items_from`), the items Phantom
Doorlock adds (`lockpick`, `keycard`; one that is there already
stays as it is), log size, and every text players read.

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
  restart" state, except held doors, which stay held
- The finder lists what FasterMP can see. The game's own traffic
  and pedestrians show up only once they are shared objects;
  aim mode still gives you their entity id
- Copy buttons need the game's browser to allow copying. If it
  doesn't, select the text and press Ctrl+C
- "Swing open" needs a FasterMP server with `SixM.SetDoorOpen`.
  On older ones doors still lock and unlock, but "swing open"
  and "keep open" don't hold them open (keep unlocked still works)

## Honest status

v1.5.0. The server side was tested against a real FasterMP server
(its `main` of 2026-12-22) with XEL 1.1.0, Phantom Inventory, both and scripted players (access, passcodes, lockouts,
auto-lock, groups, lockpicks, bad input, restarts, held doors,
the entity finder's server side), and with Onyx 0.12.0 (jobs, duty,
gangs, characters, staff, its log, alerts, other scripts). The whole UI was driven in a browser,
moving windows included. Not yet checked in the game itself:
the radar scan (`world.doors` is new in FasterMP), the entity
finder's game side (objects, ATMs, pumps and aim mode), the icon
positions over real doors, whether the game's browser keeps a
moved window's place between sessions, and the lock holding from
both players' sides (held doors included). If anything is off, screenshot the console or F9
and send it.

## Licence

MIT, see `LICENSE`. `xel.luau` is XEL's SDK, copied unchanged
as XEL asks, and keeps its own licence (LGPL-3.0-or-later).
