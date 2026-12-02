
export const $ = id => document.getElementById(id);
export const escH = s => String(s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
export const uid = () => Math.random().toString(36).slice(2, 9);
export const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
export const ZCOL = ['#e3893b', '#4d8fc4', '#7aa865', '#c46aa8', '#d9c441', '#5bb8b0'];
export const LAYERS = ['buildings', 'roads', 'rails', 'water', 'cover', 'spawn'];
export const fmtTime = t => new Date(t).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = t => new Date(t).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function status(msg, kind) {
  $('status').innerHTML = kind ? `<span class="${kind}">${msg}</span>` : msg;
  if (kind === 'err' || kind === 'warn') toast(msg, kind);
}

export function toast(html, kind = 'info', ms = kind === 'err' ? 6000 : 4000) {
  const box = $('toasts');
  for (const t of box.children) if (t.dataset.msg === html) return;
  const el = document.createElement('div');
  el.dataset.msg = html;
  el.className = 'toast ' + kind;
  el.innerHTML = `<i></i><div>${html}</div>`;
  el.onclick = () => close();
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); };
  setTimeout(close, ms);
}

export function modal({ title, html, buttons = [{ label: 'Закрити', value: true, primary: true }], wide = false, dismiss = true, onOpen }) {
  return new Promise(res => {
    const root = $('modal');
    root.innerHTML = `<div class="mcard${wide ? ' wide' : ''}" role="dialog" aria-modal="true">
      <div class="mhead"><b>${title}</b>${dismiss ? `<button class="ghost icon" data-v="__x" title="Закрити">${icon('x')}</button>` : ''}</div>
      <div class="mbody">${html}</div>
      <div class="mfoot">${buttons.map((b, i) => `<button data-i="${i}" class="${b.primary ? 'primary' : ''}${b.danger ? ' danger' : ''}">${b.label}</button>`).join('')}</div></div>`;
    root.hidden = false;
    requestAnimationFrame(() => root.classList.add('in'));
    const done = v => {
      root.classList.remove('in');
      document.removeEventListener('keydown', key, true);
      setTimeout(() => { root.hidden = true; root.innerHTML = ''; }, 180);
      res(v);
    };
    const key = e => {
      if (e.key === 'Escape' && dismiss) { e.stopPropagation(); done(undefined); }
      if (e.key === 'Enter' && e.target.tagName !== 'INPUT') { const p = buttons.findIndex(b => b.primary); const el = root.querySelector(`[data-i="${p}"]`); if (el && !el.disabled) { e.preventDefault(); el.click(); } }
    };
    document.addEventListener('keydown', key, true);
    root.onclick = e => {
      if (e.target === root && dismiss) return done(undefined);
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.v === '__x') return done(undefined);
      if (b.dataset.i !== undefined) done(buttons[+b.dataset.i].value);
    };
    if (onOpen) onOpen(root.querySelector('.mcard'));
    const p = root.querySelector('button.primary');
    if (p) setTimeout(() => p.focus(), 30);
  });
}
export const confirmBox = (title, html, ok = 'Так', danger = false) =>
  modal({ title, html, buttons: [{ label: 'Скасувати', value: false }, { label: ok, value: true, primary: true, danger }] }).then(v => !!v);
