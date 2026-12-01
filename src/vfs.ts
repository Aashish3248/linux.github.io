export type N = { t: 'd' | 'f'; c?: string; m: number; u?: 1 };
export const fs: Record<string, N> = {};
const H = '/home/mint';
function seed() {
  for (const k in fs) delete fs[k];
  const d = (p: string) => (fs[p] = { t: 'd', m: Date.now() });
  const f = (p: string, c: string) => (fs[p] = { t: 'f', c, m: Date.now() });
  ['/', '/bin', '/etc', '/tmp', '/usr', '/var', '/home', H, ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', '.trash', '.config'].map(x => `${H}/${x}`)].forEach(d);
  f(`${H}/Desktop/Readme.txt`, 'Welcome to Linux Mint (web edition)!\n\n- Files, editor and settings are real and persist in IndexedDB.\n- The terminal is a simulated shell written in JavaScript, not a Linux kernel.\n- Try: neofetch, ls, cat, grep, edit Readme.txt, open files\n');
  f(`${H}/Documents/hello.sh`, '# run with: sh hello.sh\necho Hello from Mint\nfor x in a b c; do echo item $x; done\n');
  f(`${H}/Documents/notes.md`, '# Notes\n\nSome **markdown** text. Open it in the Docs Viewer.\n');
  f('/etc/os-release', 'NAME="Linux Mint"\nVERSION="22 (Wilma)"\n');
}
const idb = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('mint-vfs', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const persist = async () => { const db = await idb(); await new Promise<void>(r => { const t = db.transaction('s', 'readwrite'); t.objectStore('s').put(fs, 'fs'); t.oncomplete = t.onerror = () => { db.close(); r(); }; }); };
export async function load() {
  try { const db = await idb(); const d: any = await new Promise(r => { const q = db.transaction('s').objectStore('s').get('fs'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); db.close(); if (d) { Object.assign(fs, d); return; } } catch {}
  seed(); save();
}
let tm: any;
export const save = () => { clearTimeout(tm); tm = setTimeout(() => persist().catch(() => {}), 150); };
export const reset = async () => { seed(); await persist(); };
export const norm = (p: string, cwd = '/') => { const o: string[] = []; for (const s of (p[0] === '/' ? p : cwd + '/' + p).split('/')) { if (!s || s === '.') continue; s === '..' ? o.pop() : o.push(s); } return '/' + o.join('/'); };
export const parent = (p: string) => p.slice(0, p.lastIndexOf('/')) || '/';
export const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const ls = (p: string) => Object.keys(fs).filter(k => k !== '/' && parent(k) === p).sort();
export const write = (p: string, c: string) => { fs[p] = { t: 'f', c, m: Date.now() }; save(); };
export const mkdir = (p: string) => { fs[p] = { t: 'd', m: Date.now() }; save(); };
const under = (a: string) => Object.keys(fs).filter(k => k === a || k.startsWith(a + '/'));
export const rm = (p: string) => { under(p).forEach(k => delete fs[k]); save(); };
export const mv = (a: string, b: string) => { under(a).forEach(k => { fs[b + k.slice(a.length)] = fs[k]; delete fs[k]; }); save(); };
export const cp = (a: string, b: string) => { under(a).forEach(k => (fs[b + k.slice(a.length)] = { ...fs[k] })); save(); };
