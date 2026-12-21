-- Phantom Doorlock client: icons, prompts, keypad, lockpick and the
-- door editor. Everything it sends is a request: the server checks it.
-- Created by BlckPhantom

local EVENT = "phantomdoorlock:"
local ICON_HEIGHT = 1.15     -- metres above a door's origin for its icon

local conf = { use_key = "e", pick_key = "g", icon_range = 8, text = {} }
local doors = {}             -- id -> public door
local list = {}              -- doors in order, for the loops
local mine = {}              -- id -> true: doors this player may use
local nearby = {}            -- doors within icon range, nearest first
local focus = nil            -- the door whose reach we stand in
local modal = nil            -- "keypad", "pick", "editor" or nil
local editor_open = false
local scan_marks = {}        -- label ids set for scanned doors
local aiming = false         -- the finder's aim mode: editor hidden, camera free
local aim_hit = nil          -- what the camera points at now
local aim_cam = nil          -- where the camera is and looks
local AIM_RANGE = 120        -- metres the aim ray reaches
local PART_MOST = 300        -- map objects the finder sends the page, nearest first
local last_icons = ""
local page_ok = type(SendNUIMessage) == "function"

local function say(key)
    return (conf.text and conf.text[key]) or key
end

local function page(msg)
    if page_ok then pcall(SendNUIMessage, msg) end
end

local function pressed(key)
    if not (input and input.pressed) then return false end
    if input.has_key then
        local ok, known = pcall(input.has_key, key)
        if not ok or not known then return false end
    end
    local ok, hit = pcall(input.pressed, key)
    return ok and hit == true
end

local function pad(button)
    if not (input and input.pad_pressed) then return false end
    local ok, hit = pcall(input.pad_pressed, button)
    return ok and hit == true
end

local function own_pos()
    local ok, who = pcall(me)
    if not ok or not who then return nil end
    local ok2, rec = pcall(player, who.id)
    if not ok2 or not rec or type(rec.pos) ~= "table" then return nil end
    local p = rec.pos
    local x, y, z = p.x or p[1], p.y or p[2], p.z or p[3]
    if type(x) ~= "number" or type(y) ~= "number" then return nil end
    return { x = x, y = y, z = z or 0 }
end

local function dist(a, b)
    local dx, dy, dz = a.x - b.x, a.y - b.y, (a.z or 0) - (b.z or 0)
    return math.sqrt(dx * dx + dy * dy + dz * dz)
end

-- Nearest point of a door entry to us: any of its parts, or its middle.
local function door_dist(d, at)
    local best = dist(d.pos, at)
    for _, part in ipairs(d.parts or {}) do
        local n = dist(part, at)
        if n < best then best = n end
    end
    return best
end

local function rebuild()
    table.clear(list)
    for _, d in pairs(doors) do list[#list + 1] = d end
    table.sort(list, function(a, b) return a.id < b.id end)
end

----------------------------------------------------------------------
-- Focus for the page
----------------------------------------------------------------------

local function release_focus()
    if type(SetNuiFocus) == "function" then pcall(SetNuiFocus, false, false) end
    if input and input.capture then pcall(input.capture, false) end
end

local function take_focus()
    if type(SetNuiFocusKeepInput) == "function" then pcall(SetNuiFocusKeepInput, false) end
    if type(SetNuiFocus) == "function" then pcall(SetNuiFocus, true, true) end
end

local function clear_scan()
    for id in pairs(scan_marks) do
        if label and label.clear then pcall(label.clear, id) end
    end
    table.clear(scan_marks)
end

local function close_modal()
    aiming = false
    aim_hit = nil
    aim_cam = nil
    modal = nil
    editor_open = false
    clear_scan()
    release_focus()
    page({ type = "close" })
end

----------------------------------------------------------------------
-- Server messages
----------------------------------------------------------------------

net.on(EVENT .. "config", function(c)
    if type(c) == "table" then conf = c end
    page({ type = "config", text = conf.text, use_key = conf.use_key, pick_key = conf.pick_key })
end)

net.on(EVENT .. "doors", function(all)
    table.clear(doors)
    for _, d in ipairs(type(all) == "table" and all or {}) do doors[d.id] = d end
    rebuild()
    last_icons = ""
end)

net.on(EVENT .. "access", function(ids)
    table.clear(mine)
    for _, id in ipairs(type(ids) == "table" and ids or {}) do mine[id] = true end
    last_icons = ""
end)

net.on(EVENT .. "state", function(id, locked, how)
    local d = doors[id]
    if not d then return end
    d.locked = locked == true
    last_icons = ""
    local at = own_pos()
    local close = at and door_dist(d, at) <= (conf.icon_range or 8)
    page({ type = "state", id = id, locked = d.locked, near = close and true or false, how = how })
end)

net.on(EVENT .. "result", function(kind, message, id)
    if modal == "keypad" then
        page({ type = "keypad_result", ok = kind == "locked" or kind == "unlocked", text = message })
        if kind == "locked" or kind == "unlocked" then
            set_timeout(650, function() if modal == "keypad" then close_modal() end end)
        end
        return
    end
    page({ type = "toast", kind = kind, text = message })
end)

net.on(EVENT .. "pick_go", function(id, token, diff)
    local d = doors[id]
    if not d or modal then return end
    modal = "pick"
    take_focus()
    page({ type = "pick", id = id, token = token, name = d.name,
        pins = diff and diff.pins or 4, zone = diff and diff.zone or 34 })
end)

net.on(EVENT .. "alert", function(message)
    page({ type = "toast", kind = "alert", text = message, ms = 9000 })
end)

net.on(EVENT .. "editor", function(data, status, message)
    if status == "open" then
        modal = "editor"
        editor_open = true
        take_focus()
    end
    page({ type = "editor", data = data, status = status, text = message })
end)

net.on(EVENT .. "logs", function(rows)
    page({ type = "logs", rows = rows })
end)

net.on(EVENT .. "found", function(items, status)
    if not editor_open then return end
    page({ type = "found", items = type(items) == "table" and items or {}, status = status })
end)

----------------------------------------------------------------------
-- Page callbacks
----------------------------------------------------------------------

local function on_page(name, fn)
    if type(RegisterNUICallback) ~= "function" then return end
    RegisterNUICallback(name, function(data, cb)
        local ok, out = pcall(fn, type(data) == "table" and data or {})
        cb(ok and (out or { ok = true }) or { ok = false, reason = tostring(out) })
    end)
end

on_page("close", function()
    close_modal()
end)

on_page("code", function(data)
    if modal ~= "keypad" then return end
    local code = tostring(data.code or ""):gsub("%D", ""):sub(1, 8)
    net.emit(EVENT .. "code", tonumber(data.id), code)
end)

on_page("pick", function(data)
    if modal ~= "pick" then return end
    modal = nil
    release_focus()
    net.emit(EVENT .. "pick_done", tostring(data.token or ""), data.won == true)
end)

on_page("editor", function(data)
    if not editor_open or type(data.action) ~= "string" then return end
    local args = type(data.args) == "table" and data.args or {}
    net.emit(EVENT .. "editor", data.action, args[1], args[2])
end)

-- Find the game's doors around us, for the editor.
on_page("scan", function(data)
    if not editor_open then return { ok = false } end
    if not (world and world.doors) then
        return { ok = false, reason = "old" }
    end
    local radius = tonumber(data.radius) or 6
    if radius < 1 then radius = 1 elseif radius > 25 then radius = 25 end
    local found = world.doors(radius)
    if not found then return { ok = false, reason = "none" } end
    local out = {}
    for i, d in ipairs(found) do
        out[i] = { hash = d.id, x = d.x, y = d.y, z = d.z, distance = d.distance,
            locked = d.locked, closed = d.closed }
    end
    return { ok = true, doors = out }
end)

-- Labels on the doors the editor is looking at, so you see which is which.
on_page("mark", function(data)
    clear_scan()
    if not editor_open or not (label and label.set) then return end
    for i, m in ipairs(type(data.marks) == "table" and data.marks or {}) do
        if i > 12 then break end
        local x, y, z = tonumber(m.x), tonumber(m.y), tonumber(m.z)
        if x and y and z then
            local id = "scan" .. i
            local colour = m.selected and { 62, 240, 181 } or { 236, 240, 245 }
            local ok = pcall(label.set, id, {
                x = x, y = y, z = z, height = ICON_HEIGHT,
                text = tostring(m.text or ("Door " .. i)):sub(1, 64),
                colour = colour, range = 30, size = m.selected and 1.2 or 1,
            })
            if ok then scan_marks[id] = true end
        end
    end
end)

----------------------------------------------------------------------
-- The entity finder
----------------------------------------------------------------------

local function round(v, step)
    return math.floor(v / step + 0.5) * step
end

local function point(x, y, z)
    x, y, z = tonumber(x), tonumber(y), tonumber(z)
    if not (x and y and z) then return nil end
    return { x = x, y = y, z = z }
end

-- An item for the page: rounded, with its distance from `at`.
local function item(cat, fields, pos, at)
    fields.cat = cat
    fields.x, fields.y, fields.z = round(pos.x, 0.001), round(pos.y, 0.001), round(pos.z, 0.001)
    fields.distance = round(dist(pos, at), 0.01)
    return fields
end

-- Everything this game can see around `at`; the server sends the rest.
local function find_local(radius, at)
    local out, notes = {}, {}
    if world and world.doors then
        local ok, found = pcall(world.doors, radius, at)
        for _, d in ipairs(ok and type(found) == "table" and found or {}) do
            local pos = point(d.x, d.y, d.z)
            if pos then
                out[#out + 1] = item("door", { id = d.id, locked = d.locked, closed = d.closed }, pos, at)
            end
        end
        if not ok or not found then notes.doors = "unreadable" end
    else
        notes.doors = "old"
    end
    if world and world.parts then
        local ok, found = pcall(world.parts, radius, at)
        local parts, unplaced = {}, 0
        for _, part in ipairs(ok and type(found) == "table" and found or {}) do
            local pos = point(part.x, part.y, part.z)
            if pos then
                parts[#parts + 1] = item("object", { id = part.model, model = part.model, kind = part.kind }, pos, at)
            else
                unplaced += 1
            end
        end
        table.sort(parts, function(a, b) return a.distance < b.distance end)
        notes.objects_total = #parts
        notes.objects_unplaced = unplaced
        for i = 1, math.min(#parts, PART_MOST) do out[#out + 1] = parts[i] end
        if not ok or not found then notes.objects = "unreadable" end
    else
        notes.objects = "old"
    end
    -- ATMs and pumps: the game's nearest one each, within 10 m.
    local close = math.min(radius, 10)
    if atm and atm.near then
        local ok, a = pcall(atm.near, close)
        local pos = ok and type(a) == "table" and point(a.x, a.y, a.z)
        if pos then
            out[#out + 1] = item("atm", { id = a.model, model = a.model, heading = a.heading }, pos, at)
        end
    end
    if pump and pump.near then
        local ok, a = pcall(pump.near, close)
        local pos = ok and type(a) == "table" and point(a.x, a.y, a.z)
        if pos then
            out[#out + 1] = item("pump", { id = a.model, model = a.model, kind = a.kind }, pos, at)
        end
    end
    return out, notes
end

on_page("find", function(data)
    if not editor_open then return { ok = false } end
    local at = own_pos()
    if not at then return { ok = false, reason = "nopos" } end
    local radius = tonumber(data.radius) or 15
    if radius < 1 then radius = 1 elseif radius > 50 then radius = 50 end
    net.emit(EVENT .. "editor", "find", radius)
    local items, notes = find_local(radius, at)
    return { ok = true, items = items, notes = notes }
end)

-- Aim mode: the editor steps aside, the player looks at anything and
-- presses the use key to take it.
local function camera_now()
    if not (camera and camera.get) then return nil end
    local ok, cam = pcall(camera.get)
    if not ok or type(cam) ~= "table" then return nil end
    local pos = point(cam.x, cam.y, cam.z)
    if not pos then return nil end
    return {
        x = round(pos.x, 0.001), y = round(pos.y, 0.001), z = round(pos.z, 0.001),
        heading = round(tonumber(cam.heading) or 0, 0.01), pitch = round(tonumber(cam.pitch) or 0, 0.01),
    }
end

local function camera_ray(cam)
    if not (cam and world and world.raycast) then return nil end
    local h = math.rad(tonumber(cam.heading) or 0)
    local pitch = math.rad(tonumber(cam.pitch) or 0)
    -- Heading 0 looks north (+y) and 90 west (-x); pitch up is positive.
    local flat = math.cos(pitch)
    local from = { x = cam.x, y = cam.y, z = cam.z }
    local to = {
        x = cam.x - math.sin(h) * flat * AIM_RANGE,
        y = cam.y + math.cos(h) * flat * AIM_RANGE,
        z = cam.z + math.sin(pitch) * AIM_RANGE,
    }
    local okr, hit = pcall(world.raycast, from, to)
    if not okr or type(hit) ~= "table" or not hit.x then return false end
    local pos = point(hit.x, hit.y, hit.z)
    if not pos then return false end
    local n = type(hit.normal) == "table" and hit.normal or {}
    return {
        x = round(pos.x, 0.001), y = round(pos.y, 0.001), z = round(pos.z, 0.001),
        entity = hit.entity and tostring(hit.entity) or nil,
        normal = { x = round(tonumber(n.x) or 0, 0.001), y = round(tonumber(n.y) or 0, 0.001), z = round(tonumber(n.z) or 0, 0.001) },
        distance = round(dist(pos, from), 0.01),
    }
end

-- What stands at the aimed point: the doors and map objects there.
local function at_hit(hit)
    local out = {}
    local pos = { x = hit.x, y = hit.y, z = hit.z }
    if world and world.doors then
        local ok, found = pcall(world.doors, 2.5, pos)
        for i, d in ipairs(ok and type(found) == "table" and found or {}) do
            if i > 3 then break end
            local p = point(d.x, d.y, d.z)
            if p then out[#out + 1] = item("door", { id = d.id, locked = d.locked, closed = d.closed }, p, pos) end
        end
    end
    if world and world.parts then
        local ok, found = pcall(world.parts, 1.5, pos)
        local parts = {}
        for _, part in ipairs(ok and type(found) == "table" and found or {}) do
            local p = point(part.x, part.y, part.z)
            if p then parts[#parts + 1] = item("object", { id = part.model, model = part.model, kind = part.kind }, p, pos) end
        end
        table.sort(parts, function(a, b) return a.distance < b.distance end)
        for i = 1, math.min(#parts, 5) do out[#out + 1] = parts[i] end
    end
    return out
end

on_page("aim", function(data)
    if not editor_open then return { ok = false } end
    if data.on == false then
        aiming = false
        aim_hit = nil
        take_focus()
        return { ok = true }
    end
    -- camera.get is enough: without world.raycast the page picks, from
    -- what the scan found, the thing nearest the line you look along.
    if not (camera and camera.get) then
        return { ok = false, reason = "old" }
    end
    aiming = true
    aim_hit = nil
    aim_cam = nil
    release_focus()
    return { ok = true, key = string.upper(conf.use_key or "e"),
        mode = (world and world.raycast) and "ray" or "camera" }
end)

set_interval(80, function()
    if not aiming then return end
    aim_cam = camera_now()
    aim_hit = camera_ray(aim_cam)
    page({ type = "aim", hit = aim_hit or false, cam = aim_cam or false })
end)

local function aim_tick()
    if not aiming then return end
    if pressed(conf.use_key or "e") or pad("a") then
        local hit = aim_hit
        aiming = false
        take_focus()
        page({ type = "aim_take", hit = hit or false, cam = aim_cam or false, near = hit and at_hit(hit) or {} })
    elseif pressed("backspace") or pad("b") then
        aiming = false
        take_focus()
        page({ type = "aim_take", hit = false, cancelled = true, near = {} })
    end
end

-- Where we stand, and which way we face (degrees), so the radar turns with us.
on_page("here", function()
    local at = own_pos()
    if not at then return { ok = false } end
    local heading = nil
    local ok, who = pcall(me)
    if ok and who then
        local ok2, rec = pcall(player, who.id)
        if ok2 and rec and type(rec.heading) == "number" then heading = rec.heading end
    end
    return { ok = true, x = at.x, y = at.y, z = at.z, heading = heading }
end)

----------------------------------------------------------------------
-- Finding the door we stand at, and the icons
----------------------------------------------------------------------

set_interval(150, function()
    local at = own_pos()
    table.clear(nearby)
    focus = nil
    if not at then return end
    local range = conf.icon_range or 8
    local best = nil
    for _, d in ipairs(list) do
        local n = door_dist(d, at)
        if n <= range then
            nearby[#nearby + 1] = { door = d, dist = n }
            if n <= (d.reach or 2) and (not best or n < best.dist) then
                best = { door = d, dist = n }
            end
        end
    end
    table.sort(nearby, function(a, b) return a.dist < b.dist end)
    while #nearby > 24 do table.remove(nearby) end
    focus = best and best.door or nil
    if modal == "keypad" and not focus then close_modal() end
end)

local function overlay_busy()
    if type(IsTitleOverlayOpen) == "function" then
        local ok, open = pcall(IsTitleOverlayOpen)
        if ok and open then return true end
    end
    if input and input.overlay_busy then
        local ok, busy = pcall(input.overlay_busy)
        if ok and busy and not modal then return true end
    end
    return false
end

local function push_icons()
    local shown = {}
    -- Builds without world.project can't place icons on doors: show the
    -- door you stand at as a prompt low in the middle of the screen.
    if not (world and world.project) then
        if focus and not focus.hidden and not overlay_busy() then
            local n = 0
            for _, near in ipairs(nearby) do
                if near.door == focus then n = near.dist end
            end
            shown[1] = {
                id = focus.id, x = 0.5, y = 0.74, fixed = true,
                locked = focus.locked, name = focus.name, focus = true,
                access = mine[focus.id] == true, keypad = focus.keypad, pick = focus.pick,
                hold = focus.hold,
                dist = math.floor(n * 10) / 10,
            }
        end
    elseif not overlay_busy() and #nearby > 0 then
        local flat = {}
        for _, n in ipairs(nearby) do
            local d = n.door
            if not d.hidden then
                flat[#flat + 1] = d.pos.x
                flat[#flat + 1] = d.pos.y
                flat[#flat + 1] = d.pos.z + ICON_HEIGHT
            end
        end
        local ok, screen = pcall(world.project, flat)
        if ok and type(screen) == "table" then
            local i = 0
            for _, n in ipairs(nearby) do
                local d = n.door
                if not d.hidden then
                    i += 1
                    local sx, sy = screen[i * 2 - 1], screen[i * 2]
                    if sx and sy and sx >= 0 and sy >= 0 then
                        shown[#shown + 1] = {
                            id = d.id, x = math.floor(sx * 10000) / 10000,
                            y = math.floor(sy * 10000) / 10000,
                            locked = d.locked, name = d.name,
                            focus = focus == d, access = mine[d.id] == true,
                            keypad = d.keypad, pick = d.pick, hold = d.hold,
                            dist = math.floor(n.dist * 10) / 10,
                        }
                    end
                end
            end
        end
    end
    -- Only tell the page when something moved.
    local parts = {}
    for _, s in ipairs(shown) do
        parts[#parts + 1] = s.id .. ":" .. s.x .. ":" .. s.y .. ":" .. tostring(s.locked)
            .. ":" .. tostring(s.focus) .. ":" .. tostring(s.access) .. ":" .. tostring(s.hold)
    end
    local key = table.concat(parts, "|")
    if key == last_icons then return end
    last_icons = key
    page({ type = "icons", list = shown })
end

----------------------------------------------------------------------
-- Keys
----------------------------------------------------------------------

local function use_door(d)
    if d.hold then
        local key = d.hold == "open" and "held_open_by" or "held_unlocked_by"
        page({ type = "toast", kind = "info", text = string.format(say(key), d.name) })
    elseif mine[d.id] then
        net.emit(EVENT .. "use", d.id)
    elseif d.keypad then
        modal = "keypad"
        take_focus()
        page({ type = "keypad", id = d.id, name = d.name, locked = d.locked })
    else
        page({ type = "toast", kind = "denied", text = say("no_access") .. " · " .. d.name })
    end
end

on("tick", function()
    if not page_ok then return end
    push_icons()
    aim_tick()
    if modal or not focus then return end
    if input and input.overlay_busy then
        local ok, busy = pcall(input.overlay_busy)
        if ok and busy then return end
    end
    if pressed(conf.use_key or "e") or pad("a") then
        use_door(focus)
    elseif focus.pick and focus.locked and not mine[focus.id]
        and (pressed(conf.pick_key or "g") or pad("x")) then
        net.emit(EVENT .. "pick_start", focus.id)
    end
end)

----------------------------------------------------------------------
-- Start and stop
----------------------------------------------------------------------

on("nui_ready", function()
    last_icons = ""
    page({ type = "config", text = conf.text, use_key = conf.use_key, pick_key = conf.pick_key })
    if modal then close_modal() end
end)

on("resource_stopping", function()
    close_modal()
    page({ type = "icons", list = {} })
end)

if type(SetNuiPersistent) == "function" then pcall(SetNuiPersistent, true) end
net.emit(EVENT .. "hello")
