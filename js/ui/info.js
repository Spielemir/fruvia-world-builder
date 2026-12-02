import { IDB } from '../engine/cache.js?v=2.0';
import { cleanCache, storageMB } from './boot.js?v=2.0';
import { $, confirmBox, modal, toast } from './dom.js?v=2.0';

export const VERSION = '2.0 (альфа)';
const TERMS_V = 1;

const LEGAL = `
  <p>Fruvia World Builder робить ігрові мапи з відкритих даних. Це незалежний безкоштовний проєкт: Roblox Corporation його не створювала
  й не схвалювала. Roblox і Roblox Studio належать Roblox Corporation.</p>
  <ul>
    <li><b>Дані карти</b> взято з OpenStreetMap за ліцензією ODbL. Якщо публікуєте гру з такою мапою, додайте в опис рядок
      «Map data © OpenStreetMap contributors». У кожній експортованій моделі він уже є (об'єкт Attribution).</li>
    <li><b>Висоти</b> взято з Terrain Tiles (Mapzen, AWS Open Data): SRTM, 3DEP, GMTED, ETOPO1 та інші джерела.</li>
    <li><b>Сервери</b> Overpass, Nominatim і підкладок публічні та мають ліміти. Не виділяйте зон більших, ніж потрібно.</li>
    <li><b>Точність</b> не гарантована: у даних бувають прогалини й застарілі об'єкти. Для навігації мапи не годяться.</li>
    <li><b>За гру</b>, яку ви публікуєте в Roblox, відповідаєте ви. Дотримуйтесь правил спільноти Roblox і законів своєї країни.</li>
    <li><b>Це альфа-версія.</b> Проєкти зберігаються тільки в цьому браузері, тож робіть копії кнопкою «Зберегти .json».</li>
  </ul>`;

const CREDITS = `
  <ul class="small">
    <li>Leaflet (BSD-2-Clause), three.js (MIT), шрифт IBM Plex (OFL)</li>
    <li>Підкладки: OpenStreetMap contributors; Stadia Maps, OpenMapTiles; Esri World Imagery, World Hillshade; OpenTopoMap (CC-BY-SA)</li>
    <li>Пошук: Nominatim (OSM Foundation), Photon (komoot)</li>
    <li>Дані: Overpass API (overpass-api.de, private.coffee, osm.jp), Terrain Tiles (AWS Open Data)</li>
  </ul>`;

export function showTerms(first) {
  return modal({
    title: first ? 'Кілька слів перед початком' : 'Умови й ліцензії', wide: true, dismiss: !first,
    html: LEGAL + (first ? '<label class="check"><input type="checkbox" id="tAgree">Прочитав(ла), погоджуюсь</label>' : CREDITS),
    buttons: [{ label: first ? 'Почати' : 'Закрити', value: true, primary: true }],
    onOpen: card => {
      if (!first) return;
      const b = card.querySelector('button.primary'), c = card.querySelector('#tAgree');
      b.disabled = true;
      c.onchange = () => { b.disabled = !c.checked; };
    },
  }).then(v => { if (first && v) localStorage.setItem('fwb_terms', String(TERMS_V)); });
}
export const termsAccepted = () => +localStorage.getItem('fwb_terms') >= TERMS_V;

export async function showAbout() {
  const mb = await storageMB();
  const v = await modal({
    title: 'Про програму', wide: true,
    html: `<img class="mlogo" src="assets/logo.png" alt="">
      <p style="text-align:center">Версія ${VERSION}</p>
      <p>Кеш браузера займає <b>${mb !== null ? mb.toFixed(1) + ' МБ' : 'невідомо скільки'}</b>. Там лежать дані OSM, висоти й зібрані мапи,
      тому проєкти відкриваються одразу. Застарілі записи прибираються під час запуску.</p>` + CREDITS,
    buttons: [{ label: 'Умови й ліцензії', value: 'terms' }, { label: 'Очистити кеш', value: 'clear' }, { label: 'Закрити', value: true, primary: true }],
  });
  if (v === 'terms') showTerms(false);
  if (v === 'clear' && await confirmBox('Очистити кеш?', 'Проєкти залишаться. Дані OSM, висоти й зібрані мапи завантажаться знову, коли знадобляться.', 'Очистити', true)) {
    await Promise.all(['osm', 'dem', 'world'].map(s => IDB.clear(s)));
    await cleanCache();
    toast('Кеш очищено', 'ok');
  }
}

const K = (k, t) => `<tr><td>${k}</td><td>${t}</td></tr>`;
export function showHelp() {
  return modal({
    title: 'Як це працює', wide: true,
    html: `<ul>
        <li>Знайдіть місто в пошуку й виділіть ділянки рамкою (<kbd>R</kbd>) або контуром (<kbd>P</kbd>). Шпилькою (<kbd>M</kbd>) позначте те, що обов'язково має бути на мапі.</li>
        <li>Зліва налаштуйте масштаб, рельєф і шари. Для залізниці виберіть пресет «Залізниця»: зони стануть ланцюжком 1, 2, 3.</li>
        <li>Натисніть <b>Зібрати</b> (<kbd>B</kbd>), перегляньте результат на «Плані» й у «3D», потім <b>Експорт</b>.</li>
        <li>У Studio: Workspace → ПКМ → Insert from File, далі команда з панелі «Результат» у Command Bar.</li>
      </ul>
      <table class="keys">
        ${K('<kbd>R</kbd> <kbd>P</kbd> <kbd>M</kbd>', 'рамка, контур, шпилька')}
        ${K('<kbd>Esc</kbd>', 'скасувати, зняти вибір')}
        ${K('<kbd>Delete</kbd>', 'видалити вибрану зону')}
        ${K('<kbd>B</kbd>', 'зібрати мапу')}
        ${K('<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>', 'карта, план, 3D')}
        ${K('<kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Y</kbd>', 'скасувати / повторити')}
        ${K('<kbd>Ctrl</kbd>+<kbd>S</kbd>', 'зберегти проєкт у .json')}
        ${K('<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <kbd>Q</kbd> <kbd>E</kbd>', 'політ у 3D (<kbd>Shift</kbd> швидше, <kbd>F</kbd> уся мапа)')}
        ${K('<kbd>?</kbd>', 'ця довідка')}
      </table>`,
  });
}

$('hAbout').onclick = showAbout;
$('hHelp').onclick = showHelp;
$('btnHelp').onclick = showHelp;
$('hLegal').onclick = e => { e.preventDefault(); showTerms(false); };
document.addEventListener('keydown', e => {
  if (e.key === '?' && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && $('modal').hidden) { e.preventDefault(); showHelp(); }
});
