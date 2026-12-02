import { boot } from './ui/boot.js?v=2.0';
import { showHome } from './ui/hub.js?v=2.0';
import { showTerms, termsAccepted } from './ui/info.js?v=2.0';
import { renderInspector } from './ui/inspector.js?v=2.0';
import { setInsp, ui } from './ui/panels.js?v=2.0';
import { reliefUi, updateScaleInfo } from './ui/settings.js?v=2.0';
import { renderLists } from './ui/zones.js?v=2.0';
import './ui/data.js?v=2.0';
import './ui/history.js?v=2.0';
import './ui/map.js?v=2.0';
import './ui/plan.js?v=2.0';
import './ui/project.js?v=2.0';
import './ui/search.js?v=2.0';
import './ui/tabs.js?v=2.0';
import './ui/tools.js?v=2.0';
import './ui/viewer3d.js?v=2.0';

setInsp(ui.insp !== undefined ? ui.insp : window.innerWidth >= 1200);
renderLists();
reliefUi();
updateScaleInfo();
renderInspector();
boot(() => {
  showHome();
  if (!termsAccepted()) setTimeout(() => showTerms(true), 500);
});
