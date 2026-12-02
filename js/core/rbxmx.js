// Крок 4–5: Luau-скрипт для Terrain і запис у формат Roblox XML (.rbxmx).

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

// ---------- 5. запис у формат Roblox XML (.rbxmx) ----------
export function toRbxmx(root) {
  let ref = 0;
  const out = ['<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">'];
  const n = v => +(+v).toFixed(3);
  const esc = s => String(s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
  const ROT_UP = [0, -1, 0, 1, 0, 0, 0, 0, 1];   // циліндр віссю вгору
  const write = node => {
    const head = `<Item class="${node.cls}" referent="RBX${ref++}"><Properties><string name="Name">${esc(node.name)}</string>`;
    if (node.cls === 'Part' || node.cls === 'SpawnLocation') {
      const p = node, R = p.up ? ROT_UP : [p.ux, 0, -p.uz, 0, 1, 0, p.uz, 0, p.ux];
      out.push(head + '<bool name="Anchored">true</bool>' +
        (p.nc ? '<bool name="CanCollide">false</bool>' : '') +
        (p.tr ? `<float name="Transparency">${p.tr}</float>` : '') +
        `<CoordinateFrame name="CFrame"><X>${n(p.x)}</X><Y>${n(p.y)}</Y><Z>${n(p.z)}</Z>` +
        `<R00>${n(R[0])}</R00><R01>${n(R[1])}</R01><R02>${n(R[2])}</R02><R10>${n(R[3])}</R10><R11>${n(R[4])}</R11>` +
        `<R12>${n(R[5])}</R12><R20>${n(R[6])}</R20><R21>${n(R[7])}</R21><R22>${n(R[8])}</R22></CoordinateFrame>` +
        `<Vector3 name="size"><X>${n(p.sx)}</X><Y>${n(p.sy)}</Y><Z>${n(p.sz)}</Z></Vector3>` +
        `<Color3uint8 name="Color3uint8">${0xFF000000 + p.rgb[0] * 65536 + p.rgb[1] * 256 + p.rgb[2]}</Color3uint8>` +
        `<token name="Material">${p.mat}</token><token name="TopSurface">0</token><token name="BottomSurface">0</token>` +
        (p.shape !== 1 ? `<token name="shape">${p.shape}</token>` : '') + '</Properties>');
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
