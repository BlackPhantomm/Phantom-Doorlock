-- Phantom Doorlock with the Onyx framework.
-- Jobs, duty, gangs and the character somebody plays come from Onyx, and it
-- says which scripts may lock and unlock doors. Everything is asked of Onyx
-- when it is needed: its events only say when to look, as any script on the
-- server can send one that looks the same. Without Onyx every question here
-- gives nil, so nobody gets in by it.
-- Created by BlckPhantom

Ox = {}

local X = type((Config or {}).onyx) == "table" and Config.onyx or {}

local function ask(name, ...)
    if X.on == false then return nil, "off" end
    return call("onyx", name, ...)
end

function Ox.running() return ask("IsReady") ~= nil end

-- Who they play: { id, name, ... }. false: they are picking one, or Onyx is
-- still loading them. nil: no Onyx, or no characters on this server.
function Ox.character(source)
    local c, why = ask("GetData", source, "character")
    if type(c) == "table" and c.id then return c end
    if why == "loading" then return false end
    return nil
end

-- { name, onDuty, grade = { level, ... } } or nil.
function Ox.job(source)
    local j = ask("GetJob", source)
    return type(j) == "table" and j or nil
end

function Ox.gang(source)
    local g = ask("GetGang", source)
    return type(g) == "table" and g or nil
end

-- The numbers of the players on duty in that job.
function Ox.on_duty(job)
    local out = {}
    for _, p in ipairs(ask("GetPlayersByJob", job, true) or {}) do out[#out + 1] = p.source end
    return out
end

-- For the editor: every job or gang with its grades, by label.
local function listed(from)
    local out = {}
    for _, e in ipairs(type(from) == "table" and from or {}) do
        local grades = {}
        for _, g in ipairs(e.grades or {}) do
            grades[#grades + 1] = { level = g.level, label = g.label }
        end
        out[#out + 1] = { name = e.name, label = e.label or e.name, grades = grades }
    end
    table.sort(out, function(a, b) return tostring(a.label) < tostring(b.label) end)
    return out
end

function Ox.jobs() return listed((ask("GetJobs"))) end

-- "none" is Onyx's name for nobody's gang: not one to open a door to.
function Ox.gangs()
    local out = {}
    for _, g in ipairs(listed((ask("GetGangs")))) do
        if g.name ~= "none" then out[#out + 1] = g end
    end
    return out
end

-- Staff who may use the door editor.
function Ox.staff(source)
    if X.staff == false then return false end
    return ask("IsStaff", source, X.staff or "admin") == true
end

-- Whether the owner lets `script` lock and unlock doors: `onyx allow <script> doors`.
function Ox.may(script)
    return type(script) == "string" and ask("IsAllowed", "doors", script) == true
end

-- A line in Onyx's log, for staff.
function Ox.log(source, text)
    ask("Log", "doors", text, { source = source ~= 0 and source or nil })
end
