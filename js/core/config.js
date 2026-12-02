// Довідники: категорії будівель, дороги, покриття землі, стилі колій, розбір тегів OSM.

// Fruvia World Builder — планова генерація: земля (вода, ліси, поля), дороги, залізниця
// (колії, рейки, платформи, станції, переїзди) і будинки-куби, пофарбовані за типом.
export const STUDS_PER_M = 1 / 0.28;   // офіційно 1 stud = 28 см
export const MAT = { smooth: 272, concrete: 816, pavement: 836, pebble: 864, grass: 1280, leafy: 1284,
              sand: 1296, mud: 1344, ground: 1360, asphalt: 1376 };   // Enum.Material

// категорії будівель: назва, колір, важлива (не викидати генералізацією)
export const CATS = {
  residential: { name: 'Житлові',          rgb: [163, 162, 165], important: false },
  shop:        { name: 'Магазини, бізнес', rgb: [245, 205, 48],  important: false },
  police:      { name: 'Поліція',          rgb: [13, 105, 172],  important: true },
  medical:     { name: 'Медицина',         rgb: [242, 243, 243], important: true },
  fire:        { name: 'Пожежна',          rgb: [196, 40, 28],   important: true },
  education:   { name: 'Освіта',           rgb: [218, 133, 65],  important: true },
  government:  { name: 'Адмінбудівлі',     rgb: [107, 50, 124],  important: true },
  religious:   { name: 'Храми',            rgb: [215, 197, 154], important: true },
  transport:   { name: 'Вокзали, транспорт', rgb: [64, 132, 150], important: true },
  industrial:  { name: 'Промзона, склади', rgb: [124, 92, 70],   important: false },
  garage:      { name: 'Гаражі, сараї',    rgb: [99, 95, 98],    important: false },
  other:       { name: 'Інше',             rgb: [205, 205, 205], important: false },
};
export const AMENITY_CAT = {
  police: 'police', hospital: 'medical', clinic: 'medical', doctors: 'medical', dentist: 'medical', pharmacy: 'medical',
  fire_station: 'fire', school: 'education', kindergarten: 'education', college: 'education', university: 'education',
  townhall: 'government', courthouse: 'government', post_office: 'government', place_of_worship: 'religious',
  restaurant: 'shop', cafe: 'shop', fast_food: 'shop', bank: 'shop', bar: 'shop', pub: 'shop',
  marketplace: 'shop', fuel: 'shop', cinema: 'shop', theatre: 'shop', bus_station: 'transport',
};
export const BUILDING_CAT = {
  apartments: 'residential', residential: 'residential', house: 'residential', detached: 'residential',
  semidetached_house: 'residential', terrace: 'residential', dormitory: 'residential', bungalow: 'residential',
  commercial: 'shop', retail: 'shop', supermarket: 'shop', kiosk: 'shop', office: 'shop', hotel: 'shop',
  government: 'government', public: 'government', civic: 'government',
  church: 'religious', chapel: 'religious', cathedral: 'religious', mosque: 'religious', synagogue: 'religious', temple: 'religious',
  industrial: 'industrial', warehouse: 'industrial', factory: 'industrial', manufacture: 'industrial', hangar: 'industrial',
  farm_auxiliary: 'industrial', barn: 'industrial', cowshed: 'industrial',
  garage: 'garage', garages: 'garage', shed: 'garage', carport: 'garage', hut: 'garage',
  hospital: 'medical', school: 'education', kindergarten: 'education', university: 'education', college: 'education',
  fire_station: 'fire', train_station: 'transport', transportation: 'transport',
};
export const LANDUSE_CAT = { residential: 'residential', commercial: 'shop', retail: 'shop', industrial: 'industrial', railway: 'transport' };
export const DEF_LEVELS = { residential: 4, shop: 2, police: 3, medical: 4, fire: 2, education: 3, government: 3,
                     religious: 2, transport: 2, industrial: 2, garage: 1, other: 2 };

// дороги: [смуг за замовчуванням, тип]
export const ROAD = {
  motorway: [4, 'major'], trunk: [4, 'major'], primary: [2, 'major'], secondary: [2, 'major'], tertiary: [2, 'major'],
  motorway_link: [1, 'major'], trunk_link: [1, 'major'], primary_link: [1, 'major'], secondary_link: [1, 'major'],
  tertiary_link: [1, 'major'], unclassified: [2, 'minor'], residential: [2, 'minor'], living_street: [2, 'minor'],
  road: [2, 'minor'], service: [1, 'service'], track: [1, 'track'],
  pedestrian: [2, 'path'], footway: [1, 'path'], path: [1, 'path'], cycleway: [1, 'path'], steps: [1, 'path'], bridleway: [1, 'path'],
};
// дороги, які лишаються між зонами (з'єднують села й міста)
export const CONNECTOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);
export const UNPAVED = /^(unpaved|dirt|earth|ground|gravel|fine_gravel|compacted|grass|sand|mud|pebblestone|woodchips)$/;

// залізниця: тип колії за тегами OSM
export function railKind(t) {
  const r = t.railway;
  if (r === 'rail') return t.service ? 'service' : 'main';   // service = siding / yard / spur / crossover
  if (r === 'tram') return 'tram';
  if (/^(light_rail|subway|narrow_gauge|monorail|funicular|preserved)$/.test(r || '')) return 'light';
  if (r === 'disused' || r === 'abandoned') return 'disused';
  return null;
}
export const RAIL_STYLE = {
  main:    { name: 'Магістральні колії', rgb: [98, 92, 86] },
  service: { name: 'Службові колії',     rgb: [122, 112, 100] },
  light:   { name: 'Легкі й вузькоколійні', rgb: [92, 98, 112] },
  tram:    { name: 'Трамвай',            rgb: [150, 150, 158] },
  disused: { name: 'Покинуті колії',     rgb: [126, 120, 96] },
};

// покриття землі: код → [назва, колір, матеріал Terrain, матеріал Part]
export const COVER = [
  null,
  ['Трава',    [106, 127, 63],  'Grass',      MAT.grass],
  ['Ліс',      [62, 96, 48],    'LeafyGrass', MAT.leafy],
  ['Поле',     [140, 115, 80],  'Ground',     MAT.ground],
  ['Пісок',    [214, 196, 140], 'Sand',       MAT.sand],
  ['Парковка', [72, 74, 78],    'Asphalt',    MAT.asphalt],
  ['Площа',    [170, 166, 158], 'Pavement',   MAT.pavement],
  ['Вода',     [52, 110, 170],  'Water',      MAT.smooth],
  ['Болото',   [86, 92, 60],    'Mud',        MAT.mud],
  ['Промзона', [130, 130, 128], 'Concrete',   MAT.concrete],
  ['Парк',     [96, 140, 70],   'Grass',      MAT.grass],
];
export const COVER_ORDER = [1, 3, 9, 10, 2, 4, 8, 6, 5, 7];   // хто кого перекриває (вода — остання)
export const WATER_W = { river: 14, canal: 9, stream: 3, ditch: 1.5, drain: 1.5 };   // ширина в метрах

export function tagCat(t) {
  if (AMENITY_CAT[t.amenity]) return AMENITY_CAT[t.amenity];
  if (t.railway === 'station' || t.public_transport === 'station') return 'transport';
  if (t.office === 'government' || t.government) return 'government';
  if (t.shop || t.office) return 'shop';
  return null;
}

export function levels(t, cat, area) {   // поверхи: з тегів, а якщо нема — з типу й площі
  let l = parseFloat(t['building:levels']);
  if (!(l > 0)) l = parseFloat(t.height) / 3;
  if (!(l > 0)) {
    const byTag = { house: 1, detached: 1, bungalow: 1, semidetached_house: 2, terrace: 2, apartments: 5, dormitory: 5 }[t.building];
    if (byTag) l = byTag;
    else if (cat === 'residential') l = area < 250 ? 1 : area < 700 ? 2 : 5;
    else l = DEF_LEVELS[cat];
  }
  return Math.min(Math.max(Math.round(l), 1), 120);
}

export function coverCode(t) {
  const lu = t.landuse, le = t.leisure, na = t.natural;
  if (na === 'water' || lu === 'reservoir' || lu === 'basin' || t.waterway === 'riverbank' || t.waterway === 'dock') return 7;
  if (na === 'wetland') return 8;
  if (lu === 'forest' || na === 'wood') return 2;
  if (na === 'sand' || na === 'beach' || lu === 'quarry') return 4;
  if (t.amenity === 'parking' || lu === 'garages') return 5;
  if (t.highway === 'pedestrian' || t.place === 'square' || t.amenity === 'marketplace') return 6;
  if (['park', 'garden', 'playground', 'dog_park'].includes(le) || ['cemetery', 'orchard', 'village_green', 'recreation_ground'].includes(lu) || na === 'scrub') return 10;
  if (['farmland', 'farmyard', 'construction', 'brownfield', 'allotments', 'greenhouse_horticulture'].includes(lu)) return 3;
  if (lu === 'industrial' || lu === 'railway') return 9;
  if (lu === 'meadow' || lu === 'grass' || na === 'grassland' || na === 'heath' || le === 'pitch') return 1;
  return 0;
}

export function hasWalk(t, kind, mode) {   // чи є тротуар
  if (kind !== 'major' && kind !== 'minor') return false;
  if (mode === 'yes') return true;
  if (mode === 'no') return false;
  const sw = t.sidewalk || '';
  if (/^(both|left|right|yes)$/.test(sw) || t['sidewalk:both'] === 'yes' || t['sidewalk:left'] === 'yes' || t['sidewalk:right'] === 'yes') return true;
  if (/^(no|none|separate)$/.test(sw)) return false;
  return kind === 'major' && !/^(motorway|trunk)/.test(t.highway);
}
