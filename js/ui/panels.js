// Розгортні розділи лівої панелі й панель результату.
import { $ } from './dom.js?v=1.5';
import { map } from './map.js?v=1.5';
import { cv, paint, resizeCanvas } from './plan.js?v=1.5';

export const ui = (() => { try { return JSON.parse(localStorage.getItem('fwb_ui') || '{}'); } catch (e) { return {}; } })();
export const saveUi = () => { try { localStorage.setItem('fwb_ui', JSON.stringify(ui)); } catch (e) { } };
export function openSec(name, open) {
  const s = document.querySelector(`.sec[data-sec="${name}"]`);
  if (!s) return;
  s.classList.toggle('open', open);
  (ui.sec = ui.sec || {})[name] = open;
  saveUi();
}
document.querySelectorAll('.sec').forEach(s => {
  if (ui.sec && s.dataset.sec in ui.sec) s.classList.toggle('open', ui.sec[s.dataset.sec]);
  s.querySelector('.sec-h').onclick = () => openSec(s.dataset.sec, !s.classList.contains('open'));
});
export function setInsp(on) {
  $('app').classList.toggle('no-insp', !on);
  $('btnInsp').classList.toggle('on', on);
  ui.insp = on; saveUi();
  setTimeout(() => { map.invalidateSize(); if (cv.style.display === 'block') { resizeCanvas(); paint(); } }, 0);
}
$('btnInsp').onclick = () => setInsp($('app').classList.contains('no-insp'));
