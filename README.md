<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo.png">
  <img src="docs/logo-dark.png" alt="Fruvia World Builder" width="260">
</picture>

Справжнє місто чи залізниця з OpenStreetMap, готові для Roblox Studio.

![Версія](https://img.shields.io/badge/%D0%B2%D0%B5%D1%80%D1%81%D1%96%D1%8F-2.0_%D0%B0%D0%BB%D1%8C%D1%84%D0%B0-e3893b?style=flat-square)
![Ліцензія](https://img.shields.io/badge/%D0%BB%D1%96%D1%86%D0%B5%D0%BD%D0%B7%D1%96%D1%8F-MIT-46515a?style=flat-square)
![Дані](https://img.shields.io/badge/%D0%B4%D0%B0%D0%BD%D1%96-OpenStreetMap-46515a?style=flat-square)
![Встановлення](https://img.shields.io/badge/%D0%B2%D1%81%D1%82%D0%B0%D0%BD%D0%BE%D0%B2%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F-%D0%BD%D0%B5_%D0%BF%D0%BE%D1%82%D1%80%D1%96%D0%B1%D0%BD%D0%B5-46515a?style=flat-square)

</div>

![Головний екран](docs/screenshot.png)

Виділяєте на карті потрібні ділянки й отримуєте файл `.rbxmx` з дорогами, коліями, водою, лісами, рельєфом і будинками-кубами, пофарбованими за типом. Деталізації немає навмисно: це основа для RP-проєкту, яку далі добудовують руками.

## Можливості

<table>
<tr>
<td width="50%" valign="top"><img src="docs/icons/relief.svg" width="28" align="left">&nbsp;<b>Рельєф</b><br>Справжні висоти в Terrain. Дороги йдуть рівним ухилом, будинки стоять на майданчиках, вода лежить у руслах.</td>
<td width="50%" valign="top"><img src="docs/icons/rail.svg" width="28" align="left">&nbsp;<b>Залізниця</b><br>Колії, рейки, платформи, станції й переїзди. Зони складаються ланцюжком, і колія йде без розривів.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/zones.svg" width="28" align="left">&nbsp;<b>Кілька зон</b><br>Рамки й контури будь-де на карті складаються в одну суцільну мапу, а дороги на стиках з'єднуються.</td>
<td valign="top"><img src="docs/icons/buildings.svg" width="28" align="left">&nbsp;<b>Забудова за типами</b><br>Житло, магазини, поліція, лікарні, школи, вокзали — кожен тип своїм кольором, висота за поверховістю.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/export.svg" width="28" align="left">&nbsp;<b>Будь-який масштаб</b><br>1:1, стиснення або автопідбір під заданий розмір. Дрібниці на стиснутій мапі відсіюються самі.</td>
<td valign="top"><img src="docs/icons/cache.svg" width="28" align="left">&nbsp;<b>Кеш</b><br>Дані кожної зони зберігаються в браузері, тож повторне відкриття миттєве, а нова зона докачується окремо.</td>
</tr>
</table>

## Запуск

Потрібен будь-який локальний сервер: сторінку, відкриту просто як файл, браузер не запустить.

```bash
git clone https://github.com/<акаунт>/fruvia-world-builder.git
cd fruvia-world-builder
python3 -m http.server 8000
```

Далі відкрийте <http://localhost:8000>. Онлайн-версія працює через GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**.

## Від карти до Studio

1. Знайдіть місто й виділіть ділянки: рамка <kbd>R</kbd>, контур <kbd>P</kbd>, шпилька <kbd>M</kbd> для обов'язкових об'єктів.
2. **Зібрати** <kbd>B</kbd>, перевірити результат на плані й у 3D, потім **Експорт**.
3. У Studio: Workspace → ПКМ → **Insert from File…**
4. View → **Command Bar** і команда з панелі «Результат»:

   ```lua
   require(workspace["Назва проєкту"].TerrainBuilder)()
   ```

Великий рельєф будується хвилину-дві, прогрес видно в Output. Усі гарячі клавіші показує <kbd>?</kbd>.

## Структура

```
index.html    розмітка
css/          стилі
js/core/      генерація: дані OSM → компонування → рельєф → деталі → .rbxmx
js/engine/    фоновий потік: Overpass, висоти, кеш, експорт
js/ui/        інтерфейс
assets/       логотип
```

Збирати нічого не треба: це звичайні ES-модулі без залежностей, крім Leaflet і three.js з CDN.

## Дані й ліцензія

Код поширюється за ліцензією [MIT](LICENSE). Назва й логотип Fruvia до неї не входять.

Дані карти © [учасники OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL. Якщо публікуєте гру з такою мапою, додайте в опис «Map data © OpenStreetMap contributors»; в експортованій моделі цей рядок уже є. Висоти взято з [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, AWS Open Data).

Проєкт не пов'язаний з Roblox Corporation.
