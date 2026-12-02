// Завантаження з Overpass API: черга серверів, тайм-аути, прогрес.

// Overpass: пробуємо сервери по черзі; той, що мовчить, перевантажений або відповів помилкою, — пропускаємо
export const NET = { wait: 100, stall: 45, pause: 30 };
export const NET_STATE = { good: null };   // сервер, що відповів останнім, — з нього й починаємо   // секунди: чекати відповідь, чекати нові дані, пауза перед новим колом
export function pause(sec, signal, tick) {
  return new Promise((res, rej) => {
    let left = sec;
    const step = () => {
      if (signal.aborted) return rej(new Error('завантаження скасовано'));
      if (left <= 0) return res();
      tick(left--);
      setTimeout(step, 1000);
    };
    step();
  });
}
export async function tryServer(url, q, signal, progress, net) {
  const host = new URL(url).host, ctrl = new AbortController(), stop = () => ctrl.abort();
  let timer = 0, why = '';
  const arm = (sec, reason) => { clearTimeout(timer); timer = setTimeout(() => { why = reason; ctrl.abort(); }, sec * 1000); };
  signal.addEventListener('abort', stop);
  try {
    progress({ phase: 'wait', host });
    arm(net.wait, `не відповів за ${net.wait} с`);
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal: ctrl.signal });
    if (!r.ok) return { err: 'HTTP ' + r.status + ({ 429: ' — забагато запитів', 406: ' — запит відхилено', 504: ' — перевантажений' }[r.status] || '') };
    let text;
    if (r.body && r.body.getReader) {   // читаємо частинами, щоб показувати, скільки вже завантажено
      const reader = r.body.getReader(), chunks = [];
      let got = 0, shown = 0;
      for (;;) {
        arm(net.stall, `дані перестали надходити понад ${net.stall} с`);
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (got - shown > 200000) { shown = got; progress({ phase: 'download', host, mb: got / 1048576 }); }
      }
      const buf = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) { buf.set(c, o); o += c.length; }
      text = new TextDecoder().decode(buf);
    } else text = await r.text();
    clearTimeout(timer);
    progress({ phase: 'parse', host });
    const json = JSON.parse(text);
    if (json.remark && /error|timed out|memory/i.test(json.remark)) return { err: json.remark.slice(0, 140) };
    return { ok: true, text, json };
  } catch (e) {
    return { err: signal.aborted ? 'скасовано' : why || e.message };
  } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
}
export async function overpassFetch(q, servers, signal, progress, net) {
  const order = NET_STATE.good && servers.includes(NET_STATE.good) ? [NET_STATE.good, ...servers.filter(s => s !== NET_STATE.good)] : servers;
  let err = 'немає відповіді';
  for (let round = 0; round < 2; round++) {
    if (round) await pause(net.pause, signal, sec => progress({ phase: 'pause', sec, err }));   // усі відмовили — чекаємо й пробуємо ще раз
    for (const url of order) {
      const r = await tryServer(url, q, signal, progress, net);
      if (signal.aborted) throw new Error('завантаження скасовано');
      if (r.ok) { NET_STATE.good = url; return r; }
      err = new URL(url).host + ': ' + r.err;
    }
  }
  throw new Error('сервери Overpass не відповідають (' + err + ')');
}
