-- Phantom Doorlock server: who may lock and unlock which door.
-- Created by BlckPhantom
--
-- The server decides everything here. A player's game only says
-- "I pressed E at door 12" and the server checks the door exists,
-- that they stand at it, and that they have access, then sets the
-- lock with FasterMP's door policy (SixM.SetDoorLocked), which every
-- game obeys. A door entry can hold up to 4 game doors (double
-- doors, gates) that always lock together.
--
-- Access: everyone, server admins, permissions.txt aces, chosen
-- players, items (keycards) from Phantom Inventory or XEL, and with Onyx
-- (with_onyx.luau) or XEL running: jobs (with a lowest grade and optionally
-- on duty only) and gangs. XEL's count when both run. Passcodes and
-- lockpicks are other ways in for people without access.
--
-- Player keys are kept on the server only: clients, the editor
-- included, only ever see names and opaque refs.

local cfg = Config or {}
local T = cfg.text or {}
local PICK = cfg.lockpick or {}

local MAX_RULES = 256       -- FasterMP's limit of door rules per server
local MAX_PARTS = 4         -- game doors in one entry
local EVENT = "phantomdoorlock:"

local function say(key, ...)
    local s = T[key] or key
    if select("#", ...) > 0 then
        return string.format(s, ...)
    end
    return s
end

local function log_console(text)
    print("[phantomdoorlock] " .. text)
end

local function epoch()
    local ok, t = pcall(os.time)
    if ok and type(t) == "number" then return math.floor(t) end
    return 0
end

local function int(v, lo, hi)
    local n = tonumber(v)
    if not n or n ~= n or n % 1 ~= 0 then return nil end
    if (lo and n < lo) or (hi and n > hi) then return nil end
    return n
end

local function num(v, lo, hi)
    local n = tonumber(v)
    if not n or n ~= n or n == math.huge or n == -math.huge then return nil end
    if (lo and n < lo) or (hi and n > hi) then return nil end
    return n
end

-- Trimmed text of at most `max` bytes, or nil when empty.
local function text(v, max)
    if type(v) ~= "string" then return nil end
    local s = v:gsub("[%c]", ""):match("^%s*(.-)%s*$")
    if s == "" then return nil end
    return s:sub(1, max)
end

-- Names of jobs, gangs, items, aces and groups: plain words.
local function word(v, max)
    local s = text(v, max or 48)
    if not s or not s:match("^[%w_%.%-]+$") then return nil end
    return s
end

local function dist(a, b)
    local dx, dy, dz = a.x - b.x, a.y - b.y, (a.z or 0) - (b.z or 0)
    return math.sqrt(dx * dx + dy * dy + dz * dz)
end

local function xyz(p)
    if type(p) ~= "table" then return nil end
    local x, y, z = num(p.x or p[1]), num(p.y or p[2]), num(p.z or p[3])
    if not x or not y or not z then return nil end
    return { x = x, y = y, z = z }
end

----------------------------------------------------------------------
-- Stored doors
----------------------------------------------------------------------

-- door = {
--   id, name, group, parts = {{hash, x, y, z}...}, pos = {x, y, z},
--   start_locked, reach, auto_lock, swing, hidden,
--   hold  ("open" or "unlocked": kept that way until switched off; nil: normal),
--   pick, pick_level, alert,
--   access = { everyone, jobs = {{name, grade, duty}}, gangs = {{name, grade}},
--              items = {{name}}, players = {{ref, key or char, name}}, aces = {..}, passcode },
--              (key: an account. char: a character of Onyx, by its number)
--   made_by, made_at,
--   locked  (live, not saved: a restart puts start_locked back)
-- }
local doors = store.get("doors") or {}
local next_id = store.get("next_id") or 1
local logs = store.get("logs") or {}

local by_id = {}
local by_hash = {}

local function reindex()
    table.clear(by_id)
    table.clear(by_hash)
    for _, d in ipairs(doors) do
        by_id[d.id] = d
        for _, part in ipairs(d.parts) do by_hash[part.hash] = d.id end
    end
end

local function save_doors()
    local list = {}
    for _, d in ipairs(doors) do
        local copy = table.clone(d)
        copy.locked = nil
        list[#list + 1] = copy
    end
    local ok, err = pcall(store.set, "doors", list)
    if not ok then log_console("Couldn't save doors: " .. tostring(err)) end
    pcall(store.set, "next_id", next_id)
end

local function rule_count(except_id)
    local n = 0
    for _, d in ipairs(doors) do
        if d.id ~= except_id then n += #d.parts end
    end
    return n
end

----------------------------------------------------------------------
-- The game's door policy
----------------------------------------------------------------------

local policy_error = nil
-- Why doors can't lock on this server, for as long as that is so:
-- "old_build", "empty_world" or nil.
local problem = nil

local function policy(fn, hash, value)
    if not (SixM and SixM[fn]) then
        -- Builds before SetDoorOpen still lock and unlock; they just can't
        -- hold a door open, so "swing" does nothing there.
        if fn == "SetDoorOpen" then
            return true
        end
        policy_error = say("old_build")
        problem = "old_build"
        return false
    end
    local ok, err = pcall(SixM[fn], hash, value)
    if not ok then
        local e = tostring(err)
        if e:find("empty_world") then
            policy_error = say("not_empty_world")
            problem = "empty_world"
        else
            policy_error = e
        end
        return false
    end
    problem = nil
    return true
end

local function apply(d)
    -- A held door is unlocked whatever happened before.
    if d.hold then d.locked = false end
    local open = d.hold == "open" or d.swing
    for _, part in ipairs(d.parts) do
        if d.locked then
            policy("SetDoorOpen", part.hash, nil)
            policy("SetDoorLocked", part.hash, true)
        else
            policy("SetDoorLocked", part.hash, false)
            policy("SetDoorOpen", part.hash, open and 1 or nil)
        end
    end
end

-- "open", "unlocked" or nil from anything a player or the console sent.
local function hold_mode(v)
    if v == "open" or v == "unlocked" then return v end
    return nil
end

local function release(d)
    for _, part in ipairs(d.parts) do
        policy("SetDoorOpen", part.hash, nil)
        policy("SetDoorLocked", part.hash, nil)
    end
end

----------------------------------------------------------------------
-- XEL (optional)
----------------------------------------------------------------------

local function xel()
    if XEL and XEL.isReady then return XEL end
    return nil
end

local function xel_player(source)
    local x = xel()
    return x and x.getPlayer(source) or nil
end

----------------------------------------------------------------------
-- Items: Phantom Inventory or XEL (both optional)
----------------------------------------------------------------------

-- Other Phantom scripts, each optional: nil when it isn't running or is
-- switched off in the config.
local WITH = type(cfg.phantom_scripts) == "table" and cfg.phantom_scripts or {}
local function ask(short, resource, ...)
    if WITH[short] == false or not call then return nil end
    return call(resource, ...)
end
local function inv(...) return ask("inventory", "phantominventory", ...) end

-- Whose items count now: "inventory", "xel" or nil (nobody's).
local function keeper()
    local from = cfg.items_from or "auto"
    -- isReady is false while it loads and nil when it isn't running. A
    -- loading inventory still counts, so nobody gets by without the item.
    if from ~= "xel" and inv("isReady") ~= nil then return "inventory" end
    if from ~= "phantominventory" and xel() then return "xel" end
    return nil
end

-- What a player carries, name -> count.
local function carried(source)
    local from = keeper()
    if from == "inventory" then
        local out = {}
        for _, it in ipairs(inv("getItems", source) or {}) do
            out[it.name] = (out[it.name] or 0) + it.count
        end
        return out
    end
    local p = from == "xel" and xel_player(source)
    return p and p.items or {}
end

local function item_label(name)
    if keeper() == "inventory" then
        local d = inv("getItem", name)
        return d and d.label or name
    end
    local x = xel()
    return x and (x.shared.items[name] or {}).label or name
end

-- Whether the lockpick rule lets them try. No item system: no item needed.
local function has_pick(source)
    local item = PICK.item
    local from = item and keeper()
    if from == "inventory" then return inv("hasItem", source, item) == true end
    local p = from == "xel" and xel_player(source)
    if p then return p:hasItem(item) end
    return true
end

-- Takes one, then calls done(whether it was taken).
local function take_pick(source, done)
    local item = PICK.item
    local from = item and keeper()
    if from == "inventory" then return done(inv("removeItem", source, item, 1) == true) end
    local p = from == "xel" and xel_player(source)
    if not p then return done(false) end
    XEL.thread(function() done(p:removeItem(item, 1) and true or false) end)
end

----------------------------------------------------------------------
-- Who may do what
----------------------------------------------------------------------

local function ace(source, object)
    if not (permission and permission.allowed) then return false end
    local ok, yes = pcall(permission.allowed, source, object)
    return ok and yes == true
end

local function is_editor(source)
    if source == 0 then return true end
    if is_admin(source) then return true end
    if cfg.admin_ace and ace(source, cfg.admin_ace) then return true end
    local p = xel_player(source)
    if p and cfg.xel_admin_permission then
        local ok, yes = pcall(p.can, p, cfg.xel_admin_permission)
        if ok and yes then return true end
    end
    return Ox.staff(source)
end

-- What doors ask about a player, each looked up once and only when a door
-- needs it. Give the same one along when many doors are asked about at once.
local function facts(source)
    return setmetatable({}, { __index = function(self, what)
        local v
        if what == "items" then v = carried(source)
        elseif what == "job" then v = Ox.job(source)
        elseif what == "gang" then v = Ox.gang(source)
        elseif what == "character" then v = Ox.character(source) end
        rawset(self, what, v or false)
        return v or false
    end })
end

-- Whether a job or gang (`has`) is the one a door wants (`want`).
local function fits(has, want)
    return has and has.name == want.name
        and (has.grade and has.grade.level or 0) >= (want.grade or 0)
        and (not want.duty or has.onDuty == true)
end

local function has_access(source, d, known)
    local a = d.access or {}
    if a.everyone then return true end
    if cfg.admins_open_all ~= false and is_admin(source) then return true end
    known = known or facts(source)
    local rec = player(source)
    for _, e in ipairs(rec and a.players or {}) do
        if e.char then
            if known.character and known.character.id == e.char then return true end
        elseif rec.key and e.key == rec.key then
            return true
        end
    end
    for _, object in ipairs(a.aces or {}) do
        if ace(source, object) then return true end
    end
    local p = xel_player(source)
    if p then
        for _, j in ipairs(a.jobs or {}) do
            if p.job and p.job.name == j.name
                and (p.job.grade and p.job.grade.level or 0) >= (j.grade or 0)
                and (not j.duty or p.job.onDuty) then
                return true
            end
        end
        for _, g in ipairs(a.gangs or {}) do
            if p.gang and p.gang.name == g.name
                and (p.gang.grade and p.gang.grade.level or 0) >= (g.grade or 0) then
                return true
            end
        end
    elseif not xel() then
        for _, j in ipairs(a.jobs or {}) do
            if fits(known.job, j) then return true end
        end
        for _, g in ipairs(a.gangs or {}) do
            if fits(known.gang, g) then return true end
        end
    end
    for _, it in ipairs(a.items or {}) do
        if known.items and (known.items[it.name] or 0) > 0 then return true end
    end
    return false
end

-- Whether they stand at the door. A little slack for the time their
-- position takes to reach the server.
local function near(source, d, extra)
    local rec = player(source)
    if not rec or not rec.pos then return false end
    local reach = (d.reach or 2) + (extra or 1.5)
    for _, part in ipairs(d.parts) do
        if dist(rec.pos, part) <= reach then return true end
    end
    return dist(rec.pos, d.pos) <= reach
end

----------------------------------------------------------------------
-- What clients get
----------------------------------------------------------------------

-- Everyone: no access lists, no passcodes, no keys.
local function public(d)
    local parts = {}
    for i, part in ipairs(d.parts) do
        parts[i] = { x = part.x, y = part.y, z = part.z }
    end
    return {
        id = d.id, name = d.name, group = d.group or "",
        pos = d.pos, parts = parts, locked = d.locked == true,
        reach = d.reach or 2, hidden = d.hidden == true,
        pick = d.pick == true, keypad = d.access and d.access.passcode ~= nil,
        hold = d.hold,
    }
end

local function public_list()
    local list = {}
    for _, d in ipairs(doors) do list[#list + 1] = public(d) end
    return list
end

local function client_config()
    return {
        use_key = cfg.use_key or "e",
        pick_key = cfg.pick_key or "g",
        icon_range = num(cfg.icon_range, 2, 30) or 8,
        default_reach = num(cfg.default_reach, 1, 6) or 2,
        text = T,
    }
end

local function result(source, kind, message, door_id)
    if source == 0 then
        log_console(message)
        return
    end
    net.emit(source, EVENT .. "result", kind, message, door_id)
end

local sent_access = {}

local function push_access(source)
    local rec = player(source)
    if not rec then return end
    local mine, sig = {}, {}
    local known = facts(source)
    for _, d in ipairs(doors) do
        if has_access(source, d, known) then
            mine[#mine + 1] = d.id
            sig[#sig + 1] = tostring(d.id)
        end
    end
    local key = table.concat(sig, ",")
    if sent_access[source] == key then return end
    sent_access[source] = key
    net.emit(source, EVENT .. "access", mine)
end

local function push_access_all()
    for _, p in ipairs(players() or {}) do push_access(p.id) end
end

local function push_doors(target)
    net.emit(target, EVENT .. "doors", public_list())
end

local function push_all()
    push_doors(-1)
    table.clear(sent_access)
    push_access_all()
end

----------------------------------------------------------------------
-- Log
----------------------------------------------------------------------

local function name_of(source)
    if source == 0 then return "Console" end
    local p = xel_player(source)
    if p and p.fullname then return p.fullname end
    local c = Ox.character(source)
    if c and c.name then return c.name end
    local rec = player(source)
    return rec and rec.name or ("#" .. tostring(source))
end

-- What goes in Onyx's log too, and how it reads there. Plain locking and
-- unlocking doesn't: that would bury everything else.
local TOLD = {
    ["saved"] = "saved the door %s",
    ["deleted"] = "deleted the door %s",
    ["held open"] = "keeps the door %s open",
    ["held unlocked"] = "keeps the door %s unlocked",
    ["hold off"] = "let the door %s work normally again",
    ["code locked out"] = "typed too many wrong codes at the door %s",
    ["lockpick started"] = "started picking the lock of the door %s",
}

-- `script`: another script did it, for nobody in particular when source is 0.
local function add_log(source, d, action, how, script)
    table.insert(logs, 1, {
        t = epoch(), door = d and d.name or "", id = d and d.id or 0,
        who = source == 0 and script or name_of(source), action = action, how = how,
    })
    if d and TOLD[action] then
        Ox.log(source, string.format(TOLD[action], d.name .. " (#" .. d.id .. ")"))
    end
    local max = int(cfg.log_size, 10, 5000) or 300
    while #logs > max do table.remove(logs) end
    -- Saved at once (store.set only queues the write): on a restart the
    -- new copy of this script reads the store before the old one stops,
    -- so a save left for later is lost.
    local ok, err = pcall(store.set, "logs", logs)
    if not ok then log_console("Couldn't save the log: " .. tostring(err)) end
end

----------------------------------------------------------------------
-- Locking
----------------------------------------------------------------------

local relock_at = {}

local function set_locked(d, locked, source, how, script)
    -- Nothing locks a held door: switch the hold off first.
    if locked and d.hold then return false end
    d.locked = locked
    apply(d)
    if not locked and (d.auto_lock or 0) > 0 and not d.hold then
        relock_at[d.id] = now() + d.auto_lock
    else
        relock_at[d.id] = nil
    end
    net.emit(-1, EVENT .. "state", d.id, locked, how)
    add_log(source, d, locked and "locked" or "unlocked", how, script)
    if policy_error then
        result(source, "error", policy_error, d.id)
        log_console(policy_error)
        policy_error = nil
    end
    return true
end

-- What a player who tried to lock a held door reads.
local function held_text(d)
    return say(d.hold == "open" and "held_open_by" or "held_unlocked_by", d.name)
end

set_interval(1000, function()
    local t = now()
    for id, at in pairs(relock_at) do
        if t >= at then
            relock_at[id] = nil
            local d = by_id[id]
            if d and not d.locked then set_locked(d, true, 0, "auto") end
        end
    end
end)

----------------------------------------------------------------------
-- Player actions
----------------------------------------------------------------------

if net.limit then
    pcall(net.limit, EVENT .. "use", 8, 4000)
    pcall(net.limit, EVENT .. "code", 6, 5000)
    pcall(net.limit, EVENT .. "pick_start", 3, 5000)
    pcall(net.limit, EVENT .. "pick_done", 3, 5000)
    pcall(net.limit, EVENT .. "hello", 4, 10000)
    pcall(net.limit, EVENT .. "editor", 60, 10000)
end

local function door_for(source, id, reach_check)
    local d = by_id[int(id, 1) or -1]
    if not d then
        result(source, "error", say("no_door"))
        return nil
    end
    if reach_check and not near(source, d) then
        result(source, "error", say("too_far"), d.id)
        return nil
    end
    return d
end

net.on(EVENT .. "hello", function(source)
    net.emit(source, EVENT .. "config", client_config())
    push_doors(source)
    sent_access[source] = nil
    push_access(source)
end)

local function use_door(source, d)
    if not has_access(source, d) then
        result(source, "error", say("no_access"), d.id)
        return
    end
    if d.hold then
        result(source, "denied", held_text(d), d.id)
        return
    end
    set_locked(d, not d.locked, source, "key")
    result(source, d.locked and "locked" or "unlocked",
        (d.locked and say("locked") or say("unlocked")) .. " · " .. d.name, d.id)
end

net.on(EVENT .. "use", function(source, id)
    local d = door_for(source, id, true)
    if d then use_door(source, d) end
end)

-- Passcodes. Wrong tries count per player and door.
local wrong = {}

net.on(EVENT .. "code", function(source, id, code)
    local d = door_for(source, id, true)
    if not d then return end
    local pass = d.access and d.access.passcode
    if not pass then return end
    local key = source .. ":" .. d.id
    local w = wrong[key]
    if w and w.till and now() < w.till then
        result(source, "denied", say("code_lockout", math.ceil(w.till - now())), d.id)
        return
    end
    if type(code) ~= "string" or code ~= pass then
        w = w or { n = 0 }
        w.n += 1
        w.till = nil
        local tries = int(cfg.passcode_tries, 1, 50) or 5
        if w.n >= tries then
            w.n = 0
            w.till = now() + (int(cfg.passcode_lockout, 1, 3600) or 60)
            add_log(source, d, "code locked out", "code")
        end
        wrong[key] = w
        result(source, "denied", say("wrong_code"), d.id)
        return
    end
    wrong[key] = nil
    if d.hold then
        result(source, "denied", held_text(d), d.id)
        return
    end
    set_locked(d, not d.locked, source, "code")
    result(source, d.locked and "locked" or "unlocked",
        (d.locked and say("locked") or say("unlocked")) .. " · " .. d.name, d.id)
end)

-- Lockpicks. The game sends whether its minigame was won: that is a
-- claim, so the server holds a ticket per try, wants it to take as
-- long as a person needs, keeps a cooldown, and (with an inventory)
-- wants the item in their pockets.
local picks = {}
local pick_wait = {}

local function difficulty(level)
    local table_ = PICK.difficulty or {}
    return table_[level] or table_.normal or { pins = 4, zone = 34 }
end

-- " Postal 1042." with Phantom Postal running, else nothing.
local function near_postal(pos)
    local best = ask("postal", "phantompostal", "nearest_postal", pos.x, pos.y)
    local text = PICK.alert_postal or " Postal %s."
    if type(best) ~= "table" or not best.code then return "" end
    local ok, out = pcall(string.format, text, tostring(best.code))
    return ok and out or ""
end

local function on_duty(job)
    local x = xel()
    if not x then return Ox.on_duty(job) end
    local out = {}
    for _, p in ipairs(x.getPlayersByJob(job, true)) do
        if p.source then out[#out + 1] = p.source end
    end
    return out
end

local function alert(d)
    if not d.alert then return end
    local message
    for _, job in ipairs(PICK.alert_jobs or {}) do
        for _, source in ipairs(on_duty(job)) do
            message = message or string.format(PICK.alert_text or "Lockpick at %s", d.name) .. near_postal(d.pos)
            net.emit(source, EVENT .. "alert", message, d.pos)
        end
    end
end

local function start_pick(source, d)
    if not d.pick or not d.locked then return end
    local key = source .. ":" .. d.id
    if pick_wait[key] and now() < pick_wait[key] then
        result(source, "denied", say("pick_cooldown"), d.id)
        return
    end
    if not has_pick(source) then
        result(source, "denied", say("need_item", item_label(PICK.item)), d.id)
        return
    end
    local level = d.pick_level or "normal"
    local diff = difficulty(level)
    local token = string.format("%x%x", math.random(0, 0xFFFFFF), math.random(0, 0xFFFFFF))
    picks[source] = { door = d.id, token = token, at = now(), pins = diff.pins }
    pick_wait[key] = now() + (num(PICK.cooldown, 0, 3600) or 20)
    net.emit(source, EVENT .. "pick_go", d.id, token, { pins = diff.pins, zone = diff.zone })
    alert(d)
    add_log(source, d, "lockpick started", "pick")
end

net.on(EVENT .. "pick_start", function(source, id)
    local d = door_for(source, id, true)
    if d then start_pick(source, d) end
end)

net.on(EVENT .. "pick_done", function(source, token, won)
    local t = picks[source]
    picks[source] = nil
    if not t or t.token ~= token then return end
    local d = by_id[t.door]
    if not d then return end
    local took = now() - t.at
    -- Each pin needs a look and a press: faster than this isn't a person.
    if took < t.pins * 0.45 or took > 180 then won = false end
    if won == true and near(source, d, 3) then
        if d.locked then set_locked(d, false, source, "pick") end
        result(source, "unlocked", say("pick_done"), d.id)
        return
    end
    if math.random() < (num(PICK.break_chance, 0, 1) or 0) then
        return take_pick(source, function(taken)
            result(source, "denied", say(taken and "pick_broke" or "pick_failed"), d.id)
        end)
    end
    result(source, "denied", say("pick_failed"), d.id)
end)

----------------------------------------------------------------------
-- Editor
----------------------------------------------------------------------

local function ref()
    return string.format("p%x%x", math.random(0, 0xFFFFFF), math.random(0, 0xFFFF))
end

-- Players by ref, from every door, for saves that keep them.
local function known_players()
    local out = {}
    for _, d in ipairs(doors) do
        for _, e in ipairs(d.access and d.access.players or {}) do out[e.ref] = e end
    end
    return out
end

-- The editor sees everything but player keys.
local function editor_door(d)
    local copy = public(d)
    copy.start_locked = d.start_locked == true
    copy.auto_lock = d.auto_lock or 0
    copy.swing = d.swing == true
    copy.hold = d.hold
    copy.pick_level = d.pick_level or "normal"
    copy.alert = d.alert == true
    copy.made_by = d.made_by
    copy.made_at = d.made_at
    for i, part in ipairs(d.parts) do copy.parts[i].hash = part.hash end
    local a = d.access or {}
    local people = {}
    for _, e in ipairs(a.players or {}) do people[#people + 1] = { ref = e.ref, name = e.name } end
    copy.access = {
        everyone = a.everyone == true,
        jobs = a.jobs or {}, gangs = a.gangs or {}, items = a.items or {},
        aces = a.aces or {}, passcode = a.passcode, players = people,
    }
    return copy
end

local function catalogue()
    local out = { jobs = {}, gangs = {}, items = {}, xel = false, onyx = false }
    local by_label = function(a, b) return tostring(a.label) < tostring(b.label) end
    local from = keeper()
    out.items_from = from
    if from == "inventory" then
        for name, label in pairs(inv("listItems") or {}) do
            out.items[#out.items + 1] = { name = name, label = label }
        end
        table.sort(out.items, by_label)
    end
    local x = xel()
    if not x then
        if Ox.running() then
            out.onyx, out.jobs, out.gangs = true, Ox.jobs(), Ox.gangs()
        end
        return out
    end
    out.xel = true
    for name, j in pairs(x.shared.jobs or {}) do
        local grades = {}
        for level, g in pairs(j.grades or {}) do
            grades[#grades + 1] = { level = tonumber(level) or level, label = g.label or g.name }
        end
        table.sort(grades, function(a, b) return (tonumber(a.level) or 0) < (tonumber(b.level) or 0) end)
        out.jobs[#out.jobs + 1] = { name = name, label = j.label or name, grades = grades }
    end
    for name, g in pairs(x.shared.gangs or {}) do
        local grades = {}
        for level, gr in pairs(g.grades or {}) do
            grades[#grades + 1] = { level = tonumber(level) or level, label = gr.label or gr.name }
        end
        table.sort(grades, function(a, b) return (tonumber(a.level) or 0) < (tonumber(b.level) or 0) end)
        out.gangs[#out.gangs + 1] = { name = name, label = g.label or name, grades = grades }
    end
    if from == "xel" then
        for name, it in pairs(x.shared.items or {}) do
            out.items[#out.items + 1] = { name = name, label = it.label or name }
        end
        table.sort(out.items, by_label)
    end
    table.sort(out.jobs, by_label)
    table.sort(out.gangs, by_label)
    return out
end

local function editor_payload()
    local list = {}
    for _, d in ipairs(doors) do list[#list + 1] = editor_door(d) end
    local online = {}
    for _, p in ipairs(players() or {}) do
        -- Somebody picking a character is nobody yet.
        if Ox.character(p.id) ~= false then
            online[#online + 1] = { ref = "online:" .. p.id, name = name_of(p.id) }
        end
    end
    local groups, seen = {}, {}
    for _, d in ipairs(doors) do
        if d.group and d.group ~= "" and not seen[d.group] then
            seen[d.group] = true
            groups[#groups + 1] = d.group
        end
    end
    table.sort(groups)
    return {
        doors = list, online = online, groups = groups, catalogue = catalogue(),
        rules = rule_count(), max_rules = MAX_RULES, levels = { "easy", "normal", "hard" },
        policy = (SixM and SixM.SetDoorLocked) and problem == nil,
    }
end

local function list_of(v, max, fn)
    local out = {}
    if type(v) ~= "table" then return out end
    for _, e in ipairs(v) do
        if #out >= max then break end
        local clean = fn(e)
        if clean then out[#out + 1] = clean end
    end
    return out
end

-- Everything the editor sends is checked here; nothing is trusted.
local function clean_door(source, data)
    if type(data) ~= "table" then return nil, "Bad door." end
    local old = data.id and by_id[int(data.id, 1) or -1] or nil
    if data.id and not old then return nil, say("no_door") end
    local name = text(data.name, 48)
    if not name then return nil, "Give the door a name." end

    local parts, seen = {}, {}
    for _, p in ipairs(type(data.parts) == "table" and data.parts or {}) do
        local hash = type(p) == "table" and type(p.hash) == "string" and p.hash:lower() or nil
        local at = xyz(p)
        if not hash or not hash:match("^%x+$") or #hash ~= 16 then
            return nil, "A door id is 16 hex digits."
        end
        if not at then return nil, "A door is missing its position." end
        if seen[hash] then return nil, "The same door is in the list twice." end
        seen[hash] = true
        local owner = by_hash[hash]
        if owner and (not old or owner ~= old.id) then
            return nil, "Door " .. hash .. " is already part of \"" .. by_id[owner].name .. "\"."
        end
        parts[#parts + 1] = { hash = hash, x = at.x, y = at.y, z = at.z }
        if #parts > MAX_PARTS then return nil, "At most " .. MAX_PARTS .. " doors in one entry." end
    end
    if #parts == 0 then return nil, "Pick at least one door." end
    if rule_count(old and old.id) + #parts > MAX_RULES then
        return nil, "This server already has " .. MAX_RULES .. " doors, FasterMP's limit."
    end

    local pos = { x = 0, y = 0, z = 0 }
    for _, p in ipairs(parts) do
        pos.x += p.x / #parts
        pos.y += p.y / #parts
        pos.z += p.z / #parts
    end

    local a = type(data.access) == "table" and data.access or {}
    local known = known_players()
    local choosing
    local access = {
        everyone = a.everyone == true,
        jobs = list_of(a.jobs, 24, function(j)
            local n = type(j) == "table" and word(j.name, 32)
            return n and { name = n, grade = int(j.grade, 0, 99) or 0, duty = j.duty == true } or nil
        end),
        gangs = list_of(a.gangs, 24, function(g)
            local n = type(g) == "table" and word(g.name, 32)
            return n and { name = n, grade = int(g.grade, 0, 99) or 0 } or nil
        end),
        items = list_of(a.items, 12, function(it)
            local n = type(it) == "table" and word(it.name, 48)
            return n and { name = n } or nil
        end),
        aces = list_of(a.aces, 12, function(s) return word(s, 64) end),
        players = list_of(a.players, 64, function(e)
            if type(e) ~= "table" or type(e.ref) ~= "string" then return nil end
            local online = int(e.ref:match("^online:(%d+)$"), 1)
            if online then
                local rec = player(online)
                if not rec then return nil end
                -- With Onyx it is who they play, not everything on their account.
                local c = Ox.character(online)
                if c == false then
                    choosing = name_of(online)
                    return nil
                elseif c then
                    return { ref = ref(), char = c.id, name = c.name }
                end
                if not rec.key then return nil end
                return { ref = ref(), key = rec.key, name = name_of(online) }
            end
            local was = known[e.ref]
            return was and { ref = was.ref, key = was.key, char = was.char, name = was.name } or nil
        end),
    }
    if choosing then return nil, choosing .. " is picking a character right now." end
    if data.access and a.passcode ~= nil and a.passcode ~= "" then
        local code = tostring(a.passcode)
        if not code:match("^%d+$") or #code < 3 or #code > 8 then
            return nil, "A passcode is 3 to 8 digits."
        end
        access.passcode = code
    end

    local level = data.pick_level
    if level ~= "easy" and level ~= "hard" then level = "normal" end

    return {
        id = old and old.id or nil,
        name = name,
        group = word(data.group, 32) or "",
        parts = parts,
        pos = pos,
        start_locked = data.start_locked ~= false,
        reach = num(data.reach, 1, 6) or 2,
        auto_lock = int(data.auto_lock, 0, 3600) or 0,
        swing = data.swing == true,
        hold = hold_mode(data.hold),
        hidden = data.hidden == true,
        pick = data.pick == true,
        pick_level = level,
        alert = data.alert == true,
        access = access,
        made_by = old and old.made_by or name_of(source),
        made_at = old and old.made_at or epoch(),
        locked = old and old.locked,
    }
end

local function editor_reply(source, ok, message)
    net.emit(source, EVENT .. "editor", editor_payload(), ok and "ok" or "error", message)
end

local editor_actions = {}

function editor_actions.open(source)
    net.emit(source, EVENT .. "editor", editor_payload(), "open")
end

function editor_actions.save(source, data)
    local d, why = clean_door(source, data)
    if not d then return editor_reply(source, false, why) end
    local was_hold = d.id and by_id[d.id] and by_id[d.id].hold or nil
    if d.id then
        local old = by_id[d.id]
        -- Doors no longer in the entry go back to the game.
        local keep = {}
        for _, part in ipairs(d.parts) do keep[part.hash] = true end
        for _, part in ipairs(old.parts) do
            if not keep[part.hash] then
                policy("SetDoorOpen", part.hash, nil)
                policy("SetDoorLocked", part.hash, nil)
            end
        end
        for i, existing in ipairs(doors) do
            if existing.id == d.id then doors[i] = d end
        end
        if d.locked == nil then d.locked = d.start_locked end
    else
        d.id = next_id
        next_id += 1
        d.locked = d.start_locked
        doors[#doors + 1] = d
    end
    reindex()
    save_doors()
    apply(d)
    add_log(source, d, "saved", "editor")
    if d.hold ~= was_hold then
        add_log(source, d, d.hold and ("held " .. d.hold) or "hold off", "editor")
        if d.hold then relock_at[d.id] = nil end
        -- Off again: auto-lock starts counting from now.
        if not d.hold and not d.locked and (d.auto_lock or 0) > 0 then
            relock_at[d.id] = now() + d.auto_lock
        end
    end
    push_all()
    if policy_error then
        local e = policy_error
        policy_error = nil
        return editor_reply(source, false, e)
    end
    editor_reply(source, true, say("saved"))
end

-- Keep a door open or unlocked (or stop), right now, saved.
local function set_hold(d, mode, source, how)
    if d.hold == mode then return false end
    d.hold = mode
    if mode then
        relock_at[d.id] = nil
    elseif not d.locked and (d.auto_lock or 0) > 0 then
        relock_at[d.id] = now() + d.auto_lock
    end
    apply(d)
    save_doors()
    add_log(source, d, mode and ("held " .. mode) or "hold off", how)
    net.emit(-1, EVENT .. "state", d.id, d.locked, how)
    return true
end

local function hold_text(mode, name)
    return say(mode == "open" and "now_held_open" or mode == "unlocked" and "now_held_unlocked" or "hold_off", name)
end

function editor_actions.hold(source, id, mode)
    local d = by_id[int(id, 1) or -1]
    if not d then return editor_reply(source, false, say("no_door")) end
    if mode ~= nil and not hold_mode(mode) then return end
    set_hold(d, hold_mode(mode), source, "editor")
    push_doors(-1)
    if policy_error then
        local e = policy_error
        policy_error = nil
        return editor_reply(source, false, e)
    end
    editor_reply(source, true, hold_text(d.hold, d.name))
end

function editor_actions.delete(source, id)
    local d = by_id[int(id, 1) or -1]
    if not d then return editor_reply(source, false, say("no_door")) end
    release(d)
    for i, existing in ipairs(doors) do
        if existing.id == d.id then
            table.remove(doors, i)
            break
        end
    end
    relock_at[d.id] = nil
    reindex()
    save_doors()
    add_log(source, d, "deleted", "editor")
    push_all()
    editor_reply(source, true, say("deleted"))
end

function editor_actions.set(source, id, locked)
    local d = by_id[int(id, 1) or -1]
    if not d then return editor_reply(source, false, say("no_door")) end
    if type(locked) ~= "boolean" then return end
    if locked and d.hold then return editor_reply(source, false, held_text(d)) end
    set_locked(d, locked, source, "editor")
    editor_reply(source, true, (locked and say("locked") or say("unlocked")) .. " · " .. d.name)
end

local function set_group(source, group, locked, how, script)
    local n = 0
    for _, d in ipairs(doors) do
        if d.group == group and d.locked ~= locked and not (locked and d.hold) then
            set_locked(d, locked, source, how or "group", script)
            n += 1
        end
    end
    if n > 0 then
        Ox.log(source, (locked and "locked" or "unlocked") .. " the group " .. group .. ": "
            .. n .. (n == 1 and " door" or " doors") .. (script and (", by the script " .. script) or ""))
    end
    return n
end

function editor_actions.group(source, group, locked)
    group = word(group, 32)
    if not group or type(locked) ~= "boolean" then return end
    local n = set_group(source, group, locked)
    editor_reply(source, true, say(locked and "group_locked" or "group_unlocked", group, n))
end

function editor_actions.logs(source)
    local out = {}
    for i = 1, math.min(#logs, 200) do out[i] = logs[i] end
    net.emit(source, EVENT .. "logs", out)
end

-- The entity finder: the cars, people and players the server knows
-- around an editor. The client adds what only its game can see
-- (doors, map objects, ATMs, pumps, what the camera points at).
local FIND_MOST = 200
local find_wait = {}

local function round(v, step)
    return math.floor(v / step + 0.5) * step
end

function editor_actions.find(source, radius)
    if source == 0 then return end
    local t = now()
    if find_wait[source] and t < find_wait[source] then
        net.emit(source, EVENT .. "found", {}, "busy")
        return
    end
    find_wait[source] = t + 1
    local rec = player(source)
    local at = rec and xyz(rec.pos)
    if not at then
        net.emit(source, EVENT .. "found", {}, "nopos")
        return
    end
    local r = num(radius, 1, 50) or 25
    local out = {}
    local function add(item, pos)
        local d = dist(at, pos)
        if d > r then return end
        item.x, item.y, item.z = round(pos.x, 0.001), round(pos.y, 0.001), round(pos.z, 0.001)
        item.distance = round(d, 0.01)
        out[#out + 1] = item
    end
    local ok, all = pcall(objects)
    for _, o in ipairs(ok and type(all) == "table" and all or {}) do
        local pos = xyz(o.pos)
        if pos and (o.kind == "vehicle" or o.kind == "ped") then
            local seated = 0
            for _ in ipairs(type(o.occupants) == "table" and o.occupants or {}) do seated += 1 end
            add({
                cat = o.kind, id = tostring(o.id), model = o.model and tostring(o.model) or nil,
                heading = num(o.heading) and round(o.heading, 0.1) or nil,
                ambient = o.ambient == true, parked = o.parked == true,
                driving = o.driving == true, world = o.world == true,
                owner = o.owner, owner_name = o.owner and name_of(o.owner) or nil,
                seated = seated, zone = o.zone,
            }, pos)
        end
    end
    local okp, people = pcall(players)
    for _, pl in ipairs(okp and type(people) == "table" and people or {}) do
        local pos = xyz(pl.pos)
        if pos then
            add({
                cat = "player", id = tostring(pl.id), name = name_of(pl.id),
                heading = num(pl.heading) and round(pl.heading, 0.1) or nil,
                zone = pl.zone, you = pl.id == source,
            }, pos)
        end
    end
    table.sort(out, function(a, b) return a.distance < b.distance end)
    while #out > FIND_MOST do table.remove(out) end
    net.emit(source, EVENT .. "found", out, "ok")
end

net.on(EVENT .. "editor", function(source, action, ...)
    if not is_editor(source) then
        result(source, "error", say("no_admin"))
        return
    end
    local fn = type(action) == "string" and editor_actions[action]
    if fn then fn(source, ...) end
end)

----------------------------------------------------------------------
-- Commands
----------------------------------------------------------------------

register_command("doorlock", function(source, args)
    if source == 0 then
        log_console(#doors .. " doors, " .. rule_count() .. "/" .. MAX_RULES .. " door rules in use.")
        for _, d in ipairs(doors) do
            log_console(string.format("#%d %s [%s] %s", d.id, d.name,
                d.group ~= "" and d.group or "-",
                d.hold and ("held " .. d.hold) or d.locked and "locked" or "unlocked"))
        end
        return
    end
    if not is_editor(source) then
        result(source, "error", say("no_admin"))
        return
    end
    net.emit(source, EVENT .. "editor", editor_payload(), "open")
end, { help = "Open the door editor (admins)" })

-- Lock or unlock a whole group: editors, or anyone with access to
-- every door in it (a cop locking down their own station).
register_command("doorgroup", function(source, args)
    local group = word(args and args[1], 32)
    local way = args and args[2] and tostring(args[2]):lower()
    if not group or (way ~= "lock" and way ~= "unlock") then
        result(source, "error", "Usage: /doorgroup <group> lock|unlock")
        return
    end
    local any, allowed = false, is_editor(source)
    for _, d in ipairs(doors) do
        if d.group == group then
            any = true
            if not allowed and not has_access(source, d) then
                result(source, "error", say("no_access"))
                return
            end
        end
    end
    if not any then
        result(source, "error", "No doors in group " .. group .. ".")
        return
    end
    local locked = way == "lock"
    local n = set_group(source, group, locked)
    result(source, locked and "locked" or "unlocked",
        say(locked and "group_locked" or "group_unlocked", group, n))
end, {
    help = "Lock or unlock every door in a group",
    usage = "/doorgroup <group> lock|unlock",
})

-- Keep doors open or unlocked until switched off: one door by its
-- number (#12 in the console list) or a whole group. Editors, or
-- anyone with access to every door it covers (a shop owner at opening
-- time).
register_command("doorhold", function(source, args)
    local what = args and args[1] and tostring(args[1]) or ""
    local way = args and args[2] and tostring(args[2]):lower()
    if way ~= "open" and way ~= "unlocked" and way ~= "off" then
        result(source, "error", say("hold_usage"))
        return
    end
    local mode = hold_mode(way)
    local list = {}
    local id = int(what:match("^#?(%d+)$"), 1)
    if id then
        list[1] = by_id[id]
    else
        local group = word(what, 32)
        for _, d in ipairs(doors) do
            if group and d.group == group then list[#list + 1] = d end
        end
    end
    if #list == 0 then
        result(source, "error", say("no_door"))
        return
    end
    if not is_editor(source) then
        for _, d in ipairs(list) do
            if not has_access(source, d) then
                result(source, "error", say("no_access"))
                return
            end
        end
    end
    local n = 0
    for _, d in ipairs(list) do
        if set_hold(d, mode, source, "command") then n += 1 end
    end
    push_doors(-1)
    if policy_error then
        result(source, "error", policy_error)
        policy_error = nil
        return
    end
    local name = #list == 1 and list[1].name or say("hold_doors", n)
    result(source, mode and "unlocked" or "ok", hold_text(mode, name))
end, {
    help = "Keep doors open or unlocked until switched off",
    usage = "/doorhold <door number or group> open|unlocked|off",
})

----------------------------------------------------------------------
-- Phantom Inventory hooks
----------------------------------------------------------------------

-- The closest door they stand at that `fits`.
local function closest(source, fits)
    local rec = player(source)
    if not rec or not rec.pos then return nil end
    local best, best_d
    for _, d in ipairs(doors) do
        if near(source, d) and fits(d) then
            local far = dist(rec.pos, d.pos)
            if not best_d or far < best_d then best, best_d = d, far end
        end
    end
    return best
end

-- Used from the inventory or a hotkey. Never uses the item up: a
-- lockpick that breaks is taken when the try fails.
local function pick_from_inventory(source)
    local d = closest(source, function(d) return d.pick and d.locked end)
    if not d then
        result(source, "denied", say("no_pick_door"))
        return false
    end
    -- The minigame needs the screen.
    inv("close", source)
    start_pick(source, d)
    return false
end

local function key_from_inventory(source, item)
    local d = closest(source, function(d)
        for _, it in ipairs(d.access and d.access.items or {}) do
            if it.name == item.name then return true end
        end
        return false
    end)
    if d then use_door(source, d) else result(source, "denied", say("no_item_door")) end
    return false
end

local function join_inventory()
    if (cfg.items_from or "auto") == "xel" or WITH.inventory == false then return end
    for _, it in ipairs(cfg.items or {}) do
        if type(it) == "table" and word(it.name) then
            inv("registerItem", it.name, {
                label = it.label, weight = it.weight or 50, stack = it.stack, art = it.art,
                rarity = it.rarity, info = it.description, fallback = true,
            })
            if it.name ~= PICK.item then inv("onUse", it.name, key_from_inventory) end
        end
    end
    if PICK.item then inv("onUse", PICK.item, pick_from_inventory) end
    push_access_all()
end

on("phantominventory:ready", join_inventory)
on("phantominventory:changed", function(source)
    if keeper() == "inventory" then push_access(source) end
end)

----------------------------------------------------------------------
-- XEL hooks
----------------------------------------------------------------------

if XEL then
    XEL.on("ready", function()
        for _, it in ipairs(cfg.items or {}) do
            -- XEL's own item of a name (it has a lockpick) stays as it is.
            if type(it) == "table" and word(it.name) and not XEL.shared.items[it.name] then
                XEL.registerItem(it.name, {
                    label = it.label or it.name, weight = it.weight or 50,
                    description = it.description,
                })
            end
        end
        push_access_all()
    end)
    XEL.on("playerLoaded", function(p)
        if p.source then
            sent_access[p.source] = nil
            push_access(p.source)
        end
    end)
    XEL.on("playerUpdated", function(p, key)
        if p.source and (key == "job" or key == "gang" or key == "items" or key == "group") then
            push_access(p.source)
        end
    end)
    XEL.on("jobChanged", function(p) if p.source then push_access(p.source) end end)
    XEL.on("gangChanged", function(p) if p.source then push_access(p.source) end end)
end

----------------------------------------------------------------------
-- Onyx hooks
----------------------------------------------------------------------

-- These only say "look again": what counts is what Onyx answers.
on("onyx:ready", push_access_all)
for _, name in ipairs({ "playerLoaded", "playerReturned", "playerLeft", "choosing", "jobChanged", "gangChanged" }) do
    on("onyx:" .. name, function(source)
        source = int(source, 1)
        if source and player(source) then push_access(source) end
    end)
end

----------------------------------------------------------------------
-- For other scripts
----------------------------------------------------------------------

local function shown(d)
    return {
        id = d.id, name = d.name, group = d.group ~= "" and d.group or nil,
        locked = d.locked == true, held = d.hold,
        x = d.pos.x, y = d.pos.y, z = d.pos.z,
    }
end

local function find_door(id) return by_id[int(id, 1) or -1] end

provide("GetDoors", function()
    local out = {}
    for i, d in ipairs(doors) do out[i] = shown(d) end
    return out
end)

provide("GetDoor", function(id)
    local d = find_door(id)
    if not d then return nil, "no_such_door" end
    return shown(d)
end)

provide("IsDoorLocked", function(id)
    local d = find_door(id)
    if not d then return nil, "no_such_door" end
    return d.locked == true
end)

-- Whether they have access. A passcode or a lockpick isn't access.
provide("CanOpenDoor", function(source, id)
    local d = find_door(id)
    if not d then return nil, "no_such_door" end
    source = int(source, 1)
    if not source or not player(source) then return nil, "no_such_player" end
    return has_access(source, d)
end)

-- These two are for scripts the owner allowed: `onyx allow my_shop doors`.
-- `source`, who did it, is only for the logs.
local function changer(source)
    local script = invoking()
    if not Ox.may(script) then return nil end
    source = int(source, 1)
    return script, source and player(source) and source or 0
end

provide("SetDoorLocked", function(id, locked, source)
    local script, who = changer(source)
    if not script then return nil, "not_allowed" end
    local d = find_door(id)
    if not d then return nil, "no_such_door" end
    if type(locked) ~= "boolean" then return nil, "bad_value" end
    if d.locked == locked then return true end
    if not set_locked(d, locked, who, "script", script) then return nil, "held" end
    if problem then return nil, problem end
    return true
end)

provide("SetGroupLocked", function(group, locked, source)
    local script, who = changer(source)
    if not script then return nil, "not_allowed" end
    if type(locked) ~= "boolean" then return nil, "bad_value" end
    group = word(group, 32)
    local any = false
    for _, d in ipairs(doors) do any = any or (group ~= nil and d.group == group) end
    if not any then return nil, "no_such_group" end
    local n = set_group(who, group, locked, "script", script)
    if n > 0 and problem then return nil, problem end
    return n
end)

-- For Onyx's admin menu.
provide("GetStatus", function()
    local locked = 0
    for _, d in ipairs(doors) do if d.locked then locked += 1 end end
    return {
        doors = #doors, locked = locked, unlocked = #doors - locked,
        used = rule_count(), max = MAX_RULES, problem = problem,
    }
end)

provide("OpenEditor", function(source)
    source = int(source, 1)
    if not source or not player(source) then return nil, "no_such_player" end
    if not is_editor(source) then return nil, "not_allowed" end
    editor_actions.open(source)
    return true
end)

----------------------------------------------------------------------
-- Start, players coming and going
----------------------------------------------------------------------

-- Aces and items can change without an event: check now and then.
set_interval(15000, push_access_all)

on("player_left", function(p)
    local id = p and p.id
    if not id then return end
    sent_access[id] = nil
    picks[id] = nil
    find_wait[id] = nil
    local prefix = id .. ":"
    for key in pairs(wrong) do
        if key:sub(1, #prefix) == prefix then wrong[key] = nil end
    end
    for key in pairs(pick_wait) do
        if key:sub(1, #prefix) == prefix then pick_wait[key] = nil end
    end
end)

on("resource_started", function()
    reindex()
    if inv("isReady") then join_inventory() end
    for _, d in ipairs(doors) do
        d.locked = d.start_locked ~= false and not d.hold
        apply(d)
    end
    -- No door to try it on yet: ask, so the admin menu can say so.
    if #doors == 0 then policy("IsDoorLocked", "0000000000000001") end
    if #doors > 0 and policy_error then
        log_console(policy_error)
    end
    policy_error = nil
    log_console(#doors .. " doors loaded. /doorlock in the game to add more.")
    push_all()
end)

reindex()
