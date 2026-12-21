-- Phantom Doorlock configuration. Edit, then `restart phantomdoorlock`
-- in the server console. Doors themselves are made in the game with
-- /doorlock (admins), not here.
-- Created by BlckPhantom
Config = {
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
    -- whose group has this permission.
    admin_ace = "phantomdoorlock.admin",
    xel_admin_permission = "command.doorlock",

    -- Passcodes: wrong tries before that player is locked out of
    -- that door's keypad, and for how long (seconds).
    passcode_tries = 5,
    passcode_lockout = 60,

    -- Lockpicking. Only on doors where the editor allows it.
    lockpick = {
        -- XEL item a player must carry. nil = no item needed
        -- (also what happens when XEL isn't running).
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
        -- Tell these XEL jobs (on duty) when a door with
        -- "alert" on is being picked. Empty = nobody.
        alert_jobs = { "police" },
        alert_text = "Someone is picking the lock at %s.",
    },

    -- XEL items Phantom Doorlock adds when XEL runs. Door access can
    -- use any item, these are just ready to go. Set to {} to add none.
    items = {
        { name = "lockpick", label = "Lockpick", weight = 120,
          description = "Opens doors that let it. Can break." },
        { name = "keycard", label = "Keycard", weight = 20,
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
