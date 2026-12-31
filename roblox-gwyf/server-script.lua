--[[ GAMBLE WITH YOUR FRIENDS — ROBLOX MOVEMENT PROTOTYPE + CORE SYSTEMS
ONE SCRIPT, EVERYTHING INCLUDED (world builds, systems, custom rigs, HUD, movement).
HOW TO INSTALL:
  1. Open your place in Roblox Studio (Edit mode).
  2. In the Explorer, hover ServerScriptService, click the + button, choose "Script".
  3. Open that Script, delete the default "print("Hello world!")" line,
     and paste this ENTIRE file into it. (Renaming it to "GWYF_Main" is optional.)
  4. Press Play.
How it works: on the server it builds the world + systems, then clones itself
into ReplicatedStorage with RunContext = Client so the same file runs the
first-person movement + HUD on every player automatically.
Based on "Gamble With Your Friends" (TEAM GWYF / TENSTACK, Steam):
1-6 co-op, shared bank, 5-min days, 4 floors, goofy first-person movement. ]]
local RunService = game:GetService("RunService")

if RunService:IsServer() then
--======================================================= SERVER =======================================================
local SVC = function(n) return game:GetService(n) end
local WS, SS, RS, SP, SG = SVC("Workspace"), SVC("ServerScriptService"), SVC("ReplicatedStorage"), SVC("StarterPlayer"), SVC("StarterGui")
local TAG = "GWYF_Proto"
local sps = SP:FindFirstChild("StarterPlayerScripts")
for _, p in ipairs({WS, SS, RS, SP, sps, SG}) do
	local o = p:FindFirstChild(TAG); if o then o:Destroy() end
end
local ow = WS:FindFirstChild("GWYF_World"); if ow then ow:Destroy() end
for _, n in ipairs({"GWYF_Main", "GWYF_Movement", "GWYF_HUD", "GWYF_Client"}) do
	for _, p in ipairs({SS, sps, SG, RS}) do
		local o = p:FindFirstChild(n); if o and o ~= script then o:Destroy() end
	end
end
--<<SERVER_BODY_START>>
-- SERVER: systems, custom rigs, prototype casino tower + builds
local root = RS:FindFirstChild(TAG)
if not root then
	root = Instance.new("Folder"); root.Name = TAG; root.Parent = RS
end
local rem = root:FindFirstChild("Remotes")
if not rem then
	rem = Instance.new("Folder"); rem.Name = "Remotes"; rem.Parent = root
	for _, n in ipairs({"StateChanged", "Customize", "Action", "Notify", "Admin"}) do
		local e = Instance.new("RemoteEvent"); e.Name = n; e.Parent = rem
	end
end
local state = root:FindFirstChild("State")
if not state then
	state = Instance.new("Folder"); state.Name = "State"; state.Parent = root
end
game.Players.CharacterAutoLoads = false
for k, v in pairs({Day = 1, Phase = "Lobby", TimeLeft = 300, Bank = 0, Quota = 500, Tickets = 0, Floor = 1, UnlockedFloor = 1}) do state:SetAttribute(k, v) end
local C = {DAY = 300, QUOTA = 500, STEP = 1.6, UNLOCK = {0, 500, 2500, 10000},
	NAMES = {"VELVET HALL", "EMERALD ROOM", "MIDNIGHT CLUB", "GOLDEN CEILING"},
	COLORS = {Color3.fromRGB(96,26,44), Color3.fromRGB(26,92,66), Color3.fromRGB(28,48,104), Color3.fromRGB(132,94,24)},
	STATIONS = {"BLACKJACK", "ROULETTE", "SLOTS", "PLINKO"}}
local G = {Day = 1, Phase = "Lobby", TimeLeft = C.DAY, Bank = 0, Quota = C.QUOTA, Tickets = 0, Floor = 1, UnlockedFloor = 1}
local SPAWN, FY = Vector3.new(0, 3, -70), {0, 32, 64, 96}
local WHITE, BLACK, GOLD = Color3.new(1,1,1), Color3.fromRGB(24,24,30), Color3.fromRGB(245,200,70)
local SKIN = {Color3.fromRGB(248,216,190), Color3.fromRGB(214,166,132), Color3.fromRGB(166,114,84), Color3.fromRGB(104,68,50)}
local SUIT = {Color3.fromRGB(42,44,62), Color3.fromRGB(150,38,54), Color3.fromRGB(34,116,88), Color3.fromRGB(222,180,72), Color3.fromRGB(80,56,132), Color3.fromRGB(228,228,228)}
local ACC = {Color3.fromRGB(224,62,62), Color3.fromRGB(62,164,232), Color3.fromRGB(246,206,72), Color3.fromRGB(62,210,140), Color3.fromRGB(246,246,246), Color3.fromRGB(32,32,32)}
local HATS, FACES, BUILDS = {"None","Top Hat","Bowler","Cap","Crown","Horns"}, {"Grin","Blank","Shocked","Shades"}, {"Slim","Normal","Chunky"}
local STATION_HANDLERS = {} -- plug casino games in here later

local function push() for k, v in pairs(G) do state:SetAttribute(k, v) end rem.StateChanged:FireAllClients() end
local function notify(pl, m) rem.Notify:FireClient(pl, m) end
local function broadcast(m) rem.Notify:FireAllClients(m); print("[GWYF] " .. m) end
local function addBank(n)
	G.Bank = math.max(0, G.Bank + n)
	local u = 1; for i = 2, 4 do if G.Bank >= C.UNLOCK[i] then u = i end end
	if u > G.UnlockedFloor then G.UnlockedFloor = u; broadcast("Floor " .. u .. " unlocked!") end
	push()
end
local function addTickets(n) G.Tickets = math.max(0, G.Tickets + n); push() end
local function teleport(pl, f)
	local hrp = pl.Character and pl.Character:FindFirstChild("HumanoidRootPart"); if not hrp then return end
	f = math.clamp(f, 0, 4); if f > G.UnlockedFloor then f = G.UnlockedFloor end
	G.Floor = f
	hrp.CFrame = CFrame.new(f == 0 and SPAWN or Vector3.new(0, FY[f] + 3, 26))
	hrp.AssemblyLinearVelocity = Vector3.zero; push()
end
local function startDay(pl)
	if G.Phase ~= "Lobby" then notify(pl, "Day already running"); return end
	G.Phase, G.TimeLeft = "Casino", C.DAY
	G.Quota = math.floor(C.QUOTA * C.STEP ^ (G.Day - 1))
	for _, p in ipairs(game.Players:GetPlayers()) do teleport(p, 1) end
	broadcast("Day " .. G.Day .. " — 5:00 on the clock. Quota: $" .. G.Quota); push()
end
local function endDay()
	local ok = G.Bank >= G.Quota; G.Phase = "Result"
	broadcast(ok and "Quota met! +3 Tickets" or "Quota missed... the loan shark is unhappy.")
	addTickets(ok and 3 or 1); task.wait(4)
	G.Day += 1; G.Phase, G.TimeLeft = "Lobby", C.DAY
	for _, p in ipairs(game.Players:GetPlayers()) do teleport(p, 0) end
	push()
end
local function handleAction(pl, action, a, b)
	if action == "StartDay" then startDay(pl)
	elseif action == "Elevator" then teleport(pl, tonumber(a) or 1)
	elseif action == "Station" then
		local fn = STATION_HANDLERS[a]
		if fn then fn(pl, b) else notify(pl, a .. " — system ready, game not built yet") end
	elseif action == "BuyItem" then notify(pl, "Shop system ready, items not built yet")
	elseif action == "Bet" then addBank(tonumber(a) or 0) end
end
rem.Action.OnServerEvent:Connect(handleAction)
task.spawn(function()
	local t = 0
	while true do task.wait(0.2)
		if G.Phase == "Casino" then
			G.TimeLeft = math.max(0, G.TimeLeft - 0.2); t += 1
			if t >= 5 then t = 0; state:SetAttribute("TimeLeft", G.TimeLeft) end
			if G.TimeLeft <= 0 then endDay() end
		end
	end
end)

-- ADMIN SYSTEM (server-validated. Add friends here: {["TheirRobloxName"] = true, [12345678] = true})
local ADMIN_USERS = {}
local function isAdmin(pl)
	if game:GetService("RunService"):IsStudio() then return true end
	if ADMIN_USERS[pl.Name] or ADMIN_USERS[pl.UserId] then return true end
	if game.CreatorType == Enum.CreatorType.User and pl.UserId == game.CreatorId then return true end
	if game.CreatorType == Enum.CreatorType.Group then
		local ok, rank = pcall(pl.GetRankInGroup, pl, game.CreatorId)
		if ok and rank >= 255 then return true end
	end
	return false
end
rem.Admin.OnServerEvent:Connect(function(pl, action, arg)
	if not isAdmin(pl) then return end
	local n = tonumber(arg) or 0
	if action == "Bank" then addBank(n)
	elseif action == "Bank0" then G.Bank = 0; broadcast("Admin reset the bank"); push()
	elseif action == "Tickets" then addTickets(n)
	elseif action == "UnlockAll" then G.UnlockedFloor = 4; broadcast("Admin unlocked every floor!"); push()
	elseif action == "StartDay" then startDay(pl)
	elseif action == "EndDay" then if G.Phase == "Casino" then G.TimeLeft = 1 end
	elseif action == "Tp" then teleport(pl, math.clamp(math.floor(n), 0, 4))
	elseif action == "Respawn" then for _, p in ipairs(game.Players:GetPlayers()) do buildCharacter(p) end
	end
end)

-- CUSTOM PLAYER RIGS
local function randomize(pl)
	pl:SetAttribute("Skin", math.random(1, #SKIN)); pl:SetAttribute("Suit", math.random(1, #SUIT))
	pl:SetAttribute("Accent", math.random(1, #ACC)); pl:SetAttribute("Hat", HATS[math.random(1, #HATS)])
	pl:SetAttribute("Face", FACES[math.random(1, #FACES)]); pl:SetAttribute("Build", BUILDS[math.random(1, #BUILDS)])
end
local function appearance(pl)
	return {Skin = pl:GetAttribute("Skin") or 1, Suit = pl:GetAttribute("Suit") or 1, Accent = pl:GetAttribute("Accent") or 1,
		Hat = pl:GetAttribute("Hat") or "None", Face = pl:GetAttribute("Face") or "Grin", Build = pl:GetAttribute("Build") or "Normal"}
end
local function pick(v, list) for _, x in ipairs(list) do if x == v then return v end end return list[1] end
local function applyAppearance(pl, cfg)
	pl:SetAttribute("Skin", math.clamp(math.floor(tonumber(cfg.Skin) or 1), 1, #SKIN))
	pl:SetAttribute("Suit", math.clamp(math.floor(tonumber(cfg.Suit) or 1), 1, #SUIT))
	pl:SetAttribute("Accent", math.clamp(math.floor(tonumber(cfg.Accent) or 1), 1, #ACC))
	pl:SetAttribute("Hat", pick(cfg.Hat, HATS)); pl:SetAttribute("Face", pick(cfg.Face, FACES)); pl:SetAttribute("Build", pick(cfg.Build, BUILDS))
end
rem.Customize.OnServerEvent:Connect(function(pl, cfg)
	if type(cfg) == "table" then applyAppearance(pl, cfg); buildCharacter(pl) end
end)

function buildCharacter(pl)
	local old = pl.Character
	local cf = (old and old:FindFirstChild("HumanoidRootPart") and old.HumanoidRootPart.CFrame) or CFrame.new(SPAWN + Vector3.new(math.random(-8, 8), 0, 0))
	local a = appearance(pl); local skin, suit, acc = SKIN[a.Skin], SUIT[a.Suit], ACC[a.Accent]
	local pants = suit:Lerp(BLACK, 0.45); local w = a.Build == "Slim" and 0.84 or (a.Build == "Chunky" and 1.28 or 1)
	if old then old:Destroy() end
	local char = Instance.new("Model"); char.Name = pl.Name
	local hum = Instance.new("Humanoid", char); hum.WalkSpeed, hum.JumpPower, hum.PlatformStand = 0, 0, true
	hum.NameDisplayDistance, hum.HealthDisplayDistance = 70, 0
	local root = Instance.new("Part"); root.Name = "HumanoidRootPart"; root.Size = Vector3.new(2, 4, 1.4)
	root.Transparency = 1; root.CanCollide, root.CanTouch, root.CanQuery = true, true, true
	root.CFrame = cf; root.Parent = char; char.PrimaryPart = root
	local cyl = CFrame.Angles(0, 0, math.pi / 2)
	local function add(name, size, off, color, shape, rot)
		local p = Instance.new("Part"); p.Name = name; p.Size = size; p.Color = color
		p.Material = Enum.Material.SmoothPlastic; p.TopSurface, p.BottomSurface = Enum.SurfaceType.Smooth, Enum.SurfaceType.Smooth
		p.CanCollide, p.Massless = false, true
		if shape then p.Shape = shape end
		p.CFrame = cf * CFrame.new(off) * (rot or CFrame.identity)
		local weld = Instance.new("WeldConstraint"); weld.Part0, weld.Part1, weld.Parent = root, p, p
		p.Parent = char
	end
	local defs = {
		{"Torso", Vector3.new(2.1*w, 2, 1.2*w), {0, 0.9, 0}, suit},
		{"Head", Vector3.new(1.6, 1.6, 1.6), {0, 2.4, 0}, skin, Enum.PartType.Ball},
		{"ArmL", Vector3.new(0.65, 1.9, 0.65), {-1.45*w, 0.8, 0}, suit},
		{"ArmR", Vector3.new(0.65, 1.9, 0.65), {1.45*w, 0.8, 0}, suit},
		{"HandL", Vector3.new(0.6, 0.6, 0.6), {-1.45*w, -0.25, 0}, skin, Enum.PartType.Ball},
		{"HandR", Vector3.new(0.6, 0.6, 0.6), {1.45*w, -0.25, 0}, skin, Enum.PartType.Ball},
		{"LegL", Vector3.new(0.75, 1.6, 0.75), {-0.55*w, -1.2, 0}, pants},
		{"LegR", Vector3.new(0.75, 1.6, 0.75), {0.55*w, -1.2, 0}, pants},
		{"ShoeL", Vector3.new(0.8, 0.3, 1.05), {-0.55*w, -2.05, -0.12}, acc},
		{"ShoeR", Vector3.new(0.8, 0.3, 1.05), {0.55*w, -2.05, -0.12}, acc},
		{"Tie", Vector3.new(0.28, 1.15, 0.12), {0, 1.0, -0.64*w}, acc},
		{"Button1", Vector3.new(0.18, 0.18, 0.1), {0, 0.45, -0.64*w}, GOLD, Enum.PartType.Ball},
		{"Button2", Vector3.new(0.18, 0.18, 0.1), {0, 0.05, -0.64*w}, GOLD, Enum.PartType.Ball},
	}
	for _, d in ipairs(defs) do add(d[1], d[2], d[3], d[4], d[5], d[6]) end
	local function eye(x, y, z, s, col) add("Eye", Vector3.new(s, s, 0.12), {x, 2.4 + y, z}, col, Enum.PartType.Ball) end
	if a.Face == "Shades" then
		add("Shades", Vector3.new(1.4, 0.38, 0.14), {0, 2.55, -0.72}, BLACK)
		add("Glint", Vector3.new(0.3, 0.06, 0.05), {-0.35, 2.63, -0.8}, WHITE)
		add("Mouth", Vector3.new(0.6, 0.14, 0.1), {0, 2.08, -0.7}, BLACK)
	elseif a.Face == "Shocked" then
		eye(-0.3, 0.18, -0.68, 0.42, WHITE); eye(0.3, 0.18, -0.68, 0.42, WHITE)
		eye(-0.3, 0.18, -0.78, 0.16, BLACK); eye(0.3, 0.18, -0.78, 0.16, BLACK)
		add("Mouth", Vector3.new(0.3, 0.3, 0.12), {0, 2.02, -0.72}, BLACK, Enum.PartType.Ball)
	elseif a.Face == "Blank" then
		eye(-0.3, 0.16, -0.72, 0.16, BLACK); eye(0.3, 0.16, -0.72, 0.16, BLACK)
		add("Mouth", Vector3.new(0.45, 0.08, 0.08), {0, 2.08, -0.72}, BLACK)
	else
		eye(-0.3, 0.16, -0.68, 0.28, WHITE); eye(0.3, 0.16, -0.68, 0.28, WHITE)
		eye(-0.3, 0.16, -0.78, 0.13, BLACK); eye(0.3, 0.16, -0.78, 0.13, BLACK)
		add("Mouth", Vector3.new(0.62, 0.16, 0.1), {0, 2.06, -0.7}, BLACK)
	end
	local hat = a.Hat
	if hat == "Top Hat" then
		add("Brim", Vector3.new(2.1, 0.14, 2.1), {0, 3.2, 0}, BLACK, Enum.PartType.Cylinder, cyl)
		add("Crown", Vector3.new(1.2, 1, 1.2), {0, 3.7, 0}, BLACK, Enum.PartType.Cylinder, cyl)
		add("Band", Vector3.new(1.24, 0.18, 1.24), {0, 3.34, 0}, acc, Enum.PartType.Cylinder, cyl)
	elseif hat == "Bowler" then
		add("Brim", Vector3.new(1.9, 0.14, 1.9), {0, 3.18, 0}, BLACK, Enum.PartType.Cylinder, cyl)
		add("Dome", Vector3.new(1.5, 0.9, 1.5), {0, 3.5, 0}, BLACK, Enum.PartType.Ball)
		add("Band", Vector3.new(1.45, 0.14, 1.45), {0, 3.28, 0}, acc, Enum.PartType.Cylinder, cyl)
	elseif hat == "Cap" then
		add("CapTop", Vector3.new(1.55, 0.45, 1.55), {0, 3.25, 0}, suit, Enum.PartType.Ball)
		add("CapBrim", Vector3.new(1.3, 0.12, 0.85), {0, 3.12, -0.85}, acc)
	elseif hat == "Crown" then
		add("CrownBase", Vector3.new(1.45, 0.7, 1.45), {0, 3.45, 0}, GOLD, Enum.PartType.Cylinder, cyl)
		for _, o in ipairs({{-0.5,-0.5},{0.5,-0.5},{-0.5,0.5},{0.5,0.5}}) do add("Spike", Vector3.new(0.28, 0.55, 0.28), {o[1], 3.95, o[2]}, GOLD) end
	elseif hat == "Horns" then
		local red = Color3.fromRGB(180, 30, 40)
		add("HornL", Vector3.new(0.32, 0.85, 0.32), {-0.55, 3.3, 0}, red, Enum.PartType.Cylinder, CFrame.Angles(0, 0, 0.4))
		add("HornR", Vector3.new(0.32, 0.85, 0.32), {0.55, 3.3, 0}, red, Enum.PartType.Cylinder, CFrame.Angles(0, 0, -0.4))
	end
	hum.Died:Connect(function()
		task.wait(2.5)
		if pl.Parent then teleport(pl, G.Floor); buildCharacter(pl) end
	end)
	char.Parent = WS; pl.Character = char
end

-- PROTOTYPE WORLD + BUILDS
local world = Instance.new("Folder", WS); world.Name = "GWYF_World"
local cyl = CFrame.Angles(0, 0, math.pi / 2)
local function box(name, size, pos, color, mat, collide, shape, rot)
	local p = Instance.new("Part"); p.Name = name; p.Size = size; p.Color = color
	p.Anchored, p.Material = true, mat or Enum.Material.SmoothPlastic
	p.CanCollide = collide ~= false; p.TopSurface, p.BottomSurface = Enum.SurfaceType.Smooth, Enum.SurfaceType.Smooth
	if shape then p.Shape = shape end
	p.CFrame = CFrame.new(pos) * (rot or CFrame.identity)
	p.Parent = world; return p
end
local function label(parent, text, color)
	local bg = Instance.new("BillboardGui", parent); bg.Size = UDim2.fromOffset(360, 70)
	bg.AlwaysOnTop, bg.MaxDistance, bg.StudsOffset = true, 130, Vector3.new(0, 2, 0)
	local t = Instance.new("TextLabel", bg); t.Size = UDim2.fromScale(1, 1); t.BackgroundTransparency = 1
	t.Text, t.TextColor3, t.TextScaled, t.Font = text, color or WHITE, true, Enum.Font.GothamBold
	t.TextStrokeTransparency, t.TextStrokeColor3 = 0.3, BLACK
end
local function prompt(parent, text, action, arg)
	local pp = Instance.new("ProximityPrompt", parent); pp.ActionText, pp.ObjectText = text, "GWYF"
	pp.HoldDuration, pp.MaxActivationDistance = 0, 10
	pp.Triggered:Connect(function(pl) handleAction(pl, action, arg) end)
end
local db = {}
local function touchPad(p, fn)
	p.Touched:Connect(function(hit)
		local pl = game.Players:GetPlayerFromCharacter(hit.Parent)
		if not pl or hit.Name ~= "HumanoidRootPart" or db[pl] then return end
		db[pl] = true; fn(pl); task.delay(1.5, function() db[pl] = nil end)
	end)
end
-- Lobby / neighborhood
box("LobbyFloor", Vector3.new(54, 1, 54), Vector3.new(0, -0.5, -70), Color3.fromRGB(48,52,62))
box("Gate", Vector3.new(30, 8, 1), Vector3.new(0, 4, -42), Color3.fromRGB(20,20,26), Enum.Material.Metal)
local gs = box("Sign", Vector3.new(24, 2.5, 0.4), Vector3.new(0, 6.5, -41.4), Color3.fromRGB(180,30,50), Enum.Material.Neon, false)
label(gs, "JEFF BOOTH'S PARADISE", GOLD)
local mirror = box("Mirror", Vector3.new(2, 3, 1), Vector3.new(-12, 1.5, -70), Color3.fromRGB(120,210,255), Enum.Material.Glass)
label(mirror, "CUSTOMIZE (T)", Color3.fromRGB(180,240,255))
local limo = box("Limo", Vector3.new(8, 3, 4), Vector3.new(0, 1.5, -54), Color3.fromRGB(24,24,30), Enum.Material.Metal)
label(limo, "ENTER CASINO", GOLD); prompt(limo, "Start 5-min Day", "StartDay")
local shop = box("Shop", Vector3.new(3, 2, 2), Vector3.new(12, 1, -70), Color3.fromRGB(230,180,60), Enum.Material.Neon)
label(shop, "ITEM SHOP (WIP)", GOLD); prompt(shop, "Browse Items", "BuyItem")
-- Grounds: driveway, parking lot with cars, palm trees, fountain
box("Driveway", Vector3.new(54, 1, 14), Vector3.new(0, -0.5, -39), Color3.fromRGB(40,40,46))
box("Parking", Vector3.new(36, 1, 44), Vector3.new(-45, -0.5, -70), Color3.fromRGB(34,34,40))
for i = 0, 4 do box("StallLine", Vector3.new(0.3, 0.06, 9), Vector3.new(-59 + i * 6, 0.04, -88), WHITE, nil, false) end
local CAR_COLORS = {Color3.fromRGB(196,40,58), Color3.fromRGB(60,130,220), Color3.fromRGB(240,200,80), Color3.fromRGB(120,200,140)}
for i, cx in ipairs({-56, -50, -44, -38}) do
	local ccol = CAR_COLORS[i]
	box("CarBody", Vector3.new(4.6, 1.3, 2.3), Vector3.new(cx, 1.05, -88), ccol, Enum.Material.Metal)
	box("CarTop", Vector3.new(2.7, 1.05, 2.1), Vector3.new(cx - 0.3, 2.15, -88), ccol:Lerp(BLACK, 0.25), Enum.Material.Glass)
	for _, w in ipairs({{-1.7, 1.15}, {1.7, 1.15}, {-1.7, -1.15}, {1.7, -1.15}}) do
		box("Wheel", Vector3.new(1.1, 0.5, 0.5), Vector3.new(cx + w[1], 0.6, -88 + w[2]), BLACK, Enum.Material.Metal, true, Enum.PartType.Cylinder, CFrame.Angles(0, math.pi / 2, 0))
	end
end
for _, o in ipairs({{-22,-48},{22,-48},{-22,-92},{22,-92},{44,-44},{-44,-44},{52,-84},{-52,-40}}) do
	local tx, tz = o[1], o[2]
	box("Trunk", Vector3.new(7, 0.8, 0.8), Vector3.new(tx, 3.5, tz), Color3.fromRGB(94,68,46), Enum.Material.Wood, true, Enum.PartType.Cylinder, cyl)
	for _, a in ipairs({0, 72, 144, 216, 288}) do
		local r = math.rad(a)
		box("Frond", Vector3.new(3.6, 0.18, 1.3), Vector3.new(tx + math.cos(r) * 1.9, 7.35, tz + math.sin(r) * 1.9), Color3.fromRGB(36,140,72), Enum.Material.Grass, false, nil, CFrame.Angles(0, -r, 0) * CFrame.Angles(0, 0, 0.35))
	end
end
box("FountainBasin", Vector3.new(1.8, 10, 10), Vector3.new(0, 0.9, -86), Color3.fromRGB(160,160,170), Enum.Material.Concrete, true, Enum.PartType.Cylinder, cyl)
box("FountainWater", Vector3.new(1.2, 8.4, 8.4), Vector3.new(0, 1.25, -86), Color3.fromRGB(90,190,255), Enum.Material.Neon, false, Enum.PartType.Cylinder, cyl)
box("FountainJet", Vector3.new(3.2, 1.2, 1.2), Vector3.new(0, 2.9, -86), Color3.fromRGB(160,225,255), Enum.Material.Neon, false, Enum.PartType.Cylinder, cyl)
-- 4 casino floors with interior builds
for f = 1, 4 do
	local y, col = FY[f], C.COLORS[f]
	box("Floor" .. f, Vector3.new(72, 1, 72), Vector3.new(0, y - 0.5, 0), col:Lerp(BLACK, 0.55))
	local wc = col:Lerp(WHITE, 0.15)
	box("WallN", Vector3.new(72, 3, 1), Vector3.new(0, y + 1.5, -36), wc)
	box("WallS", Vector3.new(72, 3, 1), Vector3.new(0, y + 1.5, 36), wc)
	box("WallW", Vector3.new(1, 3, 72), Vector3.new(-36, y + 1.5, 0), wc)
	for _, o in ipairs({{-28,-28},{28,-28},{-28,28},{28,28}}) do box("Pillar", Vector3.new(2,18,2), Vector3.new(o[1], y + 9, o[2]), col, Enum.Material.Neon) end
	local fs = box("FloorSign", Vector3.new(16, 1.5, 0.4), Vector3.new(0, y + 6, -34.5), col, Enum.Material.Neon, false)
	label(fs, "FLOOR " .. f .. " — " .. C.NAMES[f], GOLD)
	for i, o in ipairs({{-18,-18},{18,-18},{-18,18},{18,18}}) do
		local nm = "F" .. f .. " " .. C.STATIONS[i]
		local st = box("Station", Vector3.new(5, 2.2, 5), Vector3.new(o[1], y + 1.1, o[2]), col:Lerp(WHITE, 0.35), Enum.Material.Neon)
		label(st, nm .. " (WIP)", GOLD); prompt(st, nm, "Station", nm)
	end
	local up = box("UpPad", Vector3.new(3.5, 0.3, 3.5), Vector3.new(-8, y + 0.15, 0), Color3.fromRGB(70,220,170), Enum.Material.Neon, false)
	label(up, "UP -> F" .. math.min(f + 1, 4), WHITE)
	touchPad(up, function(pl) if f < 4 then teleport(pl, f + 1) else notify(pl, "Top floor!") end end)
	local dn = box("DownPad", Vector3.new(3.5, 0.3, 3.5), Vector3.new(8, y + 0.15, 0), Color3.fromRGB(230,120,90), Enum.Material.Neon, false)
	label(dn, "DOWN -> " .. (f == 1 and "LOBBY" or "F" .. (f - 1)), WHITE)
	touchPad(dn, function(pl) teleport(pl, f - 1) end)
	-- slot machines along the north wall
	for _, sx in ipairs({-24, 0, 24}) do
		box("SlotBody", Vector3.new(2.2, 4, 1.6), Vector3.new(sx, y + 2, -32), col:Lerp(BLACK, 0.3), Enum.Material.Metal)
		box("SlotScreen", Vector3.new(1.6, 1.4, 0.15), Vector3.new(sx, y + 2.7, -31.15), Color3.fromRGB(60,220,160), Enum.Material.Neon, false)
		box("SlotTop", Vector3.new(1, 0.5, 1.2), Vector3.new(sx, y + 4.25, -32), GOLD, Enum.Material.Neon)
	end
	-- game tables with felt tops
	for _, o in ipairs({{-14, 8}, {14, -8}}) do
		box("TableLeg", Vector3.new(1.6, 1.5, 1.6), Vector3.new(o[1], y + 0.75, o[2]), col:Lerp(BLACK, 0.4), Enum.Material.Metal)
		box("TableTop", Vector3.new(7, 0.5, 7), Vector3.new(o[1], y + 1.75, o[2]), Color3.fromRGB(30,110,70), Enum.Material.Fabric)
	end
	-- bar with glowing bottles and stools
	box("BarBack", Vector3.new(10, 6, 0.6), Vector3.new(0, y + 3, -16.5), col:Lerp(BLACK, 0.45), Enum.Material.Wood)
	box("BarCounter", Vector3.new(10, 2.4, 1.8), Vector3.new(0, y + 1.2, -12), col:Lerp(BLACK, 0.3), Enum.Material.Wood)
	box("BarShelf", Vector3.new(9, 0.4, 0.8), Vector3.new(0, y + 3.6, -15.8), col:Lerp(WHITE, 0.3), Enum.Material.Wood)
	for _, sx in ipairs({-3.4, 0, 3.4}) do
		box("Bottle", Vector3.new(0.5, 1.2, 0.5), Vector3.new(sx, y + 4.4, -15.8), GOLD, Enum.Material.Neon, false)
		box("Stool", Vector3.new(1.6, 1.1, 1.1), Vector3.new(sx, y + 0.8, -9.6), BLACK, Enum.Material.Metal, true, Enum.PartType.Cylinder, cyl)
	end
	-- chandelier hanging from the slab above
	box("ChandRod", Vector3.new(6, 0.3, 0.3), Vector3.new(0, y + 13, 0), BLACK, Enum.Material.Metal, true, Enum.PartType.Cylinder, cyl)
	box("ChandBall", Vector3.new(1.8, 1.8, 1.8), Vector3.new(0, y + 9.7, 0), GOLD, Enum.Material.Neon, true, Enum.PartType.Ball)
	for _, o in ipairs({{-2.2, 0}, {2.2, 0}, {0, -2.2}, {0, 2.2}}) do
		box("ChandLight", Vector3.new(1, 1, 1), Vector3.new(o[1], y + 9.3, o[2]), WHITE, Enum.Material.Neon, true, Enum.PartType.Ball)
	end
end
-- Roof, rooftop neon sign, antenna, AC units
box("Roof", Vector3.new(72, 1, 72), Vector3.new(0, 112.5, 0), Color3.fromRGB(60,62,74), Enum.Material.Concrete)
local rsign = box("RoofSign", Vector3.new(34, 4, 1), Vector3.new(0, 116, -35.6), GOLD, Enum.Material.Neon, false)
label(rsign, "JEFF BOOTH'S PARADISE", BLACK)
box("Antenna", Vector3.new(9, 0.6, 0.6), Vector3.new(24, 117.5, 24), Color3.fromRGB(120,124,134), Enum.Material.Metal, true, Enum.PartType.Cylinder, cyl)
box("Beacon", Vector3.new(1.4, 1.4, 1.4), Vector3.new(24, 122.4, 24), Color3.fromRGB(255,80,80), Enum.Material.Neon, false, Enum.PartType.Ball)
for _, o in ipairs({{-26,-26},{26,-26},{-26,26},{26,26}}) do box("ACUnit", Vector3.new(5, 2.5, 4), Vector3.new(o[1], 114.25, o[2]), Color3.fromRGB(110,114,124), Enum.Material.Metal) end
-- Physical staircases outside the tower for movement testing
for f = 1, 3 do
	local y = FY[f]
	box("LandingBot", Vector3.new(9, 1, 7), Vector3.new(40, y - 0.5, -24), Color3.fromRGB(70,72,82))
	box("LandingTop", Vector3.new(9, 1, 7), Vector3.new(40, y + 31.5, 26), Color3.fromRGB(70,72,82))
	for k = 1, 16 do box("Step", Vector3.new(8, 2*k, 3.2), Vector3.new(44, y + k, -22.4 + 3.2*(k - 1)), Color3.fromRGB(84,86,98), Enum.Material.Metal) end
	-- bridges connect the stair landings to each floor slab
	box("StairBridgeBot", Vector3.new(16, 1, 10), Vector3.new(44, y - 0.5, -24), Color3.fromRGB(70,72,82))
	box("StairBridgeTop", Vector3.new(16, 1, 10), Vector3.new(44, y + 31.5, 25), Color3.fromRGB(70,72,82))
end
-- Long ramp for slope-physics testing (ground -> floor 2)
local ramp = box("Ramp", Vector3.new(7, 1, 59.4), Vector3.new(52, 16, -2), Color3.fromRGB(96,98,110), Enum.Material.Metal, true, nil, CFrame.Angles(-0.5693, 0, 0))
label(ramp, "RAMP TEST", WHITE)
local bounce = box("BouncePad", Vector3.new(6, 0.4, 6), Vector3.new(-30, 0.2, 0), Color3.fromRGB(255,210,60), Enum.Material.Neon, false)
label(bounce, "BOUNCE PAD", WHITE)
bounce.Touched:Connect(function(hit)
	local hrp = hit.Parent and hit.Parent:FindFirstChild("HumanoidRootPart")
	if hrp and hit.Name == "HumanoidRootPart" then local v = hrp.AssemblyLinearVelocity; hrp.AssemblyLinearVelocity = Vector3.new(v.X, 85, v.Z) end
end)
local function setupPlayer(pl)
	if not pl:GetAttribute("Skin") then randomize(pl) end
	buildCharacter(pl)
end
game.Players.PlayerRemoving:Connect(function(pl) db[pl] = nil end)
push()
-- Distribute the client half: clone this same script into ReplicatedStorage
-- with RunContext = Client so it runs the movement + HUD on every player.
local client = script:Clone()
client.Name = "GWYF_Client"
client.RunContext = Enum.RunContext.Client
client.Parent = root
local function playerOn(pl)
	pl:SetAttribute("GWYF_Admin", isAdmin(pl))
	setupPlayer(pl)
end
game.Players.PlayerAdded:Connect(function(pl) playerOn(pl) end)
for _, pl in ipairs(game.Players:GetPlayers()) do playerOn(pl) end
print("[GWYF] Server up: builds placed, custom rigs ready, admin panel + debug menu enabled.")
--<<SERVER_BODY_END>>
else
--======================================================= CLIENT =======================================================
	do
	--<<CLIENT_START>>
	-- CLIENT: goofy first-person physics movement + camera bob/smoothing
	local SVC = function(n) return game:GetService(n) end
	local UIS, RS, RUN, P = SVC("UserInputService"), SVC("ReplicatedStorage"), SVC("RunService"), SVC("Players")
	local me, cam = P.LocalPlayer, workspace.CurrentCamera
	local state = RS:WaitForChild("GWYF_Proto"):WaitForChild("State")
	local C = {Walk = 17, Sprint = 27, Crouch = 9, Accel = 155, Air = 55, Friction = 11, AirDrag = 0.6, Jump = 56, Step = 2.3, Sens = 0.0028}
	local keys, yaw, pitch, roll, bobT, camPos, fov, coyote, jbuf = {}, 0, 0, 0, 0, nil, 78, 0, 0
	local function hrp() local c = me.Character; return c and c:FindFirstChild("HumanoidRootPart") end
	local function lock() if not me:GetAttribute("GWYF_Menu") then UIS.MouseBehavior = Enum.MouseBehavior.LockCenter end end
	UIS.InputBegan:Connect(function(inp, gpe)
		if gpe then return end
		keys[inp.KeyCode] = true
		if inp.KeyCode == Enum.KeyCode.Space then jbuf = 0.14 end
		if inp.UserInputType == Enum.UserInputType.MouseButton1 then lock() end
	end)
	UIS.InputEnded:Connect(function(inp) keys[inp.KeyCode] = false end)
	UIS.InputChanged:Connect(function(inp)
		if inp.UserInputType == Enum.UserInputType.MouseMovement and UIS.MouseBehavior == Enum.MouseBehavior.LockCenter then
			yaw -= inp.Delta.X * C.Sens; pitch = math.clamp(pitch - inp.Delta.Y * C.Sens, -1.42, 1.42)
		end
	end)
	RUN.RenderStepped:Connect(function(dt)
		dt = math.min(dt, 0.05)
		local r = hrp(); if not r then return end
		if r.Position.Y < -80 then -- void safety net
			local f = math.clamp(state:GetAttribute("Floor") or 1, 0, 4)
			r.CFrame = CFrame.new(f == 0 and Vector3.new(0, 3, -70) or Vector3.new(0, ({0, 32, 64, 96})[f] + 3, 26))
			r.AssemblyLinearVelocity = Vector3.zero
		end
		local char = me.Character
		for _, o in ipairs(char:GetChildren()) do if o:IsA("BasePart") then o.LocalTransparencyModifier = 1 end end
		if me:GetAttribute("GWYF_Noclip") == true then r.CanCollide = false else r.CanCollide = true end
		if cam.CameraType ~= Enum.CameraType.Scriptable then cam.CameraType = Enum.CameraType.Scriptable end
		local menu = me:GetAttribute("GWYF_Menu")
		local f = (keys.W and 1 or 0) - (keys.S and 1 or 0)
		local s = (keys.D and 1 or 0) - (keys.A and 1 or 0)
		if menu then f, s = 0, 0 end
		local fwd, right = Vector3.new(-math.sin(yaw), 0, -math.cos(yaw)), Vector3.new(math.cos(yaw), 0, -math.sin(yaw))
		local dir = fwd * f + right * s; if dir.Magnitude > 0 then dir = dir.Unit end
		local sprint, crouch = keys.LeftShift or keys.RightShift, keys.C or keys.LeftControl
		local maxSpd = crouch and C.Crouch or (sprint and C.Sprint or C.Walk)
		local build = me:GetAttribute("Build") -- body build changes movement feel
		if build == "Chunky" then maxSpd *= 0.85 elseif build == "Slim" then maxSpd *= 1.1 end
		local jump = C.Jump * (build == "Chunky" and 0.92 or (build == "Slim" and 1.06 or 1))
		local params = RaycastParams.new(); params.FilterType = Enum.RaycastFilterType.Exclude
		params.FilterDescendantsInstances = {char}; params.IgnoreWater = true
		local hit = workspace:Raycast(r.Position, Vector3.new(0, -2.35, 0), params)
		local grounded = hit ~= nil and hit.Normal.Y > 0.5
		coyote = grounded and 0.14 or math.max(0, coyote - dt); jbuf = math.max(0, jbuf - dt)
		local v = r.AssemblyLinearVelocity; local vx, vy, vz = v.X, v.Y, v.Z
		if dir.Magnitude > 0 then
			local acc = grounded and C.Accel or C.Air
			vx += dir.X * acc * dt; vz += dir.Z * acc * dt
			local hs = math.sqrt(vx*vx + vz*vz)
			if hs > maxSpd then vx, vz = vx/hs*maxSpd, vz/hs*maxSpd end
		else
			local damp = math.exp(-(grounded and C.Friction or C.AirDrag) * dt)
			vx *= damp; vz *= damp
		end
		if me:GetAttribute("GWYF_Fly") == true then -- debug flight: Space up, C/Ctrl down
			local uy = (keys.Space and 1 or 0) - ((keys.C or keys.LeftControl) and 1 or 0)
			vy += ((uy * 32) - vy) * (1 - math.exp(-10 * dt))
			grounded, coyote, jbuf = false, 0, 0
		end
		if jbuf > 0 and coyote > 0 and not menu then vy, jbuf, coyote, grounded = jump, 0, 0, false end
		if grounded and dir.Magnitude > 0 then -- step-up assist for stairs
			local wall = workspace:Raycast(r.Position + Vector3.new(0, -1.4, 0), dir * 2.1, params)
			if wall then
				local probe = r.Position + dir * 2.1
				local top = workspace:Raycast(probe + Vector3.new(0, C.Step + 0.3, 0), Vector3.new(0, -(C.Step + 0.6), 0), params)
				local rise = top and (top.Position.Y - (r.Position.Y - 2))
				if rise and rise > 0.1 and rise <= C.Step then
					r.CFrame = CFrame.new(r.Position + Vector3.new(0, rise + 0.06, 0)); grounded = false
				end
			end
		end
		me:SetAttribute("GWYF_Speed", math.floor(math.sqrt(vx*vx + vz*vz) + 0.5))
		me:SetAttribute("GWYF_Grounded", grounded)
		r.AssemblyLinearVelocity = Vector3.new(vx, vy, vz)
		r.CFrame = CFrame.new(r.Position) * CFrame.Angles(0, yaw, 0)
		local sr = math.clamp(math.sqrt(vx*vx + vz*vz) / C.Walk, 0, 1.6)
		local bob = me:GetAttribute("GWYF_Bob") ~= false
		if bob and grounded then bobT += dt * (8 + math.sqrt(vx*vx + vz*vz) * 0.35) end
		local by = bob and math.sin(bobT) * 0.16 * sr or 0
		local bx = bob and math.cos(bobT * 0.5) * 0.1 * sr or 0
		local target = r.Position + Vector3.new(0, (crouch and 1.5 or 2.4) + by, 0) + right * bx
		local sm = me:GetAttribute("GWYF_Smooth") or 0.45
		camPos = camPos and camPos:Lerp(target, 1 - math.exp(-(3 + 45*sm) * dt)) or target
		roll += ((-s * 0.045 + (bob and math.cos(bobT * 0.5) * 0.012 * sr or 0)) - roll) * (1 - math.exp(-10 * dt))
		cam.CFrame = CFrame.new(camPos) * CFrame.Angles(0, yaw, 0) * CFrame.Angles(pitch, 0, roll)
		fov += ((sprint and 86 or 78) - fov) * (1 - math.exp(-8 * dt)); cam.FieldOfView = fov
	end)
	me.CharacterAdded:Connect(function() task.defer(lock) end); task.defer(lock)
	--<<CLIENT_END>>
	end
	do
	--<<HUD_START>>
	-- CLIENT: HUD + custom player / camera settings panel
	local SVC = function(n) return game:GetService(n) end
	local UIS, RS, TS = SVC("UserInputService"), SVC("ReplicatedStorage"), SVC("TweenService")
	local me = SVC("Players").LocalPlayer
	local rootF = RS:WaitForChild("GWYF_Proto"); local rem, state = rootF:WaitForChild("Remotes"), rootF:WaitForChild("State")
	local HATS, FACES, BUILDS = {"None","Top Hat","Bowler","Cap","Crown","Horns"}, {"Grin","Blank","Shocked","Shades"}, {"Slim","Normal","Chunky"}
	local ROWS = {{"Skin","Skin Tone",4},{"Suit","Suit Color",6},{"Accent","Accent / Tie",6},{"Hat","Hat",#HATS},{"Face","Face",#FACES},{"Build","Body Build",#BUILDS}}
	local function cur(k, fb) return me:GetAttribute(k) or fb end
	local function app() return {Skin = cur("Skin",1), Suit = cur("Suit",1), Accent = cur("Accent",1), Hat = cur("Hat","None"), Face = cur("Face","Grin"), Build = cur("Build","Normal")} end
	local gui = Instance.new("ScreenGui"); gui.Name, gui.ResetOnSpawn, gui.Parent = "GWYF_HUD", false, me:WaitForChild("PlayerGui")
	local function frame(size, pos, bg, parent)
		local f = Instance.new("Frame", parent); f.Size, f.Position = size, pos
		f.BackgroundColor3, f.BackgroundTransparency, f.BorderSizePixel = bg or Color3.fromRGB(18,18,26), 0.2, 0
		local c = Instance.new("UICorner", f); c.CornerRadius = UDim.new(0, 10); return f
	end
	local function txt(text, size, pos, parent, col)
		local l = Instance.new("TextLabel", parent); l.Size, l.Position = size, pos
		l.BackgroundTransparency, l.Text, l.TextColor3 = 1, text, col or Color3.new(1,1,1)
		l.Font, l.TextScaled, l.TextXAlignment = Enum.Font.GothamBold, true, Enum.TextXAlignment.Left; return l
	end
	local function btn(text, size, pos, parent, cb)
		local b = Instance.new("TextButton", parent); b.Size, b.Position = size, pos
		b.BackgroundColor3, b.Text, b.TextColor3, b.Font, b.TextScaled, b.BorderSizePixel = Color3.fromRGB(52,54,74), text, Color3.new(1,1,1), Enum.Font.GothamBold, true, 0
		local c = Instance.new("UICorner", b); c.CornerRadius = UDim.new(0, 8); b.MouseButton1Click:Connect(cb); return b
	end
	local bar = frame(UDim2.fromOffset(860, 52), UDim2.new(0.5, -430, 0, 12), nil, gui)
	local lDay = txt("DAY 1  |  LOBBY", UDim2.new(0.28,0,1,0), UDim2.new(0,16,0,0), bar, Color3.fromRGB(255,210,110))
	local lTime = txt("05:00", UDim2.new(0.16,0,1,0), UDim2.new(0.30,0,0,0), bar)
	local lBank = txt("BANK $0", UDim2.new(0.25,0,1,0), UDim2.new(0.47,0,0,0), bar, Color3.fromRGB(120,245,170))
	local lQuota = txt("QUOTA $500", UDim2.new(0.18,0,1,0), UDim2.new(0.73,0,0,0), bar, Color3.fromRGB(255,140,140))
	local lTix = txt("TIX 0  |  F1", UDim2.new(0.12,0,1,0), UDim2.new(0.88,0,0,0), bar, Color3.fromRGB(150,210,255))
	local hint = frame(UDim2.fromOffset(470, 46), UDim2.new(0,14,1,-60), nil, gui)
	txt("WASD Move  |  Shift Sprint  |  C Crouch  |  Space Jump  |  R Reset  |  T Customize  |  F3 Debug", UDim2.new(1,-20,1,0), UDim2.new(0,10,0,0), hint, Color3.fromRGB(210,210,225))
	local toast = txt("", UDim2.new(0.7,0,0,40), UDim2.new(0.15,0,0,76), gui, Color3.fromRGB(255,225,140)); toast.TextXAlignment = Enum.TextXAlignment.Center
	rem.Notify.OnClientEvent:Connect(function(m)
		toast.Text = m; toast.TextTransparency = 0
		task.delay(3.2, function() if toast.Text == m then TS:Create(toast, TweenInfo.new(0.5), {TextTransparency = 1}):Play() end end)
	end)
	local panel = frame(UDim2.fromOffset(380, 420), UDim2.new(0.5,-190,0.5,-210), Color3.fromRGB(22,22,34), gui); panel.Visible = false
	local title = txt("CUSTOM PLAYER", UDim2.new(1,0,0,40), UDim2.new(0,0,0,14), panel, Color3.fromRGB(255,215,120)); title.TextXAlignment = Enum.TextXAlignment.Center
	local labels = {}
	for i, r in ipairs(ROWS) do
		local key, max, y = r[1], r[3], 62 + (i - 1) * 38
		labels[key] = txt("", UDim2.new(0.52,0,0,32), UDim2.new(0,16,0,y), panel)
		btn("CHANGE", UDim2.new(0,96,0,32), UDim2.new(1,-112,0,y), panel, function()
			local list = key == "Hat" and HATS or (key == "Face" and FACES or (key == "Build" and BUILDS or nil))
			if list then
				local idx = 1; for j, x in ipairs(list) do if x == cur(key, list[1]) then idx = j end end
				me:SetAttribute(key, list[(idx % #list) + 1])
			else me:SetAttribute(key, (cur(key, 1) % max) + 1) end
			refresh(); rem.Customize:FireServer(app())
		end)
	end
	local bBob = btn("Camera Bob: ON", UDim2.new(0.45,0,0,34), UDim2.new(0,16,1,-78), panel, function()
		local on = me:GetAttribute("GWYF_Bob") ~= false; me:SetAttribute("GWYF_Bob", not on); refresh()
	end)
	local bSm = btn("Camera Smooth: 45%", UDim2.new(0.45,0,0,34), UDim2.new(0.52,0,1,-78), panel, function()
		local v = (me:GetAttribute("GWYF_Smooth") or 0.45) + 0.15; if v > 1 then v = 0 end
		me:SetAttribute("GWYF_Smooth", v); refresh()
	end)
	btn("DONE (T)", UDim2.new(1,-32,0,34), UDim2.new(0,16,1,-38), panel, function() toggle() end)
	-- ADMIN PANEL (server-validated; opens with M if you are an admin)
	local RUN = SVC("RunService")
	local frames, fpsT, fps = 0, 0, 0
	RUN.RenderStepped:Connect(function(dt) frames += 1; fpsT += dt; if fpsT >= 0.5 then fps = math.floor(frames / fpsT + 0.5); frames, fpsT = 0, 0 end end)
	local adminPanel = frame(UDim2.fromOffset(400, 336), UDim2.new(0.5,-200,0.5,-168), Color3.fromRGB(34,16,22), gui); adminPanel.Visible = false
	local at = txt("ADMIN PANEL (M)", UDim2.new(1,0,0,40), UDim2.new(0,0,0,12), adminPanel, Color3.fromRGB(255,130,130)); at.TextXAlignment = Enum.TextXAlignment.Center
	local ACTIONS = {
		{"+ $500 Bank","Bank",500},{"+ $5,000 Bank","Bank",5000},{"Bank = 0","Bank0",0},{"+ 10 Tickets","Tickets",10},
		{"Unlock ALL Floors","UnlockAll",0},{"Start Day","StartDay",0},{"End Day Now","EndDay",0},{"Respawn All","Respawn",0},
		{"Lobby","Tp",0},{"Floor 1","Tp",1},{"Floor 2","Tp",2},{"Floor 3","Tp",3},{"Floor 4","Tp",4},
	}
	for i, a in ipairs(ACTIONS) do
		local cx, cy = (i - 1) % 2, math.floor((i - 1) / 2)
		btn(a[1], UDim2.new(0,182,0,32), UDim2.new(0, 12 + cx * 196, 0, 52 + cy * 38), adminPanel, function() rem.Admin:FireServer(a[2], a[3]) end)
	end
	-- DEBUG MENU (F3): fps, ping, position, movement + noclip/fly toggles
	local debugPanel = frame(UDim2.fromOffset(310, 262), UDim2.new(0,12,0.5,-131), Color3.fromRGB(14,22,16), gui); debugPanel.Visible = false
	local dtl = txt("DEBUG (F3)", UDim2.new(1,-20,0,30), UDim2.new(0,10,0,8), debugPanel, Color3.fromRGB(140,255,170))
	local dbg = {}
	for i, nm in ipairs({"FPS","Ping","Pos","Move","Server"}) do
		dbg[nm] = txt("", UDim2.new(1,-20,0,28), UDim2.new(0,10,0, 42 + (i-1)*28), debugPanel, Color3.fromRGB(200,235,210))
	end
	local dbNoclip = btn("Noclip: OFF", UDim2.new(0.44,0,0,30), UDim2.new(0,12,1,-42), debugPanel, function()
		me:SetAttribute("GWYF_Noclip", me:GetAttribute("GWYF_Noclip") ~= true); dbNoclip.Text = "Noclip: " .. (me:GetAttribute("GWYF_Noclip") == true and "ON" or "OFF")
	end)
	local dbFly = btn("Fly: OFF", UDim2.new(0.44,0,0,30), UDim2.new(0.55,0,1,-42), debugPanel, function()
		me:SetAttribute("GWYF_Fly", me:GetAttribute("GWYF_Fly") ~= true); dbFly.Text = "Fly: " .. (me:GetAttribute("GWYF_Fly") == true and "ON" or "OFF")
	end)
	local function syncMenu()
		local m = panel.Visible or adminPanel.Visible or debugPanel.Visible
		me:SetAttribute("GWYF_Menu", m)
		UIS.MouseBehavior = m and Enum.MouseBehavior.Default or Enum.MouseBehavior.LockCenter
	end
	function refresh()
		local a = app()
		labels.Skin.Text = "Skin Tone: " .. a.Skin; labels.Suit.Text = "Suit Color: " .. a.Suit
		labels.Accent.Text = "Accent / Tie: " .. a.Accent; labels.Hat.Text = "Hat: " .. a.Hat
		labels.Face.Text = "Face: " .. a.Face; labels.Build.Text = "Body Build: " .. a.Build
		bBob.Text = "Camera Bob: " .. (me:GetAttribute("GWYF_Bob") ~= false and "ON" or "OFF")
		bSm.Text = "Camera Smooth: " .. math.floor((me:GetAttribute("GWYF_Smooth") or 0.45) * 100) .. "%"
	end
	function toggle()
		panel.Visible = not panel.Visible; adminPanel.Visible, debugPanel.Visible = false, false
		syncMenu(); if panel.Visible then refresh() end
	end
	local function toggleAdmin()
		if me:GetAttribute("GWYF_Admin") ~= true then return end
		adminPanel.Visible = not adminPanel.Visible; panel.Visible, debugPanel.Visible = false, false
		syncMenu()
	end
	local function toggleDebug()
		debugPanel.Visible = not debugPanel.Visible; panel.Visible, adminPanel.Visible = false, false
		syncMenu()
	end
	UIS.InputBegan:Connect(function(inp, gpe)
		if gpe then return end
		if inp.KeyCode == Enum.KeyCode.T then toggle()
		elseif inp.KeyCode == Enum.KeyCode.M then toggleAdmin()
		elseif inp.KeyCode == Enum.KeyCode.F3 then toggleDebug()
		elseif inp.KeyCode == Enum.KeyCode.R then
			local r = me.Character and me.Character:FindFirstChild("HumanoidRootPart")
			if r then
				local f = state:GetAttribute("Floor") or 1
				r.CFrame = CFrame.new(f == 0 and Vector3.new(0,3,-70) or Vector3.new(0, ({0,32,64,96})[f] + 3, 26))
				r.AssemblyLinearVelocity = Vector3.zero
			end
		end
	end)
	local function update()
		local t = math.max(0, math.floor(state:GetAttribute("TimeLeft") or 0))
		lDay.Text = "DAY " .. (state:GetAttribute("Day") or 1) .. "  |  " .. (state:GetAttribute("Phase") or "LOBBY")
		lTime.Text = string.format("%02d:%02d", math.floor(t / 60), t % 60)
		lBank.Text = "BANK $" .. (state:GetAttribute("Bank") or 0)
		lQuota.Text = "QUOTA $" .. (state:GetAttribute("Quota") or 500)
		lTix.Text = "TIX " .. (state:GetAttribute("Tickets") or 0) .. "  |  F" .. (state:GetAttribute("Floor") or 1) .. "/" .. (state:GetAttribute("UnlockedFloor") or 1)
	end
	rem.StateChanged.OnClientEvent:Connect(update)
	task.spawn(function()
		while true do
			update()
			if debugPanel.Visible then
				dbg.FPS.Text = "FPS: " .. fps
				local ok, ping = pcall(me.GetNetworkPing, me)
				dbg.Ping.Text = "Ping: " .. (ok and math.floor(ping * 1000 + 0.5) .. " ms" or "-")
				local r = me.Character and me.Character:FindFirstChild("HumanoidRootPart")
				dbg.Pos.Text = r and ("Pos: " .. math.floor(r.Position.X) .. ", " .. math.floor(r.Position.Y) .. ", " .. math.floor(r.Position.Z)) or "Pos: -"
				dbg.Move.Text = "Speed: " .. (me:GetAttribute("GWYF_Speed") or 0) .. "  Grounded: " .. (me:GetAttribute("GWYF_Grounded") == true and "yes" or "no")
				dbg.Server.Text = "Day " .. (state:GetAttribute("Day") or 1) .. " " .. (state:GetAttribute("Phase") or "Lobby") .. " | F" .. (state:GetAttribute("Floor") or 1) .. "/" .. (state:GetAttribute("UnlockedFloor") or 1) .. " | $" .. (state:GetAttribute("Bank") or 0) .. " | " .. (state:GetAttribute("Tickets") or 0) .. " tix"
				dbNoclip.Text = "Noclip: " .. (me:GetAttribute("GWYF_Noclip") == true and "ON" or "OFF")
				dbFly.Text = "Fly: " .. (me:GetAttribute("GWYF_Fly") == true and "ON" or "OFF")
			end
			task.wait(0.2)
		end
	end)
	refresh()
	--<<HUD_END>>
	end
end
