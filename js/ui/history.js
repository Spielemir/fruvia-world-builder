// Скасування й повтор (Ctrl+Z / Ctrl+Y).
import { $ } from './dom.js?v=1.4';
import { project } from './project.js?v=1.4';
import { afterChange } from './settings.js?v=1.4';
import { redrawAll, resetSel } from './zones.js?v=1.4';

export let hist = [], hpos = -1;
export const snap = () => JSON.stringify({ zones: project.zones, pins: project.pins });
export function resetHistory() { hist = [snap()]; hpos = 0; updUndo(); }
export function record() {
  const s = snap();
  if (hist[hpos] === s) return;
  hist = hist.slice(0, hpos + 1);
  hist.push(s);
  if (hist.length > 80) hist.shift();
  hpos = hist.length - 1;
  updUndo();
}
export function undo(dir) {
  const np = hpos + dir;
  if (np < 0 || np >= hist.length) return;
  hpos = np;
  const st = JSON.parse(hist[hpos]);
  project.zones = st.zones; project.pins = st.pins;
  resetSel();
  redrawAll();
  afterChange(true);
  updUndo();
}
export function updUndo() { $('btnUndo').disabled = hpos <= 0; $('btnRedo').disabled = hpos >= hist.length - 1; }
$('btnUndo').onclick = () => undo(-1);
$('btnRedo').onclick = () => undo(1);
