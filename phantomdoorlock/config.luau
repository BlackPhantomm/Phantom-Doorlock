-- Phantom Doorlock configuration. Edit, then `restart phantomdoorlock`
-- in the server console. Doors themselves are made in the game with
-- /doorlock (admins), not here.
-- Created by BlckPhantom
Config = {
    -- Other Phantom scripts. None is needed, this one works on its own.
    -- true: work with it when it's on the server. false: ignore it.
    phantom_scripts = {
        inventory = true,    -- keycards and lockpicks as items
        postal = true,       -- lockpick alerts give the nearest postal
    },

    -- With the Onyx framework: jobs, duty and gangs are Onyx's, a player on
    -- a door's list is the character they play, and Onyx's log has the
    -- door edits, holds, lockdowns and lockpicks. XEL's jobs and gangs
    -- count when both run. Other scripts may lock and unlock doors when
    -- you allow them: onyx allow my_shop doors
    onyx = {
        on = true,           -- false: ignore Onyx
        staff = "admin",     -- the lowest rank that may open the door editor, false: none
    },

    -- Keys. Any key name FasterMP recognises ("e", "g", "f"...).
    -- Controller players use A for the use key either way.
    use_key = "e",       -- lock, unlock or open the keypad
    pick_key = "g",      -- start a lockpick on a door that allows it

    -- How far away the floating lock icon shows, in metres. The
    -- icon grows into a prompt within the door's own reach.
    icon_range = 8,

    -- Default reach for new doors, metres (each door can change it).
    default_reach = 2,

    -- Who may open the door editor (/doorlock):
    -- server admins always, plus anyone the server's permissions.txt
    -- allows "phantomdoorlock.admin", plus, with XEL running, staff
    -- whose group has this permission, plus, with Onyx running, its
    -- staff (see onyx above).
    admin_ace = "phantomdoorlock.admin",
    xel_admin_permission = "command.doorlock",

    -- Whose items open doors and pick locks: "phantominventory", "xel", or
    -- "auto" (Phantom Inventory when it runs, XEL otherwise).
    items_from = "auto",

    -- Passcodes: wrong tries before that player is locked out of
    -- that door's keypad, and for how long (seconds).
    passcode_tries = 5,
    passcode_lockout = 60,

    -- Lockpicking. Only on doors where the editor allows it.
    lockpick = {
        -- Item a player must carry. nil = no item needed (also what
        -- happens when neither Phantom Inventory nor XEL runs). With
        -- Phantom Inventory, using it by a door starts the pick too.
        item = "lockpick",
        -- Chance (0-1) the pick breaks on a failed try.
        break_chance = 0.35,
        -- Seconds before the same player may try that door again.
        cooldown = 20,
        -- Pins to set, by difficulty. More pins, smaller sweet spot.
        difficulty = {
            easy = { pins = 3, zone = 46 },
            normal = { pins = 4, zone = 34 },
            hard = { pins = 5, zone = 24 },
        },
        -- Tell these jobs of Onyx or XEL (on duty) when a door with
        -- "alert" on is being picked. Empty = nobody.
        alert_jobs = { "police" },
        alert_text = "Someone is picking the lock at %s.",
        alert_postal = " Postal %s.",   -- added when Phantom Postal runs
    },

    -- Items Phantom Doorlock adds to Phantom Inventory and XEL. Door
    -- access can use any item, these are just ready to go. Set to {} to
    -- add none. An item of the same name in Phantom Inventory's own
    -- config wins. With Phantom Inventory, using one of these by a door
    -- it opens locks or unlocks that door.
    items = {
        { name = "lockpick", label = "Lockpick", weight = 120, stack = 10,
          art = "pick", rarity = "uncommon",
          description = "Opens doors that let it. Can break." },
        { name = "keycard", label = "Keycard", weight = 20, stack = 5,
          rarity = "uncommon",
          description = "A door keycard. Which doors depends on the server." },
    },

    -- Activity log kept for the editor's Logs tab.
    log_size = 300,

    -- Texts players read. Translate freely. %s is filled in.
    text = {
        locked = "Locked",
        unlocked = "Unlocked",
        lock = "Lock",
        unlock = "Unlock",
        keypad = "Keypad",
        lockpick = "Lockpick",
        no_access = "No access",
        too_far = "You're too far from the door.",
        no_door = "That door no longer exists.",
        wrong_code = "Wrong code.",
        code_lockout = "Too many wrong codes. Try again in %ss.",
        need_item = "You need a %s.",
        no_pick_door = "There's no lock to pick here.",
        no_item_door = "That doesn't open anything here.",
        pick_cooldown = "Give it a moment before trying again.",
        pick_broke = "Your lockpick broke.",
        pick_failed = "The lock didn't give.",
        pick_done = "Lock picked.",
        not_empty_world = "Door locks need an empty-world server (empty_world = true in server.toml).",
        old_build = "Door locks need a newer FasterMP server (one with SixM.SetDoorLocked).",
        saved = "Door saved.",
        deleted = "Door deleted.",
        group_locked = "%s: %s doors locked.",
        group_unlocked = "%s: %s doors unlocked.",
        held_open = "Held open",
        held_unlocked = "Held unlocked",
        held_open_by = "%s is being kept open.",
        held_unlocked_by = "%s is being kept unlocked.",
        now_held_open = "%s is kept open until switched off.",
        now_held_unlocked = "%s is kept unlocked until switched off.",
        hold_off = "%s works normally again.",
        hold_doors = "%s doors",
        hold_usage = "Usage: /doorhold <door number or group> open|unlocked|off",
        no_admin = "You can't edit doors.",
    },
}
