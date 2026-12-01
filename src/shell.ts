import * as V from './vfs';
export const env: Record<string, string> = { USER: 'mint', HOME: '/home/mint', PWD: '/home/mint', SHELL: '/bin/mintsh', TERM: 'xterm-256color', HOSTNAME: 'mint' };
export const aliases: Record<string, string> = { ll: 'ls -l', la: 'ls -a' };
export const history: string[] = JSON.parse(localStorage.getItem('hist') || '[]');
export const hooks = { procs: (): { pid: number; name: string }[] => [], kill: (_: number) => false, open: (_a: string, _p?: string) => {} };
let last = 0;
const t0 = Date.now();
export const P = (a: string) => V.norm(a, env.PWD);
const need = (p: string) => { const n = V.fs[p]; if (!n) throw new Error(`${V.base(p)}: No such file or directory`); return n; };
const dirOk = (p: string) => { if (V.fs[V.parent(p)]?.t !== 'd') throw new Error(`${V.base(p)}: No such directory`); return p; };
const opt = (a: string[]) => a.filter(x => x[0] === '-' && x.length > 1);
const arg = (a: string[]) => a.filter(x => x[0] !== '-' || x.length === 1);
const text = (a: string[], i: string) => (a.length ? a.map(f => { const n = need(P(f)); if (n.t === 'd') throw new Error(`${f}: Is a directory`); return n.c || ''; }).join('') : i);
const lines = (s: string) => s.replace(/\n$/, '').split('\n');
const nflag = (a: string[]): [number, string[]] => { const k = a.indexOf('-n'); return k < 0 ? [10, a] : [+a[k + 1], a.filter((_, j) => j !== k && j !== k + 1)]; };
const dest = (s: string, d: string) => { const p = P(d); return V.fs[p]?.t === 'd' ? p + '/' + V.base(s) : dirOk(p); };
const C: Record<string, (a: string[], i: string) => string> = {
  pwd: () => env.PWD,
  echo: a => a.join(' '),
  whoami: () => 'mint', hostname: () => 'mint', date: () => new Date().toString(),
  uname: a => (a.includes('-a') ? 'Linux mint 6.8.0-web #1 SMP mintsh (simulated) x86_64 GNU/Linux' : 'Linux'),
  uptime: () => `up ${Math.floor((Date.now() - t0) / 1000)} seconds`,
  clear: () => '\x1b[2J\x1b[3J\x1b[H',
  history: () => history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n'),
  env: () => Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n'),
  export: a => { a.forEach(x => { const [k, ...v] = x.split('='); if (v.length) env[k] = v.join('='); }); return ''; },
  alias: a => { a.forEach(x => { const k = x.indexOf('='); if (k > 0) aliases[x.slice(0, k)] = x.slice(k + 1); }); return a.length ? '' : Object.entries(aliases).map(([k, v]) => `alias ${k}='${v}'`).join('\n'); },
  cd: a => { const p = P(a[0] || env.HOME); if (V.fs[p]?.t !== 'd') throw new Error(`cd: ${a[0]}: No such directory`); env.PWD = p; return ''; },
  ls: a => {
    const fl = opt(a).join(''), p = P(arg(a)[0] || '.'), n = need(p);
    if (n.t === 'f') return V.base(p);
    const it = V.ls(p).filter(k => fl.includes('a') || V.base(k)[0] !== '.');
    return fl.includes('l') ? it.map(k => { const x = V.fs[k]; return `${x.t === 'd' ? 'drwxr-xr-x' : '-rw-r--r--'} mint mint ${String(x.c?.length ?? 4096).padStart(6)} ${new Date(x.m).toISOString().slice(0, 10)} ${V.base(k)}`; }).join('\n') : it.map(k => V.base(k) + (V.fs[k].t === 'd' ? '/' : '')).join('  ');
  },
  mkdir: a => { arg(a).forEach(x => { const p = P(x); if (opt(a).length) { let c = ''; p.split('/').filter(Boolean).forEach(s => { c += '/' + s; if (!V.fs[c]) V.mkdir(c); }); } else if (V.fs[p]) throw new Error(`mkdir: ${x}: File exists`); else V.mkdir(dirOk(p)); }); return ''; },
  touch: a => { arg(a).forEach(x => { const p = P(x); if (V.fs[p]) V.fs[p].m = Date.now(); else V.write(dirOk(p), ''); }); return ''; },
  rm: a => { arg(a).forEach(x => { const p = P(x), n = need(p); if (n.t === 'd' && !opt(a).length) throw new Error(`rm: ${x}: Is a directory (use -r)`); V.rm(p); }); return ''; },
  cp: a => { const [s, d] = arg(a), sp = P(s); need(sp); if (V.fs[sp].t === 'd' && !opt(a).length) throw new Error('cp: -r not specified'); V.cp(sp, dest(sp, d)); return ''; },
  mv: a => { const [s, d] = arg(a), sp = P(s); need(sp); V.mv(sp, dest(sp, d)); return ''; },
  cat: (a, i) => text(arg(a), i).replace(/\n$/, ''),
  head: (a, i) => { const [n, r] = nflag(a); return lines(text(arg(r), i)).slice(0, n).join('\n'); },
  tail: (a, i) => { const [n, r] = nflag(a); return lines(text(arg(r), i)).slice(-n).join('\n'); },
  grep: (a, i) => { const fl = opt(a).join(''), [pat, ...f] = arg(a), re = new RegExp(pat, fl.includes('i') ? 'i' : ''); return lines(text(f, i)).map((l, j) => [l, j + 1] as [string, number]).filter(([l]) => re.test(l) !== fl.includes('v')).map(([l, j]) => (fl.includes('n') ? j + ':' : '') + l).join('\n'); },
  find: a => { const k = a.indexOf('-name'), pat = k >= 0 ? new RegExp('^' + a[k + 1].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$') : null, root = P(a[0] && a[0] !== '-name' ? a[0] : '.'); need(root); return Object.keys(V.fs).filter(p => (p === root || p.startsWith(root === '/' ? '/' : root + '/')) && (!pat || pat.test(V.base(p)))).sort().join('\n'); },
  wc: (a, i) => { const t = text(arg(a), i), l = t.split('\n').length - 1; return opt(a).includes('-l') ? String(l) : `${l} ${t.split(/\s+/).filter(Boolean).length} ${t.length}`; },
  sort: (a, i) => lines(text(arg(a), i)).sort().join('\n'),
  uniq: (a, i) => lines(text(arg(a), i)).filter((l, j, r) => l !== r[j - 1]).join('\n'),
  df: () => { const u = Object.values(V.fs).reduce((s, n) => s + (n.c?.length || 0), 0); return `Filesystem  Used    Mounted on\nmintvfs     ${(u / 1024).toFixed(1)}K   /  (IndexedDB-backed)`; },
  free: () => { const m: any = (performance as any).memory, tot = m ? m.jsHeapSizeLimit : 2 ** 31, used = m ? m.usedJSHeapSize : 2 ** 28, mb = (x: number) => (x / 1048576).toFixed(0).padStart(8); return `            total    used    free\nMem:   ${mb(tot)}${mb(used)}${mb(tot - used)}  (MB, JS heap)`; },
  ps: () => 'PID  NAME\n   1 mintsh\n' + hooks.procs().map(p => `${String(p.pid).padStart(4)} ${p.name}`).join('\n'),
  kill: a => { if (!hooks.kill(+a[0])) throw new Error(`kill: (${a[0]}) - No such process`); return ''; },
  open: a => { hooks.open(a[0], a[1]); return ''; },
  edit: a => { hooks.open('edit', a[0]); return ''; },
  nemo: a => { hooks.open('files', a[0] || '.'); return ''; },
  sh: a => lines(text([a[0]], '')).map(l => run(l)).filter(Boolean).join('\n'),
  neofetch: () => {
    const art = [' ▄███████████████▄ ', ' ██▀▀▀▀▀▀▀▀▀▀▀▀▀██ ', ' ██ ▄▄  ▄▄  ▄▄  ██ ', ' ██ ██  ██  ██  ██ ', ' ██ ██  ██  ██  ██ ', ' ██ ▀▀  ▀▀  ▀▀  ██ ', ' ██▄▄▄▄▄▄▄▄▄▄▄▄▄██ ', ' ▀███████████████▀ '];
    const info = ['\x1b[1;32mmint\x1b[0m@\x1b[1;32mmint\x1b[0m', '---------', 'OS: Linux Mint 22 Cinnamon (web)', 'Kernel: mintsh/JS (simulated)', `Uptime: ${Math.floor((Date.now() - t0) / 1000)}s`, `Resolution: ${innerWidth}x${innerHeight}`, `CPU: ${navigator.hardwareConcurrency} threads`, `Memory: ${(navigator as any).deviceMemory ?? '?'} GB`];
    return art.map((l, i) => `\x1b[92m${l}\x1b[0m ${info[i] ?? ''}`).join('\n');
  },
  help: () => 'mintsh (simulated JS shell). Commands:\n' + Object.keys(C).join(' ') + '\nSupports: | > >> ; && $VAR aliases, for x in a b; do cmd; done',
};
export const cmdNames = () => [...Object.keys(C), ...Object.keys(aliases)];
function tok(s: string): string[] {
  const t: string[] = []; let cur = '', q = '', has = false;
  const push = () => { if (has) t.push(cur); cur = ''; has = false; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '$' && q !== "'") { const m = /^\$(\?|\w+)/.exec(s.slice(i)); if (m) { cur += m[1] === '?' ? last : env[m[1]] ?? ''; has = true; i += m[0].length - 1; continue; } }
    if (c === '~' && !cur && !q) { cur = env.HOME; has = true; continue; }
    if (q) { if (c === q) q = ''; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (/\s/.test(c)) { push(); continue; }
    if ('|;&>'.includes(c)) { push(); let op = c; if ((c === '>' || c === '&') && s[i + 1] === c) { op += c; i++; } t.push('\0' + op); continue; }
    cur += c; has = true;
  }
  push(); return t;
}
function pipeline(seg: string[]): string {
  const st: string[][] = [[]]; seg.forEach(t => (t === '\0|' ? st.push([]) : st[st.length - 1].push(t)));
  let data = '', err = '';
  for (const s of st) {
    let args: string[] = [], rd = '', file = '';
    for (let j = 0; j < s.length; j++) { if (s[j] === '\0>' || s[j] === '\0>>') { rd = s[j]; file = s[++j]; } else if (s[j][0] !== '\0') args.push(s[j]); }
    if (!args.length) continue;
    if (aliases[args[0]]) args = [...tok(aliases[args[0]]), ...args.slice(1)];
    try {
      if (/^\w+=/.test(args[0]) && args.length === 1) { const k = args[0].indexOf('='); env[args[0].slice(0, k)] = args[0].slice(k + 1); data = ''; }
      else { const f = C[args[0]]; if (!f) throw new Error(`${args[0]}: command not found`); data = f(args.slice(1), data); }
      if (rd) { const p = dirOk(P(file)); V.write(p, rd === '\0>>' ? (V.fs[p]?.c || '') + data + '\n' : data + '\n'); data = ''; }
      last = 0;
    } catch (e: any) { err += e.message + '\n'; data = ''; last = 1; }
  }
  return (err + data).replace(/\n$/, '');
}
export function run(line: string): string {
  line = line.trim(); if (!line || line[0] === '#') return '';
  const m = /^for (\w+) in (.+?);\s*do (.+?);\s*done$/.exec(line);
  if (m) return m[2].split(/\s+/).map(v => { env[m[1]] = v; return run(m[3]); }).filter(Boolean).join('\n');
  const outs: string[] = []; let seg: string[] = [], sep = ';';
  const flush = () => { if (seg.length && !(sep === '&&' && last)) outs.push(pipeline(seg)); seg = []; };
  for (const t of tok(line)) { if (t === '\0;' || t === '\0&&') { flush(); sep = t.slice(1); } else seg.push(t); }
  flush(); return outs.filter(Boolean).join('\n');
}
