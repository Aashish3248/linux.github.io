import '@xterm/xterm/css/xterm.css';
import './style.css';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import * as V from './vfs';
import { run, env, history, hooks, P, cmdNames } from './shell';

const HOME = '/home/mint', TRASH = HOME + '/.trash';
const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const h = (t: string, c = '', x = '') => { const e = document.createElement(t); e.className = c; e.innerHTML = x; return e; };
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const ent = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' } as any)[c]);
const hlight = (s: string) => ent(s).replace(/(#.*$|\/\/.*$)|("[^"\n]*"|'[^'\n]*')|\b(function|const|let|var|if|else|for|while|return|import|from|def|class|fi|then|do|done|in)\b|\b(\d+)\b/gm, (m, c, st, k) => `<i class="${c ? 'c' : st ? 's' : k ? 'k' : 'n'}">${m}</i>`);
const md = (s: string) => esc(s).replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h1>$1</h1>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n\n/g, '<br><br>');

document.getElementById('app')!.innerHTML = `<div id="desk"></div><div id="panel"><button id="mb">🌿 Menu</button><div id="wl"></div><div id="wsw"></div><div id="tray"><button id="tnet" title="Network">🌐</button><button id="tvol" title="Volume">🔊</button><button id="tbat" title="Battery API unavailable in this browser">🔋</button><button id="tclip" title="Clipboard">📋</button><button id="tbell" title="Notifications">🔔</button><button id="clk"></button></div></div>
<div id="menu" hidden><input id="q" placeholder="Search applications…"><div class="mb"><div class="cats"></div><div class="list"></div></div><div class="pw"><button data-p="lock">🔒 Lock</button><button data-p="reload">⟳ Restart</button><button data-p="off">⏻ Shut down</button></div></div><div id="pop" hidden></div><div id="toasts"></div>`;

// ---------- settings ----------
const S: any = { theme: 'dark', ac: '#86be43', wp: '0', pos: 'bottom', op: 0.95, tfs: 14, cur: 'block', ...JSON.parse(localStorage.getItem('mint') || '{}') };
const WP = ['linear-gradient(135deg,#1b3a1b,#2f6f2f 50%,#86be43)', 'linear-gradient(135deg,#0f2027,#203a43,#2c5364)', 'linear-gradient(160deg,#2b1055,#7597de)', 'radial-gradient(circle at 30% 20%,#699f2c,#1e1e1e 70%)'];
function applyS() {
  const r = document.documentElement; r.dataset.theme = S.theme; r.style.setProperty('--ac', S.ac); r.style.setProperty('--po', S.op);
  document.body.classList.toggle('top', S.pos === 'top');
  const c = V.fs[HOME + '/.config/wallpaper'];
  $('#desk').style.background = S.wp === 'custom' && c ? `center/cover url(${c.c})` : WP[+S.wp] || WP[0];
}
const setS = (k: string, v: any) => { S[k] = v; localStorage.setItem('mint', JSON.stringify(S)); applyS(); };

// ---------- notifications & popovers ----------
const notes: string[] = [];
const notify = (m: string) => { notes.unshift(`${new Date().toLocaleTimeString()} — ${m}`); const t = h('div', 'toast', esc(m)); $('#toasts').append(t); setTimeout(() => t.remove(), 3500); };
const pop = $('#pop');
const closePop = () => { pop.hidden = true; $('#menu').hidden = true; };
function showPop(k: string, html: string, setup?: (p: HTMLElement) => void) { if (!pop.hidden && pop.dataset.k === k) return closePop(); $('#menu').hidden = true; pop.dataset.k = k; pop.innerHTML = html; pop.hidden = false; setup?.(pop); }
document.addEventListener('pointerdown', e => { if (!(e.target as Element).closest('#pop,#menu,#panel')) closePop(); });

// ---------- drag helper ----------
function drag(el: HTMLElement, start: () => number[], move: (s: number[], dx: number, dy: number, e: PointerEvent) => void, end?: (e: PointerEvent) => void) {
  el.addEventListener('pointerdown', (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault(); const s = start(), x = e.clientX, y = e.clientY; document.body.classList.add('dragging');
    const mv = (m: PointerEvent) => move(s, m.clientX - x, m.clientY - y, m);
    const up = (u: PointerEvent) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.classList.remove('dragging'); end?.(u); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}

// ---------- window manager ----------
type Win = { id: number; app: string; el: HTMLElement; btn: HTMLElement; min: boolean; ws: number; api?: any; close: (() => void)[] };
type App = { name: string; icon: string; cat: string; w: number; h: number; open: (b: HTMLElement, w: Win, arg?: string) => any };
const apps: Record<string, App> = {};
const wins = new Map<number, Win>(); let z = 10, pid = 100, act = 0, ws = 0;
$('#wsw').innerHTML = [0, 1, 2].map(i => `<button data-w="${i}" title="Workspace ${i + 1}">${i + 1}</button>`).join('');
$('#wsw').onclick = e => { const b = (e.target as HTMLElement).closest('[data-w]') as HTMLElement; if (!b) return; ws = +b.dataset.w!; if (wins.get(act)?.ws !== ws) act = 0; refresh(); };
function refresh() {
  wins.forEach(w => { w.el.classList.toggle('act', w.id === act); w.el.style.display = w.min || w.ws !== ws ? 'none' : ''; w.btn.hidden = w.ws !== ws; w.btn.classList.toggle('on', w.id === act); w.btn.classList.toggle('mn', w.min); });
  $('#wsw').querySelectorAll('button').forEach((x, i) => x.classList.toggle('on', i === ws));
}
function focus(id: number) { const w = wins.get(id); if (!w) return; w.min = false; act = id; w.el.style.zIndex = String(++z); refresh(); }
function minimize(w: Win) { w.min = true; if (act === w.id) act = 0; refresh(); }
function closeWin(w: Win) { w.close.forEach(f => f()); w.el.remove(); w.btn.remove(); wins.delete(w.id); if (act === w.id) act = 0; refresh(); }
const cycle = () => { const o = [...wins.values()].filter(w => w.ws === ws).sort((a, b) => +a.el.style.zIndex - +b.el.style.zIndex); if (o.length > 1) focus(o[0].id); };
function openApp(id: string, arg?: string) {
  const a = apps[id];
  const ex = arg && [...wins.values()].find(w => w.app === id && w.api?.open);
  if (ex) { ex.api.open(arg); ex.ws = ws; focus(ex.id); return ex; }
  const w: Win = { id: ++pid, app: id, el: h('div', 'win'), btn: h('button', 'tk', `${a.icon} ${a.name}`), min: false, ws, close: [] };
  const n = wins.size % 8;
  w.el.style.cssText = `left:${90 + n * 28}px;top:${40 + n * 26}px;width:${Math.min(a.w, innerWidth - 20)}px;height:${Math.min(a.h, innerHeight - 70)}px`;
  w.el.innerHTML = `<div class="tb"><b>${a.icon} ${a.name}</b><span><button data-a="min" title="Minimize">–</button><button data-a="max" title="Maximize">▢</button><button data-a="x" title="Close">✕</button></span></div><div class="bd"></div><i class="rz"></i>`;
  const body = $('.bd', w.el), tb = $('.tb', w.el);
  w.el.addEventListener('pointerdown', () => focus(w.id));
  tb.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-a]') as HTMLElement; if (!b) return; const a = b.dataset.a; if (a === 'min') minimize(w); else if (a === 'max') w.el.classList.toggle('max'); else closeWin(w); });
  tb.addEventListener('dblclick', e => { if (!(e.target as HTMLElement).closest('button')) w.el.classList.toggle('max'); });
  drag(tb, () => [w.el.offsetLeft, w.el.offsetTop], (s, dx, dy) => { w.el.classList.remove('max', 'sl', 'sr'); w.el.style.left = s[0] + dx + 'px'; w.el.style.top = Math.max(0, s[1] + dy) + 'px'; }, e => { if (e.clientY < 6) w.el.classList.add('max'); else if (e.clientX < 6) w.el.classList.add('sl'); else if (e.clientX > innerWidth - 6) w.el.classList.add('sr'); });
  drag($('.rz', w.el), () => [w.el.offsetWidth, w.el.offsetHeight], (s, dx, dy) => { w.el.style.width = Math.max(280, s[0] + dx) + 'px'; w.el.style.height = Math.max(180, s[1] + dy) + 'px'; });
  w.btn.onclick = () => (w.min || act !== w.id ? focus(w.id) : minimize(w));
  $('#wl').append(w.btn); $('#desk').append(w.el); wins.set(w.id, w);
  w.api = a.open(body, w, arg); focus(w.id); return w;
}
hooks.procs = () => [...wins.values()].map(w => ({ pid: w.id, name: apps[w.app].name }));
hooks.kill = p => { const w = wins.get(p); if (w) closeWin(w); return !!w; };
hooks.open = (a, p) => { const m: any = { term: 'term', files: 'files', nemo: 'files', edit: 'edit', mon: 'mon', settings: 'settings', web: 'web' }; if (!m[a]) throw new Error('open: use one of term files edit mon settings web'); openApp(m[a], a === 'term' ? undefined : p ? P(p) : undefined); };

// ---------- Mint menu ----------
const CATS = ['All', 'Accessories', 'Internet', 'System', 'Preferences']; let mcat = 'All';
const mdraw = () => {
  const q = $<HTMLInputElement>('#q').value.toLowerCase();
  $('.cats').innerHTML = CATS.map(c => `<button class="${c === mcat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('');
  $('.list').innerHTML = Object.entries(apps).filter(([, a]) => (mcat === 'All' || a.cat === mcat) && a.name.toLowerCase().includes(q)).map(([k, a]) => `<button data-k="${k}">${a.icon} ${a.name}</button>`).join('') || '<i>No matching applications</i>';
};
function menu() { const m = $('#menu'), was = !m.hidden; closePop(); if (was) return; m.hidden = false; $<HTMLInputElement>('#q').value = ''; mdraw(); $('#q').focus(); }
const power = (p: string) => {
  if (p === 'reload') return location.reload();
  const o = h('div', 'ov', p === 'lock' ? '<div>🔒<br>Locked — click to unlock<br><small>(no password in this demo)</small></div>' : '<div>⏻<br>Powered off — click to boot</div>');
  o.onclick = () => (p === 'off' ? location.reload() : o.remove()); document.body.append(o);
};
$('#mb').onclick = menu;
$('#menu').addEventListener('click', e => { const t = e.target as HTMLElement, c = t.closest('[data-c]') as HTMLElement, k = t.closest('[data-k]') as HTMLElement, p = t.closest('[data-p]') as HTMLElement; if (c) { mcat = c.dataset.c!; mdraw(); } else if (k) { closePop(); openApp(k.dataset.k!); } else if (p) { closePop(); power(p.dataset.p!); } });
$('#q').addEventListener('input', mdraw);
$('#q').addEventListener('keydown', (e: any) => { if (e.key === 'Enter') ($('.list button') as HTMLElement)?.click(); });

// ---------- tray ----------
let vol = 60, mute = false, actx: AudioContext;
const beep = () => { if (mute) return; actx ??= new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(); g.gain.value = vol / 300; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.12); };
const vicon = () => ($('#tvol').textContent = mute || !vol ? '🔇' : '🔊');
$('#tvol').onclick = () => showPop('vol', `<b>Volume</b><input type="range" id="vr" min="0" max="100" value="${vol}"><label><input type="checkbox" id="mu" ${mute ? 'checked' : ''}> Mute</label>`, p => { $<HTMLInputElement>('#vr', p).oninput = e => { vol = +(e.target as HTMLInputElement).value; vicon(); }; $('#vr', p).onchange = beep; $('#mu', p).onchange = e => { mute = (e.target as HTMLInputElement).checked; vicon(); }; });
const net = () => ($('#tnet').textContent = navigator.onLine ? '🌐' : '⛔');
addEventListener('online', net); addEventListener('offline', net);
$('#tnet').onclick = () => showPop('net', `<b>Network</b>${navigator.onLine ? 'Connected' : 'Offline'}<br>Connection: ${(navigator as any).connection?.effectiveType ?? 'unknown'}`);
(navigator as any).getBattery?.().then((b: any) => { const u = () => { $('#tbat').textContent = `${b.charging ? '⚡' : '🔋'}${Math.round(b.level * 100)}%`; $('#tbat').title = `Battery ${Math.round(b.level * 100)}%${b.charging ? ' (charging)' : ''}`; }; u(); b.onlevelchange = b.onchargingchange = u; });
$('#tbat').onclick = () => notify($('#tbat').title);
$('#tclip').onclick = async () => { try { const t = await navigator.clipboard.readText(); notify('Clipboard: ' + (t ? t.slice(0, 80) : '(empty)')); } catch { notify('Clipboard access was denied by the browser'); } };
$('#tbell').onclick = () => showPop('bell', notes.length ? notes.map(esc).join('<br>') + '<button id="cl">Clear all</button>' : 'No notifications', p => { const c = $('#cl', p); if (c) c.onclick = () => { notes.length = 0; closePop(); }; });
let cd = new Date();
const cal = (d: Date) => { const y = d.getFullYear(), m = d.getMonth(), f = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), t = new Date(); let c = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(x => `<span>${x}</span>`).join('') + '<span></span>'.repeat(f); for (let i = 1; i <= n; i++) c += `<span class="${i === t.getDate() && m === t.getMonth() && y === t.getFullYear() ? 'today' : ''}">${i}</span>`; return `<div class="cn"><button data-d="-1">‹</button><b>${d.toLocaleString('default', { month: 'long' })} ${y}</b><button data-d="1">›</button></div><div class="cal">${c}</div>`; };
$('#clk').onclick = () => { cd = new Date(); showPop('clk', cal(cd), p => (p.onclick = e => { const b = (e.target as HTMLElement).closest('[data-d]') as HTMLElement; if (b) { cd = new Date(cd.getFullYear(), cd.getMonth() + +b.dataset.d!, 1); p.innerHTML = cal(cd); } })); };
const clock = () => { const d = new Date(); $('#clk').innerHTML = `${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}<br>${d.toLocaleDateString()}`; };

// ---------- apps ----------
apps.term = { name: 'Terminal', icon: '⌨️', cat: 'Accessories', w: 680, h: 420, open(b, w, cmd) {
  const t = new Terminal({ fontFamily: 'ui-monospace,Menlo,Consolas,monospace', fontSize: +S.tfs, cursorBlink: true, cursorStyle: S.cur, theme: { background: '#1e1e1e', foreground: '#e0e0e0', cursor: '#86be43', selectionBackground: '#699f2c88' } });
  const fit = new FitAddon(); t.loadAddon(fit); b.classList.add('term'); t.open(b);
  const ro = new ResizeObserver(() => { try { fit.fit(); } catch {} }); ro.observe(b); w.close.push(() => { ro.disconnect(); t.dispose(); });
  let buf = '', hi = history.length, rq: string | null = null, ri = 0;
  const out = (s: string) => t.write(s.replace(/\r?\n/g, '\r\n'));
  const prompt = () => t.write(`\x1b[1;32mmint@mint\x1b[0m:\x1b[1;34m${env.PWD.replace(env.HOME, '~')}\x1b[0m$ `);
  const redraw = () => { t.write('\r\x1b[K'); prompt(); t.write(buf); };
  const exec = (l: string) => { if (l.trim()) { history.push(l); localStorage.hist = JSON.stringify(history.slice(-300)); } hi = history.length; const o = run(l); if (o) out(o + '\n'); prompt(); };
  out('\x1b[1;32mLinux Mint\x1b[0m terminal — mintsh is a \x1b[1msimulated\x1b[0m JavaScript shell (type help). Files persist in IndexedDB.\n');
  if (cmd) { prompt(); t.write(cmd + '\r\n'); exec(cmd); } else prompt();
  t.attachCustomKeyEventHandler(e => { if (e.type === 'keydown' && e.ctrlKey && e.code === 'KeyC' && (e.shiftKey || t.hasSelection())) { navigator.clipboard?.writeText(t.getSelection()); t.clearSelection(); return false; } return true; });
  t.onData(d => {
    if (d !== '\x12') rq = null;
    if (d === '\r') { t.write('\r\n'); const l = buf; buf = ''; exec(l); }
    else if (d === '\x7f') { if (buf) { buf = buf.slice(0, -1); t.write('\b \b'); } }
    else if (d === '\x03') { buf = ''; t.write('^C\r\n'); prompt(); }
    else if (d === '\x0c') { t.write('\x1b[2J\x1b[H'); redraw(); }
    else if (d === '\x1b[A' || d === '\x1b[B') { hi = Math.max(0, Math.min(history.length, hi + (d === '\x1b[A' ? -1 : 1))); buf = history[hi] ?? ''; redraw(); }
    else if (d === '\x12') { if (rq === null) { rq = buf; ri = history.length; } let j = ri - 1; while (j >= 0 && !history[j].includes(rq)) j--; if (j >= 0) { ri = j; buf = history[j]; redraw(); } }
    else if (d === '\t') {
      const p = buf.split(' '), l = p[p.length - 1], i = l.lastIndexOf('/') + 1;
      const c = p.length === 1 ? cmdNames().filter(x => x.startsWith(l)) : V.ls(P(l.slice(0, i) || '.')).map(k => l.slice(0, i) + V.base(k) + (V.fs[k].t === 'd' ? '/' : '')).filter(x => x.startsWith(l));
      if (c.length === 1) { const add = c[0].slice(l.length) + (c[0].endsWith('/') ? '' : ' '); buf += add; t.write(add); }
      else if (c.length > 1) { t.write('\r\n' + c.join('  ') + '\r\n'); redraw(); }
    }
    else if (d[0] >= ' ' && d[0] !== '\x1b') { const s = d.replace(/[\r\n]+/g, ' '); buf += s; t.write(s); }
  });
  b.onclick = () => t.focus(); setTimeout(() => t.focus(), 50);
} };

const PLACES: [string, string][] = [['🏠 Home', HOME], ['🖥 Desktop', HOME + '/Desktop'], ['📄 Documents', HOME + '/Documents'], ['⬇ Downloads', HOME + '/Downloads'], ['🖼 Pictures', HOME + '/Pictures'], ['🎵 Music', HOME + '/Music'], ['🎬 Videos', HOME + '/Videos'], ['🗑 Trash', TRASH], ['💽 File System', '/']];
apps.files = { name: 'Files', icon: '📁', cat: 'Accessories', w: 760, h: 460, open(b, w, arg) {
  let cwd = arg && V.fs[arg]?.t === 'd' ? arg : HOME, sel = '', grid = false, sig = '';
  b.innerHTML = `<div class="nm"><div class="side"></div><div class="main"><div class="tool"><button data-f="up">⬆ Up</button><button data-f="mkdir">📁 New folder</button><button data-f="touch">📄 New file</button><button data-f="ren">✏ Rename</button><button data-f="del">🗑 Delete</button><button data-f="upl">⬆ Upload</button><button data-f="dl">⬇ Download</button><button data-f="view">▦ View</button></div><div class="path"></div><div class="fl"></div><div class="pv"></div></div></div>`;
  const go = (p: string) => { cwd = p; sel = ''; draw(); };
  function draw() {
    $('.side', b).innerHTML = PLACES.map(([n, p]) => `<button class="${p === cwd ? 'on' : ''}" data-p="${p}">${n}</button>`).join('');
    let acc = ''; $('.path', b).innerHTML = '<button data-p="/">/</button>' + cwd.split('/').filter(Boolean).map(s => `<button data-p="${(acc += '/' + s)}">${esc(s)}</button>`).join('›');
    const it = V.ls(cwd); sig = it.map(k => k + V.fs[k].m).join();
    const fl = $('.fl', b); fl.className = 'fl' + (grid ? ' grid' : '');
    fl.innerHTML = it.map(k => { const n = V.fs[k]; return `<div class="fi ${k === sel ? 'on' : ''}" data-k="${esc(k)}"><span>${n.t === 'd' ? '📁' : n.u ? '🖼' : '📄'}</span><b>${esc(V.base(k))}</b><em>${n.t === 'd' ? '—' : (n.c?.length ?? 0) + ' B'}</em><em>${new Date(n.m).toLocaleDateString()}</em></div>`; }).join('') || '<p>This folder is empty.</p>';
    const n = V.fs[sel]; $('.pv', b).innerHTML = !n ? '' : n.u ? `<img src="${n.c}">` : n.t === 'f' ? `<pre>${esc((n.c || '').slice(0, 600))}</pre>` : '';
  }
  const act = (f: string) => {
    if (f === 'up') go(V.parent(cwd));
    else if (f === 'view') { grid = !grid; draw(); }
    else if (f === 'mkdir' || f === 'touch') { const nm = prompt(f === 'mkdir' ? 'Folder name:' : 'File name:'); if (!nm) return; const p = V.norm(nm, cwd); if (V.fs[p]) return notify(nm + ' already exists'); f === 'mkdir' ? V.mkdir(p) : V.write(p, ''); draw(); }
    else if (f === 'upl') { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => [...i.files!].forEach(file => { const r = new FileReader(), txt = /^text\/|json|javascript/.test(file.type) || /\.(txt|md|sh|js|ts|py|html|css|json)$/.test(file.name); r.onload = () => { V.fs[V.norm(file.name, cwd)] = { t: 'f', c: r.result as string, m: Date.now(), ...(txt ? {} : { u: 1 as const }) }; V.save(); draw(); notify('Uploaded ' + file.name); }; txt ? r.readAsText(file) : r.readAsDataURL(file); }); i.click(); }
    else if (!sel) notify('Select a file or folder first');
    else if (f === 'ren') { const nm = prompt('New name:', V.base(sel)); if (nm) { V.mv(sel, V.norm(nm, V.parent(sel))); sel = ''; draw(); } }
    else if (f === 'del') { if (cwd.startsWith(TRASH)) { if (!confirm('Delete permanently?')) return; V.rm(sel); } else { V.mv(sel, TRASH + '/' + V.base(sel)); notify('Moved to Trash'); } sel = ''; draw(); }
    else if (f === 'dl') { const n = V.fs[sel]; if (n.t !== 'f') return notify('Select a file to download'); const a = document.createElement('a'); a.href = n.u ? n.c! : URL.createObjectURL(new Blob([n.c || ''])); a.download = V.base(sel); a.click(); }
  };
  b.addEventListener('click', e => { const t = e.target as HTMLElement, p = t.closest('[data-p]') as HTMLElement, k = t.closest('[data-k]') as HTMLElement, f = (t.closest('[data-f]') as HTMLElement)?.dataset.f; if (p) go(p.dataset.p!); else if (k) { sel = k.dataset.k!; draw(); } else if (f) act(f); });
  b.addEventListener('dblclick', e => { const k = (e.target as HTMLElement).closest('[data-k]') as HTMLElement; if (!k) return; const p = k.dataset.k!, n = V.fs[p]; if (n.t === 'd') go(p); else if (n.u) openApp('web', p); else openApp('edit', p); });
  const iv = setInterval(() => { if (V.ls(cwd).map(k => k + V.fs[k].m).join() !== sig) draw(); }, 1500); w.close.push(() => clearInterval(iv));
  draw(); return { open: (p: string) => V.fs[p]?.t === 'd' && go(p) };
} };

apps.edit = { name: 'Text Editor', icon: '📝', cat: 'Accessories', w: 720, h: 460, open(b, w, arg) {
  const tabs: { p: string; c: string; d: boolean }[] = []; let cur = 0;
  b.innerHTML = `<div class="tool"><button data-e="new">New</button><button data-e="open">Open…</button><button data-e="save">💾 Save</button><button data-e="run">▶ Run in Terminal</button></div><div class="tabs"></div><div class="ed"><pre class="gut"></pre><div class="cw"><pre class="hl"></pre><textarea spellcheck="false" wrap="off"></textarea></div></div><div class="sb"></div>`;
  const ta = $<HTMLTextAreaElement>('textarea', b), hl = $('.hl', b), gut = $('.gut', b);
  const sync = () => { gut.textContent = Array.from({ length: ta.value.split('\n').length }, (_, i) => i + 1).join('\n'); hl.innerHTML = hlight(ta.value) + '\n'; };
  const tabsUI = () => { const t = tabs[cur]; $('.tabs', b).innerHTML = tabs.map((x, i) => `<span class="tab ${i === cur ? 'on' : ''}" data-i="${i}">${esc(V.base(x.p) || 'untitled')}${x.d ? ' ●' : ''}<i data-x="${i}">✕</i></span>`).join(''); $('.sb', b).textContent = t ? `${t.p || 'Unsaved file'} — ${t.c.split('\n').length} lines — Ctrl+S to save` : 'No file open. Use New or Open…'; };
  const load = () => { ta.disabled = !tabs[cur]; ta.value = tabs[cur]?.c ?? ''; tabsUI(); sync(); };
  const openF = (p: string) => { const i = tabs.findIndex(t => t.p === p), n = V.fs[p]; if (i >= 0) cur = i; else { if (n && (n.t !== 'f' || n.u)) return notify('Cannot open ' + p + ' as text'); tabs.push({ p, c: n?.c ?? '', d: false }); cur = tabs.length - 1; } load(); };
  const save = () => { const t = tabs[cur]; if (!t) return; if (!t.p) { const p = prompt('Save as (path):', HOME + '/Documents/untitled.txt'); if (!p) return; t.p = V.norm(p, HOME); } V.write(t.p, t.c); t.d = false; tabsUI(); notify('Saved ' + t.p); };
  ta.oninput = () => { const t = tabs[cur]; if (!t.d) { t.d = true; } t.c = ta.value; tabsUI(); sync(); };
  ta.onscroll = () => { hl.scrollTop = gut.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; };
  b.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } else if (e.key === 'Tab' && e.target === ta) { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } });
  b.addEventListener('click', e => {
    const t = e.target as HTMLElement, x = t.closest('[data-x]') as HTMLElement, i = t.closest('[data-i]') as HTMLElement, a = (t.closest('[data-e]') as HTMLElement)?.dataset.e;
    if (x) { const n = +x.dataset.x!; if (tabs[n].d && !confirm('Close without saving?')) return; tabs.splice(n, 1); cur = Math.max(0, Math.min(cur, tabs.length - 1)); load(); }
    else if (i) { cur = +i.dataset.i!; load(); }
    else if (a === 'new') { tabs.push({ p: '', c: '', d: false }); cur = tabs.length - 1; load(); ta.focus(); }
    else if (a === 'open') { const p = prompt('Open file (path):', HOME + '/Desktop/Readme.txt'); if (p) openF(V.norm(p, HOME)); }
    else if (a === 'save') save();
    else if (a === 'run') { const t = tabs[cur]; if (!t) return notify('Nothing to run'); save(); if (t.p) openApp('term', 'sh ' + t.p); }
  });
  arg ? openF(arg) : (tabs.push({ p: '', c: '', d: false }), load());
  return { open: openF };
} };

apps.mon = { name: 'System Monitor', icon: '📊', cat: 'System', w: 620, h: 440, open(b, w) {
  b.innerHTML = `<div class="mon"><div class="gr"><div>CPU (simulated) <b class="c"></b><svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline class="cp" fill="none" stroke="#86be43" stroke-width="1"/></svg></div><div>Memory <b class="m"></b><meter class="mm" min="0" max="100"></meter></div><div>Storage <b class="s"></b><meter class="ss" min="0" max="100"></meter></div></div><table><thead><tr><th>PID</th><th>Process</th><th></th></tr></thead><tbody></tbody></table></div>`;
  const cpu: number[] = Array(50).fill(5); let v = 10;
  b.addEventListener('click', e => { const k = (e.target as HTMLElement).dataset.k; if (k) hooks.kill(+k); });
  const tick = async () => {
    v = Math.max(2, Math.min(95, v + (Math.random() - 0.5) * 18 + wins.size * 0.4)); cpu.push(v); cpu.shift();
    const pm: any = (performance as any).memory, est: any = await navigator.storage?.estimate?.().catch(() => null);
    $('.cp', b).setAttribute('points', cpu.map((x, i) => `${i * 2},${30 - x * 0.3}`).join(' ')); $('.c', b).textContent = v.toFixed(0) + '%';
    $<HTMLMeterElement>('.mm', b).value = pm ? (pm.usedJSHeapSize / pm.jsHeapSizeLimit) * 100 : 20 + v / 5; $('.m', b).textContent = pm ? (pm.usedJSHeapSize / 1048576).toFixed(0) + ' MB JS heap' : '(estimated)';
    $<HTMLMeterElement>('.ss', b).value = est ? (est.usage / est.quota) * 100 : 0; $('.s', b).textContent = est ? (est.usage / 1048576).toFixed(1) + ' MB used' : 'n/a';
    $('tbody', b).innerHTML = '<tr><td>1</td><td>mintsh</td><td></td></tr>' + hooks.procs().map(p => `<tr><td>${p.pid}</td><td>${p.name}</td><td><button data-k="${p.pid}">Kill</button></td></tr>`).join('');
  };
  tick(); const iv = setInterval(tick, 1000); w.close.push(() => clearInterval(iv));
} };

apps.settings = { name: 'Settings', icon: '⚙️', cat: 'Preferences', w: 520, h: 520, open(b) {
  const on = (c: boolean) => (c ? 'on' : '');
  const draw = () => { b.innerHTML = `<div class="set"><h4>Theme</h4><div class="row"><button class="${on(S.theme === 'dark')}" data-s="theme:dark">Mint-Y Dark</button><button class="${on(S.theme === 'light')}" data-s="theme:light">Mint-Y Light</button></div>
<h4>Accent colour</h4><div class="row">${['#86be43', '#699f2c', '#35a854', '#2fa5b4', '#e0a526'].map(c => `<button class="sw ${on(S.ac === c)}" style="background:${c}" data-s="ac:${c}" title="${c}"></button>`).join('')}</div>
<h4>Wallpaper</h4><div class="row">${WP.map((x, i) => `<button class="wp ${on(S.wp === String(i))}" style="background:${x}" data-s="wp:${i}"></button>`).join('')}<button data-w="up">Upload image…</button></div>
<h4>Panel</h4><div class="row"><button class="${on(S.pos === 'bottom')}" data-s="pos:bottom">Bottom</button><button class="${on(S.pos === 'top')}" data-s="pos:top">Top</button> Opacity <input type="range" min="40" max="100" value="${S.op * 100}" data-r="op"></div>
<h4>Terminal (applies to new terminals)</h4><div class="row">Font size <input type="number" min="10" max="28" value="${S.tfs}" data-r="tfs" style="width:60px"> Cursor ${['block', 'bar', 'underline'].map(c => `<button class="${on(S.cur === c)}" data-s="cur:${c}">${c}</button>`).join('')}</div>
<h4>Factory reset</h4><button data-w="reset">Erase all files and settings</button></div>`; };
  b.addEventListener('click', e => {
    const t = e.target as HTMLElement, s = (t.closest('[data-s]') as HTMLElement)?.dataset.s, a = (t.closest('[data-w]') as HTMLElement)?.dataset.w;
    if (s) { const i = s.indexOf(':'); setS(s.slice(0, i), s.slice(i + 1)); draw(); }
    else if (a === 'up') { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files![0], r = new FileReader(); if (!f) return; r.onload = () => { V.fs[HOME + '/.config/wallpaper'] = { t: 'f', c: r.result as string, m: Date.now(), u: 1 }; V.save(); setS('wp', 'custom'); draw(); }; r.readAsDataURL(f); }; i.click(); }
    else if (a === 'reset' && confirm('Erase all files and settings? This cannot be undone.')) { localStorage.clear(); V.reset().then(() => location.reload()); }
  });
  b.addEventListener('input', e => { const i = e.target as HTMLInputElement, r = i.dataset.r; if (r) setS(r, r === 'op' ? +i.value / 100 : +i.value); });
  draw();
} };

apps.web = { name: 'Docs Viewer', icon: '🌐', cat: 'Internet', w: 700, h: 460, open(b, w, arg) {
  b.innerHTML = `<div class="tool"><input class="url" placeholder="/path/in/VFS or https://…"><button data-g>Go</button></div><iframe sandbox="allow-scripts"></iframe><div class="sb">Open .html, .md, .txt or images from the virtual filesystem.</div>`;
  const f = $<HTMLIFrameElement>('iframe', b), inp = $<HTMLInputElement>('.url', b), sb = $('.sb', b);
  const go = (u: string) => {
    inp.value = u;
    if (/^https?:/.test(u)) { f.removeAttribute('srcdoc'); f.src = u; sb.textContent = 'External page — sites that forbid embedding (X-Frame-Options/CORS) will stay blank.'; return; }
    const p = V.norm(u, HOME), n = V.fs[p];
    if (!n || n.t !== 'f') { f.srcdoc = '<p style="font:14px sans-serif">File not found.</p>'; sb.textContent = 'Not found: ' + p; return; }
    f.srcdoc = n.u ? `<img src="${n.c}" style="max-width:100%">` : /\.html?$/.test(p) ? n.c! : `<body style="font:14px sans-serif;padding:1em">${/\.md$/.test(p) ? md(n.c!) : `<pre>${esc(n.c!)}</pre>`}</body>`; sb.textContent = 'Local file: ' + p;
  };
  inp.onkeydown = e => { if (e.key === 'Enter') go(inp.value); }; $('[data-g]', b).onclick = () => go(inp.value);
  if (arg) go(arg);
} };

// ---------- global keys ----------
let meta = false;
addEventListener('keydown', e => {
  meta = e.key === 'Meta';
  if (e.altKey && (e.key === 'Tab' || e.code === 'KeyW')) { e.preventDefault(); cycle(); }
  else if (e.ctrlKey && e.altKey && e.code === 'KeyT') { e.preventDefault(); openApp('term'); }
  else if (e.key === 'Escape') closePop();
});
addEventListener('keyup', e => { if (e.key === 'Meta' && meta) menu(); meta = false; });

// ---------- boot ----------
V.load().then(() => {
  applyS(); net(); vicon(); clock(); setInterval(clock, 1000);
  const ICONS: [string, string, string, string?][] = [['🏠', 'Home', 'files', HOME], ['⌨️', 'Terminal', 'term'], ['📁', 'Files', 'files'], ['📝', 'Text Editor', 'edit'], ['📊', 'System Monitor', 'mon'], ['📄', 'Readme.txt', 'edit', HOME + '/Desktop/Readme.txt']];
  const pos = JSON.parse(localStorage.ic || '{}');
  ICONS.forEach(([ic, n, app, arg], i) => {
    const e = h('div', 'ico', `<span>${ic}</span>${n}`); e.style.left = (pos[n]?.[0] ?? 16) + 'px'; e.style.top = (pos[n]?.[1] ?? 16 + i * 92) + 'px';
    drag(e, () => [e.offsetLeft, e.offsetTop], (s, dx, dy) => { e.style.left = s[0] + dx + 'px'; e.style.top = s[1] + dy + 'px'; }, () => { pos[n] = [e.offsetLeft, e.offsetTop]; localStorage.ic = JSON.stringify(pos); });
    e.ondblclick = () => openApp(app, arg); $('#desk').append(e);
  });
  openApp('term', 'neofetch');
});
