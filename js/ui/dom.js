// Дрібні помічники для DOM: $, іконки, форматування, рядок стану.

export const $ = id => document.getElementById(id);
export const escH = s => String(s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
export const uid = () => Math.random().toString(36).slice(2, 9);
export const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
export const ZCOL = ['#4f8cff', '#e8664f', '#3fb27f', '#b07cf0', '#d6a23a', '#2fb5c9'];
export const LAYERS = ['buildings', 'roads', 'rails', 'water', 'cover', 'spawn'];
export const fmtTime = t => new Date(t).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = t => new Date(t).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function status(msg, kind) { $('status').innerHTML = kind ? `<span class="${kind}">${msg}</span>` : msg; }
