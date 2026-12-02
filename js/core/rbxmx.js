export const TERRAIN_LUA = `-- Fruvia World Builder: будує землю (траву, ліси, поля, воду) у Terrain.
-- Запуск у Studio: View → Command Bar → require(<модель>.TerrainBuilder)()
-- Якщо модель зсунута: require(<модель>.TerrainBuilder)(Vector3.new(x, 0, z))
local CELL, X0, Z0 = %CELL%, %X0%, %Z0%
local M = {
	Enum.Material.Grass, Enum.Material.LeafyGrass, Enum.Material.Ground, Enum.Material.Sand, Enum.Material.Asphalt,
	Enum.Material.Pavement, Enum.Material.Water, Enum.Material.Mud, Enum.Material.Concrete, Enum.Material.Grass,
}
return function(origin)
	local T = workspace.Terrain
	local ox, oz = 0, 0
	if typeof(origin) == "Vector3" then ox, oz = origin.X, origin.Z end
	local count = 0
	for _, mod in ipairs(script:GetChildren()) do
		if mod:IsA("ModuleScript") then
			for c, x, z, w, h in string.gmatch(require(mod), "(%u)(%w+)%.(%w+)%.(%w+)%.(%w+);") do
				local code = string.byte(c) - 64
				local sx, sz = tonumber(w, 36) * CELL, tonumber(h, 36) * CELL
				local cx = ox + X0 + tonumber(x, 36) * CELL + sx / 2
				local cz = oz + Z0 + tonumber(z, 36) * CELL + sz / 2
				if code == 7 then
					T:FillBlock(CFrame.new(cx, -10, cz), Vector3.new(sx, 4, sz), Enum.Material.Mud)
					T:FillBlock(CFrame.new(cx, -4.3, cz), Vector3.new(sx, 7.4, sz), Enum.Material.Water)
				else
					T:FillBlock(CFrame.new(cx, -2, cz), Vector3.new(sx, 4, sz), M[code])
				end
				count = count + 1
			end
		end
	end
	print("TerrainBuilder: готово, блоків: " .. count)
end
`;

export const TERRAIN_RELIEF_LUA = `-- Fruvia World Builder: рельєф, вода, ліси й поля в Terrain.
-- Запуск у Studio: View → Command Bar → require(<модель>.TerrainBuilder)()
-- Якщо модель зсунута: require(<модель>.TerrainBuilder)(Vector3.new(x, y, z))
-- Спершу стерти весь наявний Terrain: require(<модель>.TerrainBuilder)(nil, true)
local CELL, X0, Z0, W, H, Y0, U, WD = %CELL%, %X0%, %Z0%, %W%, %H%, %Y0%, %U%, %WD%
local E = Enum.Material
local MAT = { E.Grass, E.LeafyGrass, E.Ground, E.Sand, E.Asphalt, E.Pavement, E.Mud, E.Mud, E.Concrete, E.Grass, E.Rock }
local SUB = { [4] = E.Sand, [11] = E.Rock }
local CH = 32
return function(origin, clear)
	local T = workspace.Terrain
	if clear then T:Clear() end
	local ox, oy, oz = 0, 0, 0
	if typeof(origin) == "Vector3" then ox, oy, oz = origin.X, origin.Y, origin.Z end
	local mods = {}
	for _, m in ipairs(script:GetChildren()) do
		if m:IsA("ModuleScript") then table.insert(mods, m) end
	end
	table.sort(mods, function(a, b) return tonumber(a.Name:match("%d+")) < tonumber(b.Name:match("%d+")) end)
	local parts = {}
	for i, m in ipairs(mods) do parts[i] = require(m) end
	local S = table.concat(parts)
	local A, B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", {}
	for i = 1, 64 do B[string.byte(A, i)] = i - 1 end
	local N = W * H
	local mat, hgt = table.create(N), table.create(N)
	for i = 0, N - 1 do
		local a, b, c = string.byte(S, 3 * i + 1, 3 * i + 3)
		mat[i + 1] = B[a]
		hgt[i + 1] = Y0 + (B[b] * 64 + B[c]) * U + oy
	end
	S, parts = nil, nil
	local function idx(q, r)
		if q < 0 then q = 0 elseif q >= W then q = W - 1 end
		if r < 0 then r = 0 elseif r >= H then r = H - 1 end
		return r * W + q + 1
	end
	local function column(lx, lz)
		local gx, gz = (lx - X0) / CELL - 0.5, (lz - Z0) / CELL - 0.5
		local q, r = math.floor(gx), math.floor(gz)
		local fx, fz = gx - q, gz - r
		local i1, i2, i3, i4 = idx(q, r), idx(q + 1, r), idx(q, r + 1), idx(q + 1, r + 1)
		local w1, w2, w3, w4 = (1 - fx) * (1 - fz), fx * (1 - fz), (1 - fx) * fz, fx * fz
		local h = hgt[i1] * w1 + hgt[i2] * w2 + hgt[i3] * w3 + hgt[i4] * w4
		local wf, wh = 0, 0
		if mat[i1] == 7 then wf += w1; wh += hgt[i1] * w1 end
		if mat[i2] == 7 then wf += w2; wh += hgt[i2] * w2 end
		if mat[i3] == 7 then wf += w3; wh += hgt[i3] * w3 end
		if mat[i4] == 7 then wf += w4; wh += hgt[i4] * w4 end
		local m = mat[idx(math.floor(gx + 0.5), math.floor(gz + 0.5))]
		if wf > 0 then return h - WD * wf, m, wh / wf end
		return h, m, nil
	end
	local vx0, vx1 = math.floor((ox + X0) / 4), math.ceil((ox + X0 + W * CELL) / 4) - 1
	local vz0, vz1 = math.floor((oz + Z0) / 4), math.ceil((oz + Z0 + H * CELL) / 4) - 1
	local total = math.ceil((vx1 - vx0 + 1) / CH) * math.ceil((vz1 - vz0 + 1) / CH)
	local done, t0 = 0, os.clock()
	for cx = vx0, vx1, CH do
		for cz = vz0, vz1, CH do
			local nx, nz = math.min(CH, vx1 - cx + 1), math.min(CH, vz1 - cz + 1)
			local hs, ms, ts = table.create(nx), table.create(nx), table.create(nx)
			local lo, hi = math.huge, -math.huge
			for i = 1, nx do
				local hi_, mi_, ti_ = table.create(nz), table.create(nz), {}
				for k = 1, nz do
					local h, m, top = column((cx + i - 1) * 4 + 2 - ox, (cz + k - 1) * 4 + 2 - oz)
					hi_[k], mi_[k], ti_[k] = h, m, top
					if h < lo then lo = h end
					local up = (top and top > h) and top or h
					if up > hi then hi = up end
				end
				hs[i], ms[i], ts[i] = hi_, mi_, ti_
			end
			local y0, y1 = math.floor((lo - 12) / 4), math.ceil(hi / 4)
			local ny = y1 - y0 + 1
			local M, O = table.create(nx), table.create(nx)
			for i = 1, nx do
				local Mi, Oi = table.create(ny), table.create(ny)
				for j = 1, ny do Mi[j] = table.create(nz); Oi[j] = table.create(nz) end
				for k = 1, nz do
					local h, m, top = hs[i][k], ms[i][k], ts[i][k]
					local surf, deep = MAT[m] or E.Grass, SUB[m] or E.Ground
					for j = 1, ny do
						local yb = (y0 + j - 1) * 4
						local occ = (h - yb) / 4
						if occ >= 1 then
							Mi[j][k] = (h - yb > 8) and deep or surf
							Oi[j][k] = 1
						elseif occ > 0.05 and not (top and occ < 0.5 and top - yb >= 2) then
							Mi[j][k] = surf
							Oi[j][k] = occ
						elseif top and top - yb > 0.3 then
							Mi[j][k] = E.Water
							Oi[j][k] = math.min(1, (top - yb) / 4)
						else
							Mi[j][k] = E.Air
							Oi[j][k] = 0
						end
					end
				end
				M[i], O[i] = Mi, Oi
			end
			local p0 = Vector3.new(cx * 4, y0 * 4, cz * 4)
			T:WriteVoxels(Region3.new(p0, p0 + Vector3.new(nx * 4, ny * 4, nz * 4)), 4, M, O)
			done += 1
			if done % 25 == 0 then
				print(string.format("TerrainBuilder: %d%%", math.floor(done / total * 100)))
				task.wait()
			end
		end
	end
	print(string.format("TerrainBuilder: готово за %.1f с, шматків: %d", os.clock() - t0, done))
end
`;

export function toRbxmx(root) {
  let ref = 0;
  const out = ['<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">'];
  const n = v => +(+v).toFixed(3), nr = v => +(+v).toFixed(6);
  const esc = s => String(s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
  const ROT_UP = [0, -1, 0, 1, 0, 0, 0, 0, 1];
  const write = node => {
    const head = `<Item class="${node.cls}" referent="RBX${ref++}"><Properties><string name="Name">${esc(node.name)}</string>`;
    if (node.cls === 'Part' || node.cls === 'SpawnLocation') {

      const p = node, sp = p.sp || 0, cp = Math.sqrt(1 - sp * sp);
      const R = p.up ? ROT_UP : [p.ux * cp, -p.ux * sp, -p.uz, sp, cp, 0, p.uz * cp, -p.uz * sp, p.ux];
      out.push(head + '<bool name="Anchored">true</bool>' +
        (p.nc ? '<bool name="CanCollide">false</bool>' : '') +
        (p.tr ? `<float name="Transparency">${p.tr}</float>` : '') +
        `<CoordinateFrame name="CFrame"><X>${n(p.x)}</X><Y>${n(p.y)}</Y><Z>${n(p.z)}</Z>` +
        `<R00>${nr(R[0])}</R00><R01>${nr(R[1])}</R01><R02>${nr(R[2])}</R02><R10>${nr(R[3])}</R10><R11>${nr(R[4])}</R11>` +
        `<R12>${nr(R[5])}</R12><R20>${nr(R[6])}</R20><R21>${nr(R[7])}</R21><R22>${nr(R[8])}</R22></CoordinateFrame>` +
        `<Vector3 name="size"><X>${n(p.sx)}</X><Y>${n(p.sy)}</Y><Z>${n(p.sz)}</Z></Vector3>` +
        `<Color3uint8 name="Color3uint8">${0xFF000000 + p.rgb[0] * 65536 + p.rgb[1] * 256 + p.rgb[2]}</Color3uint8>` +
        `<token name="Material">${p.mat}</token><token name="TopSurface">0</token><token name="BottomSurface">0</token>` +
        (p.shape !== 1 ? `<token name="shape">${p.shape}</token>` : '') + '</Properties>');
    } else if (node.cls === 'StringValue') {
      out.push(head + `<string name="Value">${esc(node.value)}</string></Properties>`);
    } else if (node.cls === 'ModuleScript') {
      out.push(head + `<ProtectedString name="Source"><![CDATA[${node.source}]]></ProtectedString></Properties>`);
    } else {
      out.push(head + '</Properties>');
    }
    if (node.kids) node.kids.forEach(write);
    out.push('</Item>');
  };
  write(root);
  out.push('</roblox>');
  return out.join('\n');
}
