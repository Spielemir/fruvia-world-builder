// Фоновий потік: завантаження OSM, компіляція світу й експорт (команди — у engine.js).
// Проміжний стан (прогрес завантаження) надсилаємо окремими повідомленнями { id, progress }.
import { engineHandle } from './engine.js?v=1.5';

self.onmessage = async e => {
  const m = e.data;
  let r;
  try { r = await engineHandle(m, p => self.postMessage({ id: m.id, progress: p })); }
  catch (err) { r = { msg: { error: (err && err.message) || String(err) } }; }
  r.msg.id = m.id;
  self.postMessage(r.msg, r.transfer || []);
};
