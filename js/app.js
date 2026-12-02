// Точка входу: підключає модулі інтерфейсу й запускає застосунок.
// Модулі лише оголошують функції й вішають обробники подій, тому порядок імпорту не важливий.
import { showHome } from './ui/hub.js';
import { renderInspector } from './ui/inspector.js';
import { setInsp, ui } from './ui/panels.js';
import { updateScaleInfo } from './ui/settings.js';
import { renderLists } from './ui/zones.js';
import './ui/data.js';
import './ui/history.js';
import './ui/map.js';
import './ui/plan.js';
import './ui/project.js';
import './ui/search.js';
import './ui/tabs.js';
import './ui/tools.js';
import './ui/viewer3d.js';

setInsp(ui.insp !== undefined ? ui.insp : window.innerWidth >= 1200);
renderLists();
updateScaleInfo();
renderInspector();
showHome();
