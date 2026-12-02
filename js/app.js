// Точка входу: підключає модулі інтерфейсу й запускає застосунок.
// Модулі лише оголошують функції й вішають обробники подій, тому порядок імпорту не важливий.
import { showHome } from './ui/hub.js?v=1.4';
import { renderInspector } from './ui/inspector.js?v=1.4';
import { setInsp, ui } from './ui/panels.js?v=1.4';
import { updateScaleInfo } from './ui/settings.js?v=1.4';
import { renderLists } from './ui/zones.js?v=1.4';
import './ui/data.js?v=1.4';
import './ui/history.js?v=1.4';
import './ui/map.js?v=1.4';
import './ui/plan.js?v=1.4';
import './ui/project.js?v=1.4';
import './ui/search.js?v=1.4';
import './ui/tabs.js?v=1.4';
import './ui/tools.js?v=1.4';
import './ui/viewer3d.js?v=1.4';

setInsp(ui.insp !== undefined ? ui.insp : window.innerWidth >= 1200);
renderLists();
updateScaleInfo();
renderInspector();
showHome();
