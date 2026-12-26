'use strict';
/* Small Clickteam Fusion 2.5 event runtime: runs the game's own event sheets. */
(() => {
const G = JSON.parse(document.getElementById('gamedata').textContent);
const RAW = JSON.parse(document.getElementById('assets').textContent);
const W = 640, H = 480, TICK = 20;
const cv = document.getElementById('c'), ctx = cv.getContext('2d', { alpha: false });
const ui = document.getElementById('ui'), msg = document.getElementById('msg'), bar = document.getElementById('bar'), btn = document.getElementById('go');
const unknown = new Set();
const warn = (k) => { if (!unknown.has(k)) { unknown.add(k); console.warn('unhandled', k); } };
const b64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* ---------- images ---------- */
const IMG = G.images; // id -> {w,h,hx,hy,tx,ty,tw,th}
async function loadImage(id) {
  const blob = new Blob([b64(RAW.img[id])], { type: 'image/webp' }); RAW.img[id] = null;
  IMG[id].bmp = await createImageBitmap(blob);
}
function mask(im) {
  if (!im.mask) {
    const c = mk(im.tw, im.th), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im.bmp, 0, 0);
    const d = x.getImageData(0, 0, im.tw, im.th).data, m = new Uint8Array(im.tw * im.th);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 0 ? 1 : 0; im.mask = m;
  } return im.mask;
}
function mono(im) {
  if (!im.mono) {
    const c = mk(im.tw, im.th), x = c.getContext('2d'); x.drawImage(im.bmp, 0, 0); const d = x.getImageData(0, 0, im.tw, im.th), p = d.data;
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11;
    x.putImageData(d, 0, 0); im.mono = c;
  } return im.mono;
}

/* ---------- sound ---------- */
let AC = null, master = null;
const BUF = {}, URLS = {}, LONG = new Set(G.longSounds);
const chan = new Array(32).fill(null), cvol = new Array(32).fill(100), clock = new Array(32).fill(false);
const gainOf = (v) => Math.max(0, Math.min(100, v)) / 100;
async function loadSound(id) {
  const u = b64(RAW.snd[id]); RAW.snd[id] = null;
  if (LONG.has(+id)) URLS[id] = URL.createObjectURL(new Blob([u], { type: 'audio/mpeg' }));
  else {
    const copy = new Blob([u], { type: 'audio/mpeg' }); // taken first: decoding detaches the buffer
    try { BUF[id] = await Promise.race([AC.decodeAudioData(u.buffer), new Promise((_, no) => setTimeout(() => no(new Error('decode timed out')), 8000))]); }
    catch (e) { console.warn('sound', id, e.message); URLS[id] = URL.createObjectURL(copy); }
  }
}
function stopCh(c) {
  const p = chan[c]; if (!p) return; chan[c] = null; p.dead = true;
  if (p.src) { try { p.src.stop(); } catch (e) {} p.src.disconnect(); p.g.disconnect(); } else if (p.el) { p.el.pause(); p.el.src = ''; }
}
function play(snd, c, loops) {
  if (c < 0) { c = chan.findIndex((x, i) => !x && !clock[i]); if (c < 0) return; cvol[c] = 100; } else stopCh(c);
  const p = { snd, vol: cvol[c] }; chan[c] = p; log.push([run.tick, snd, c]); if (log.length > 200) log.shift();
  const done = () => { if (chan[c] === p) chan[c] = null; };
  if (BUF[snd]) {
    const s = p.src = AC.createBufferSource(), g = p.g = AC.createGain(); s.buffer = BUF[snd]; g.gain.value = gainOf(p.vol);
    s.connect(g); g.connect(master); s.onended = done;
    if (loops !== 1) s.loop = true; s.start(); if (loops > 1) s.stop(AC.currentTime + s.buffer.duration * loops);
  } else if (URLS[snd]) {
    const a = p.el = new Audio(URLS[snd]); a.volume = gainOf(p.vol); let n = loops;
    a.onended = () => { if (loops === 0 || --n > 0) { a.currentTime = 0; a.play(); } else done(); }; a.play().catch(done);
  } else done();
}
function setVol(c, v) { const p = chan[c]; cvol[c] = v; if (p && p.vol !== v) { p.vol = v; if (p.g) p.g.gain.value = gainOf(v); else if (p.el) p.el.volume = gainOf(v); } }
const playing = (s) => chan.some((p) => p && p.snd === s);
const stopSnd = (s) => chan.forEach((p, i) => p && p.snd === s && stopCh(i));
const stopAll = () => { for (let i = 0; i < 32; i++) { stopCh(i); clock[i] = false; cvol[i] = 100; } };
const log = [];

/* ---------- save files (ini) ---------- */
const mem = {};
const iniGet = (f, g, k) => { const key = 'fnaw1|' + f + '|' + g + '|' + k; try { const v = localStorage.getItem(key); if (v !== null) return +v || 0; } catch (e) {} return mem[key] || 0; };
const iniSet = (f, g, k, v) => { const key = 'fnaw1|' + f + '|' + g + '|' + k; mem[key] = v; try { localStorage.setItem(key, v); } catch (e) {} };

const SAVE1 = "Five Nights at Wario's_Save Data", SAVE4 = "Five Nights at Wario's 4_Save Data";
async function importSave(file) {
  const u = new Uint8Array(await file.arrayBuffer()), utf16 = (u[0] === 0xff && u[1] === 0xfe) || (u.length > 3 && u[1] === 0 && u[3] === 0);
  const txt = new TextDecoder(utf16 ? 'utf-16le' : 'windows-1252').decode(u).replace(/^\uFEFF/, ''); let sec = '', n = 0;
  const dest = /wario'?s[\s_-]*4/i.test(file.name) ? SAVE4 : SAVE1;
  for (const l of txt.split(/\r?\n/)) { let m; if ((m = l.match(/^\s*\[(.+?)\]/))) sec = m[1]; else if (sec === 'Wario' && (m = l.match(/^\s*(\d+)\s*=\s*(-?[\d.]+)/))) { iniSet(dest, sec, m[1], +m[2]); n++; } }
  return n ? (dest === SAVE4 ? 'FNAW 4 save loaded.' : 'FNAW 1 save loaded.') : `No save data found in "${file.name}".`;
}

/* ---------- state ---------- */
const GV = G.gvals.slice(); let score = 0;
const run = { tick: 0, frame: -1, objs: [], groups: [], timer: 0, wx: 0, wy: 0, next: null, over: false };
const mouse = { x: 320, y: 240, clicks: [], keys: [], hidden: false, hand: false };
let sel = new Map(), prevShot = null, trans = null;

function make(oi, x, y, layer) {
  const d = G.objects[oi];
  const o = { oi, d, x, y, layer, type: d.type, vis: d.type < 2 || !!(d.newflags & 8), vals: (d.vals || []).slice(), strs: (d.strs || []).slice(), dead: false,
    sx: 1, sy: 1, ang: 0, semi: (d.ink & 0xffff) === 1 ? Math.min(128, d.ip) : 0, fx: '', forced: -1, on: -1, dd: null, fr: 0, cnt: 0, rep: 0, ended: true, moving: false, mv: null,
    indep: d.type >= 2 && !!(d.flags & 0x800) };
  if (d.type === 7) { o.val = d.cinit | 0; o.min = d.cmin; o.max = d.cmax; }
  if (d.type === 3) o.para = 0;
  if (d.type === 35) { o.queue = []; o.jobs = new Map(); }
  if (d.type === 2) { if (d.moves) startMove(o, 0); pickAnim(o); }
  run.objs.push(o); return o;
}
/* animations */
function pickAnim(o) {
  const want = o.forced >= 0 ? o.forced : (o.moving ? 1 : 0); if (want === o.on) return; o.on = want;
  const A = o.d.anims || {}, a = A[want] || A[0]; const dd = a && (a[0] || a[Object.keys(a)[0]]);
  if (dd !== o.dd) { o.dd = dd; o.fr = 0; o.cnt = 0; o.rep = dd ? dd.rep : 0; o.ended = false; }
}
function force(o, a) { o.forced = a; pickAnim(o); }
function animate(o) {
  pickAnim(o); const d = o.dd; if (!d || o.ended || !d.max) return;
  o.cnt += d.max;
  while (o.cnt >= 100) {
    o.cnt -= 100; o.fr++;
    if (o.fr >= d.fr.length) {
      if (d.rep > 0 && --o.rep <= 0) { o.fr = d.fr.length - 1; o.ended = true; o.forced = -1; fire(o, 2, -2, (c) => c.p[0].v === o.on); return; }
      o.fr = d.back < d.fr.length ? d.back : 0;
    }
  }
}
/* movements */
function startMove(o, n) {
  const m = o.d.moves[n]; o.moving = false; o.mv = null; if (!m) return;
  if (m.type === 5) { o.mv = { t: 5, steps: m.steps, i: 0, p: 0, ox: o.x, oy: o.y }; o.moving = true; }
  else if (m.type === 14) o.mv = Object.assign({ t: 14, a: m.start * Math.PI / 180 }, m);
}
function move(o) {
  const m = o.mv; if (!m) return;
  if (m.t === 14) { o.x = Math.trunc(m.cx + Math.cos(m.a) * m.r); o.y = Math.trunc(m.cy - Math.sin(m.a) * m.r); m.a = (m.a + m.vel * Math.PI / 9000) % (2 * Math.PI); return; }
  if (!o.moving) return;
  let t = 1;
  while (t > 1e-6) {
    const s = m.steps[m.i], v = s.spd / 8, left = s.len - m.p;
    if (v * t < left) { m.p += v * t; o.x = Math.round(m.ox + s.dx * m.p / s.len); o.y = Math.round(m.oy + s.dy * m.p / s.len); return; }
    t -= left / v; m.ox += s.dx; m.oy += s.dy; o.x = m.ox; o.y = m.oy; m.p = 0; m.i++;
    if (m.i >= m.steps.length) { o.moving = false; fire(o, 2, -21); return; }
  }
}
function moveIt(o) {
  for (const [t, j] of o.jobs) {
    if (t.dead) { o.jobs.delete(t); continue; }
    j.s++; t.x = Math.trunc(j.x0 + (j.x1 - j.x0) * j.s / j.n); t.y = Math.trunc(j.y0 + (j.y1 - j.y0) * j.s / j.n);
    if (j.s >= j.n) o.jobs.delete(t);
  }
}

/* ---------- selection ---------- */
const matches = (o, oi) => !o.dead && (oi & 0x8000 ? !!(o.d.quals && o.d.quals.includes(oi & 0x7fff)) : o.oi === oi);
const all = (oi) => run.objs.filter((o) => matches(o, oi));
const pick = (oi) => { const s = sel.get(oi); return s ? s.filter((o) => !o.dead) : all(oi); };
const one = (oi) => pick(oi)[0];
function filter(oi, f, neg) { const r = pick(oi).filter((o) => !!f(o) !== neg); sel.set(oi, r); return r.length > 0; }
const lay = (o) => run.f.layers[o.layer] || run.f.layers[0];
const offX = (o) => o.indep ? 0 : -Math.trunc(run.wx * lay(o).xc), offY = (o) => o.indep ? 0 : -Math.trunc(run.wy * lay(o).yc);
function under(o, mx, my) {
  if (!o.vis || !lay(o).vis || !o.dd || !o.sx || !o.sy) return false;
  const im = IMG[o.dd.fr[o.fr]]; if (!im) return false;
  let x = mx - (o.x + offX(o)), y = my - (o.y + offY(o));
  if (o.ang) { const r = o.ang * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);[x, y] = [x * c - y * s, x * s + y * c]; }
  x = Math.floor(x / o.sx + im.hx); y = Math.floor(y / o.sy + im.hy);
  if (x < 0 || y < 0 || x >= im.w || y >= im.h) return false; if (o.d.newflags & 4) return true;
  x -= im.tx; y -= im.ty; return x >= 0 && y >= 0 && x < im.tw && y < im.th && !!mask(im)[y * im.tw + x];
}

/* ---------- expressions ---------- */
const PREC = { 2: 1, 4: 1, 6: 2, 8: 2, 10: 2, 12: 3, 14: 0, 16: 0, 18: 0 };
const OP = { 2: (a, b) => typeof a === 'string' || typeof b === 'string' ? '' + a + b : a + b, 4: (a, b) => a - b, 6: (a, b) => a * b, 8: (a, b) => b ? (Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b) : 0,
  10: (a, b) => b ? a % b : 0, 12: Math.pow, 14: (a, b) => a & b, 16: (a, b) => a | b, 18: (a, b) => a ^ b };
function compileExpr(L) {
  let i = 0; const is = (n) => i < L.length && L[i][0] === -1 && L[i][1] === n;
  const args = () => { const r = []; while (!is(-2) && i < L.length) { r.push(ex(0)); if (is(-3)) i++; } i++; return r; };
  function atom() {
    const [t, n, a, , c] = L[i++];
    if (t === 0 && n === 4) { const e = atom(); return () => -e(); }
    if (t === -1) switch (n) {
      case 0: case 3: case 23: return () => a;
      case -1: { const e = ex(0); i++; return e; }
      case 24: return () => GV[a] || 0;
      case 1: { const [e] = args(); return () => Math.floor(Math.random() * Math.max(0, e())); }
      case 2: { const [e] = args(); return () => GV[e() - 1] || 0; }
      case 4: { const [e] = args(); return () => '' + e(); }
      case 8: case 9: { const s = G.exprNames[n]; return () => s; }
    }
    if (t === -6) return n === 0 ? () => mouse.x + run.wx : () => mouse.y + run.wy;
    if (t >= 2) {
      const g = (f) => () => { const o = one(a); return o ? f(o) : 0; };
      if (t === 32 && n === 83) { const [s, k] = args(); return g((o) => iniGet(o.file, s(), k())); }
      switch (n) {
        case 16: return g((o) => o.vals[c] || 0);
        case 2: return g((o) => o.fr);
        case 11: return g((o) => o.x);
        case 1: return g((o) => o.y);
        case 17: case 27: return g((o) => o.semi);
        case 81: return g((o) => o.sx);
        case 82: return g((o) => o.sy);
        case 83: return g((o) => o.ang);
      }
    }
    warn('expr ' + t + ':' + n); return () => 0;
  }
  function ex(p) { let l = atom(); while (i < L.length && L[i][0] === 0 && PREC[L[i][1]] >= p) { const o = L[i++][1], a = l, r = ex(PREC[o] + 1), f = OP[o]; l = () => f(a(), r()); } return l; }
  return ex(0);
}
const CMP = [(a, b) => a === b || a == b, (a, b) => a != b, (a, b) => a <= b, (a, b) => a < b, (a, b) => a >= b, (a, b) => a > b];
const pv = (p) => p.f ? p.f() : p.v;

/* ---------- conditions ---------- */
function cond(c, g) {
  const { t, n, oi, p } = c, neg = !!(c.f2 & 1);
  if (t === -1) switch (n) {
    case -1: return true;
    case -7: { const l = g.inh; g.inh = run.tick; return l === undefined || (l !== run.tick - 1); }
    case -28: case -29: case -30: case -31: case -32: case -33: case -8: return CMP[p[1].cmp](GV[p[0].v] || 0, pv(p[1])) !== neg;
  } else if (t === -2) { if (n === -1) return playing(p[0].v) === neg; }
  else if (t === -3) { if (n === -1) return run.tick === 1; }
  else if (t === -4) switch (n) {
    case -1: return run.timer > p[0].v;
    case -3: case -7: if (c.done || run.timer < pv(p[0])) return false; c.done = true; return true;
    case -4: c.left = (c.left === undefined ? p[0].v : c.left) - TICK; if (c.left > 0) return false; c.left += p[0].v; return true;
    case -8: if (c.at === undefined) { c.at = run.timer + pv(p[0]); return false; } if (run.timer < c.at) return false; c.at += Math.max(TICK, pv(p[0])); return true;
  } else if (t === -6) switch (n) {
    case -4: { const q = p[0].oi, r = pick(q).filter((o) => under(o, mouse.x, mouse.y)); if (neg) return r.length === 0; sel.set(q, r); return r.length > 0; }
  } else if (t === 7 && n === -81) return filter(oi, (o) => CMP[p[0].cmp](o.val, pv(p[0])), neg);
  else if (t >= 2) switch (n) {
    case -1: return filter(oi, (o) => CMP[p[0].cmp](o.fr, pv(p[0])), neg);
    case -2: return filter(oi, (o) => o.ended && o.on === p[0].v, neg);
    case -3: return filter(oi, (o) => !o.ended && o.on === p[0].v, neg);
    case -17: return filter(oi, (o) => CMP[p[0].cmp](o.x, pv(p[0])), neg);
    case -16: return filter(oi, (o) => CMP[p[0].cmp](o.y, pv(p[0])), neg);
    case -28: return filter(oi, (o) => !o.vis, neg);
    case -29: return filter(oi, (o) => o.vis, neg);
    case -36: return filter(oi, (o) => CMP[p[1].cmp](o.strs[p[0].v] || '', pv(p[1])), neg);
    case -27: case -42: case -43: return filter(oi, (o) => CMP[p[1].cmp](o.vals[p[0].v] || 0, pv(p[1])), neg);
    case -25: if (p[0].c === 68) return filter(oi, (o) => !p[0].fm && p[0].vals.every(([i, op, v]) => CMP[op](o.vals[i] || 0, v)), neg);
  }
  warn('cond ' + t + ':' + n + ':' + (p[0] && p[0].c)); return false;
}

/* ---------- actions ---------- */
function go(i) { if (run.next === null) run.next = i; }
const scroll = (v, size, max) => Math.max(0, Math.min(max - size, Math.trunc(v) - size / 2));
function act(a) {
  const { t, n, oi, p } = a, P = (i) => pv(p[i]);
  if (t === -1) switch (n) {
    case 0: case 13: return;
    case 3: GV[p[0].c === 49 ? p[0].v : P(0) - 1] = P(1); return;
    case 27: case 28: case 29: case 30: GV[p[0].v] = P(1); return;
    case 31: GV[p[0].v] = (GV[p[0].v] || 0) + P(1); return;
    case 35: GV[p[0].v] = (GV[p[0].v] || 0) - P(1); return;
    case 6: run.on[p[0].id] = true; return;
    case 7: run.on[p[0].id] = false; return;
  } else if (t === -2) switch (n) {
    case 0: return play(p[0].v, -1, 1);
    case 4: return play(p[0].v, -1, P(1));
    case 11: return play(p[0].v, P(1) - 1, 1);
    case 12: return play(p[0].v, P(1) - 1, P(2));
    case 6: return stopSnd(p[0].v);
    case 17: return setVol(P(0) - 1, P(1));
    case 21: { const v = P(1); chan.forEach((q, i) => q && q.snd === p[0].v && setVol(i, v)); return; }
    case 30: clock[P(0) - 1] = true; return;
  } else if (t === -3) switch (n) {
    case 0: return go(run.frame + 1);
    case 2: return go(p[0].c === 26 ? G.fhandles[p[0].v] : P(0) - 1);
    case 4: return go(-1);
    case 8: run.wx = scroll(P(0), W, run.f.w); return;
    case 9: run.wy = scroll(P(0), H, run.f.h); return;
    case 14: if (run.tick > 1) full(true); return;
    case 15: full(false); return;
  } else if (t === -5 && n === 0) { const q = p[0].pos, b = q.oip !== 0xffff && one(q.oip); sel.set(p[0].oi, [make(p[0].oi, q.x + (b ? b.x : 0), q.y + (b ? b.y : 0), Math.max(0, q.layer))]); return; }
  else if (t === -6) { mouse.hidden = n === 0; return; }
  else if (t === -7) { score = P(0); return; }
  else if (t === 37) { const l = run.f.layers[P(0) - 1]; if (l) l.vis = n === 111; return; }
  else if (t === 34) { mouse.hand = n === 95; return; }
  else if (t >= 2) {
    const L = pick(oi); if (!L.length) return; const e = (f) => { for (const o of L) f(o); };
    if (t === 32) { if (n === 86) return e((o) => { o.file = P(0); }); if (n === 88) return e((o) => iniSet(o.file, P(0), P(1), P(2))); }
    if (t === 35) {
      if (n === 85) return e((o) => { for (const q of pick(p[0].oi)) if (!o.queue.includes(q)) o.queue.push(q); });
      if (n === 80) return e((o) => { const x = P(0), y = P(1), s = P(2) / 10; for (const q of o.queue) if (!q.dead) o.jobs.set(q, { x0: q.x, y0: q.y, x1: x, y1: y, s: 0, n: Math.max(1, Math.trunc(Math.hypot(q.x - x, q.y - y) / s)) }); o.queue = []; });
    }
    if (t === 7) { const lim = (o, v) => { o.val = Math.max(o.min, Math.min(o.max, v)); }; if (n === 80) return e((o) => lim(o, P(0))); if (n === 81) return e((o) => lim(o, o.val + P(0))); if (n === 82) return e((o) => lim(o, o.val - P(0))); }
    if (t === 3 && n === 84) return e((o) => { o.para = p[0].v; });
    switch (n) {
      case 1: { const q = p[0].pos; return e((o) => { o.x = q.x; o.y = q.y; }); }
      case 2: return e((o) => { o.x = Math.trunc(P(0)); });
      case 3: return e((o) => { o.y = Math.trunc(P(0)); });
      case 13: return e((o) => startMove(o, p[0].v));
      case 17: return e((o) => force(o, P(0)));
      case 24: return e((o) => { o.dead = true; });
      case 26: return e((o) => { o.vis = false; });
      case 27: return e((o) => { o.vis = true; });
      case 31: return e((o) => { o.vals[P(0)] = P(1); });
      case 32: return e((o) => { const i = P(0); o.vals[i] = (o.vals[i] || 0) + P(1); });
      case 33: return e((o) => { const i = P(0); o.vals[i] = (o.vals[i] || 0) - P(1); });
      case 39: return e((o) => { o.semi = Math.max(0, Math.min(128, P(0))); });
      case 49: return e((o) => { o.strs[p[0].v] = P(1); });
      case 62: return;
      case 63: return e((o) => { o.fx = P(0); });
      case 85: return e((o) => { o.sx = o.sy = Math.max(0, P(0)); });
      case 86: return e((o) => { o.sx = Math.max(0, P(0)); });
      case 87: return e((o) => { o.sy = Math.max(0, P(0)); });
      case 88: return e((o) => { o.ang = P(0); });
    }
  }
  warn('act ' + t + ':' + n);
}

/* ---------- event sheet ---------- */
const enabled = (g) => g.par.every((i) => run.on[i]);
function exec(g, from) { for (let i = from; i < g.c.length; i++) if (!cond(g.c[i], g)) return false; for (const a of g.a) act(a); return true; }
function fire(o, t, n, test) {
  for (const g of run.trig) { const c = g.c[0]; if (c.n !== n || c.t !== t || !matches(o, c.oi) || !enabled(g) || (test && !test(c))) continue; sel = new Map([[c.oi, [o]]]); exec(g, 1); }
}
function fireInput() {
  for (const k of mouse.keys.splice(0)) for (const g of run.trig) { const c = g.c[0]; if (c.t === -6 && c.n === -1 && c.p[0].v === k && enabled(g)) { sel = new Map(); exec(g, 1); } }
  for (const m of mouse.clicks.splice(0)) for (const g of run.trig) {
    const c = g.c[0]; if (c.t !== -6 || !enabled(g)) continue; sel = new Map();
    if (c.n === -7) { const r = all(c.p[1].oi).filter((o) => under(o, m.x, m.y)); if (r.length) { sel.set(c.p[1].oi, [r[r.length - 1]]); exec(g, 1); } }
    else if (c.n === -6) { const z = c.p[1].z, x = m.x + run.wx, y = m.y + run.wy; if (x >= z[0] && x < z[2] && y >= z[1] && y < z[3]) exec(g, 1); }
  }
}
const TRIG = new Set(['-6:-1', '-6:-7', '-6:-6', '2:-2', '2:-21']);
function compile(F) {
  if (F.done) return; F.done = true; F.groups = []; const st = []; let uid = 100000;
  for (const g of F.ev) {
    const h = g.c[0];
    if (h && h.t === -1 && h.n === -10) { const q = h.p[0], dup = F.start && q.id in F.start; const id = dup ? uid++ : q.id; (F.start = F.start || {})[id] = !(q.fl & 1); st.push(id); continue; }
    if (h && h.t === -1 && h.n === -11) { st.pop(); continue; }
    g.par = st.slice(); for (const x of g.c.concat(g.a)) for (const q of x.p) if (q.e) q.f = compileExpr(q.e); F.groups.push(g);
  }
  F.trig = F.groups.filter((g) => TRIG.has(g.c[0].t + ':' + g.c[0].n)); F.pre = F.groups.filter((g) => ['-3:-1', '-4:-3'].includes(g.c[0].t + ':' + g.c[0].n));
  const s = new Set(F.trig.concat(F.pre)); F.main = F.groups.filter((g) => !s.has(g));
}
function startFrame(i) {
  const F = G.frames[i]; if (!F) return quit(); compile(F); stopAll();
  Object.assign(run, { frame: i, f: F, objs: [], tick: 0, timer: 0, wx: 0, wy: 0, next: null, on: Object.assign({}, F.start), trig: F.trig });
  for (const g of F.groups) { g.inh = undefined; for (const c of g.c) { c.done = false; c.left = c.at = undefined; } }
  F.layers.forEach((l) => { l.vis = !!(l.fl & 16) && !(l.fl & 0x20000); });
  mouse.clicks = []; mouse.keys = []; mouse.hidden = mouse.hand = false;
  for (const n of F.inst) { const d = G.objects[n.oi]; if (d.flags2 === 6 || n.pt) continue; make(n.oi, n.x, n.y, n.layer); }
  tick(); draw();
  if (F.fin) { const cur = mk(W, H); cur.getContext('2d').drawImage(cv, 0, 0); trans = { t: 0, d: F.fin[0], a: F.fin[1] ? null : prevShot, b: cur }; }
}
function tick() {
  run.tick++; run.timer += TICK; const F = run.f;
  if (run.tick > 1) for (const o of run.objs.slice()) { if (o.dead) continue; if (o.type === 2) { move(o); animate(o); } else if (o.type === 35) moveIt(o); }
  fireInput();
  for (const g of F.pre) if (enabled(g)) { sel = new Map(); exec(g, 0); }
  for (const g of F.main) if (enabled(g)) { sel = new Map(); exec(g, 0); }
  if (run.objs.some((o) => o.dead)) run.objs = run.objs.filter((o) => !o.dead);
  if (run.next !== null) {
    const n = run.next; run.next = null; draw(); prevShot = mk(W, H); prevShot.getContext('2d').drawImage(cv, 0, 0);
    if (n >= 0 && F.fout) trans = { t: 0, d: F.fout[0], a: prevShot, b: null, then: n }; else if (n < 0) quit(); else startFrame(n);
  }
}

/* ---------- drawing ---------- */
const warp = mk(660, 480), wctx = warp.getContext('2d');
function drawImg(im, x, y, o) {
  const s = o.fx === 'Mono' ? mono(im) : im.bmp; ctx.globalAlpha = 1 - o.semi / 128; ctx.globalCompositeOperation = o.fx === 'Add' ? 'lighter' : 'source-over';
  if (o.sx === 1 && o.sy === 1 && !o.ang) ctx.drawImage(s, x - im.hx + im.tx, y - im.hy + im.ty);
  else { ctx.imageSmoothingEnabled = true; ctx.save(); ctx.translate(x, y); ctx.rotate(-o.ang * Math.PI / 180); ctx.scale(o.sx, o.sy); ctx.drawImage(s, im.tx - im.hx, im.ty - im.hy); ctx.restore(); }
}
const DIG = '0123456789-+.e';
function drawObj(o) {
  if (!o.vis || o.semi >= 128) return; const x = o.x + offX(o), y = o.y + offY(o), d = o.d;
  if (o.type === 1) { const im = IMG[d.img]; ctx.globalAlpha = 1 - o.semi / 128; ctx.globalCompositeOperation = 'source-over'; if (im) ctx.drawImage(im.bmp, x + im.tx, y + im.ty); }
  else if (o.type === 2) { const im = o.dd && IMG[o.dd.fr[o.fr]]; if (im) drawImg(im, x, y, o); }
  else if (o.type === 7 && d.ctr && d.ctr.fr) {
    ctx.globalAlpha = 1 - o.semi / 128; ctx.globalCompositeOperation = 'source-over'; let px = x;
    for (const ch of [...String(Math.trunc(o.val))].reverse()) { const im = IMG[d.ctr.fr[DIG.indexOf(ch)]]; if (!im) continue; px -= im.w; ctx.drawImage(im.bmp, px + im.tx, y - im.h + im.ty); }
  } else if (o.type === 3) {
    const q = d.paras[o.para]; if (!q) return; const f = G.fonts[q.font] || G.fonts[0];
    ctx.globalAlpha = 1 - o.semi / 128; ctx.globalCompositeOperation = 'source-over'; ctx.font = f.css; ctx.textBaseline = 'top'; ctx.fillStyle = `rgb(${q.col})`;
    const al = q.flags & 3; ctx.textAlign = al === 1 ? 'center' : al === 2 ? 'right' : 'left'; const tx = x + (al === 1 ? d.w / 2 : al === 2 ? d.w : 0);
    q.t.split(/\r?\n/).forEach((l, i) => ctx.fillText(l, tx, y + i * f.lh));
  } else if (o.type === 36) {
    const p = d.persp, X = o.x, Y = o.y; ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
    wctx.globalCompositeOperation = 'copy'; wctx.drawImage(cv, -X, -Y);
    for (let i = Math.max(0, -X); i <= p.w && X + i < W; i++) { const h = Math.max(1, Math.trunc(Math.sin((i - (p.w >> 1)) * Math.PI / p.w + Math.PI / 2) * p.zoom + p.h - p.zoom)); if (h !== p.h) ctx.drawImage(warp, i, (p.h >> 1) - (h >> 1), 1, h, X + i, Y, 1, p.h); }
    ctx.imageSmoothingEnabled = true;
  }
}
function draw() {
  const F = run.f; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgb(${F.bg})`; ctx.fillRect(0, 0, W, H);
  F.layers.forEach((l, i) => { if (!l.vis) return; for (const o of run.objs) if (o.layer === i && !o.dead) drawObj(o); });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const c = mouse.hidden ? 'none' : mouse.hand ? 'pointer' : 'default'; if (cv.style.cursor !== c) cv.style.cursor = c;
}
function drawTrans() {
  const k = Math.min(1, trans.t / trans.d); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (trans.b) { if (trans.a) ctx.drawImage(trans.a, 0, 0); ctx.globalAlpha = k; ctx.drawImage(trans.b, 0, 0); } else { ctx.globalAlpha = 1 - k; ctx.drawImage(trans.a, 0, 0); }
  ctx.globalAlpha = 1; if (k >= 1) { const n = trans.then; trans = null; if (n !== undefined) startFrame(n); }
}

/* ---------- loop, input, start screen ---------- */
let last = 0, acc = 0, live = false, manual = false;
function step() { if (trans) { trans.t += TICK; if (trans.t >= trans.d) drawTrans(); } else tick(); }
function loop(t) {
  if (!live) return; requestAnimationFrame(loop); if (manual) return; acc = Math.min(acc + t - last, 200); last = t; let n = false;
  while (acc >= TICK && live) { acc -= TICK; step(); n = true; } if (n && live) { if (trans) drawTrans(); else draw(); }
}
function full(on) { const el = document.documentElement; try { if (on && !document.fullscreenElement) el.requestFullscreen().catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen(); } catch (e) {} }
function quit() { live = false; stopAll(); if (document.fullscreenElement) document.exitFullscreen(); msg.textContent = 'Game closed'; btn.textContent = 'Play again'; btn.hidden = false; ui.hidden = false; }
function begin() { ui.hidden = true; for (let i = 0; i < GV.length; i++) GV[i] = G.gvals[i]; trans = null; prevShot = null; live = true; last = performance.now(); acc = 0; startFrame(0); requestAnimationFrame(loop); }
const cont = document.getElementById('cont'); let touch = false;
const showCont = () => { const f = run.f, need = live && touch && !trans && f && (f.enter === undefined ? (f.enter = f.trig.some((g) => g.c[0].t === -6 && g.c[0].n === -1 && g.c[0].p[0].v === 13)) : f.enter); if (cont.hidden === !!need) cont.hidden = !need; };
cont.onclick = () => { if (live) mouse.keys.push(13); };
addEventListener('pointerdown', (e) => { touch = e.pointerType === 'touch'; }, true); setInterval(showCont, 150);
const pos = (e) => { const r = cv.getBoundingClientRect(); mouse.x = Math.max(0, Math.min(W - 1, Math.floor((e.clientX - r.left) * W / r.width))); mouse.y = Math.max(0, Math.min(H - 1, Math.floor((e.clientY - r.top) * H / r.height))); };
addEventListener('pointermove', pos);
cv.addEventListener('pointerdown', (e) => { pos(e); if (e.button === 0) mouse.clicks.push({ x: mouse.x, y: mouse.y }); e.preventDefault(); });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (!live || e.repeat || e.ctrlKey || e.metaKey) return; const k = { Enter: 13, Escape: 27, Digit1: 49, Digit2: 50 }[e.code]; if (k) { mouse.keys.push(k); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => {
  if (!AC) return; const h = document.hidden; if (h) AC.suspend(); else AC.resume(); last = performance.now(); acc = 0;
  chan.forEach((p) => { if (p && p.el) { if (h) p.el.pause(); else p.el.play().catch(() => {}); } });
});
document.getElementById('imp').onchange = async (e) => { const r = []; for (const f of e.target.files) r.push(await importSave(f)); document.getElementById('impmsg').textContent = r.join(' '); e.target.value = ''; };
btn.onclick = async () => {
  btn.hidden = true; if (AC) return begin();
  AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.connect(AC.destination); AC.resume();
  const im = Object.keys(RAW.img), sn = Object.keys(RAW.snd), tot = im.length + sn.length; let n = 0; msg.textContent = 'Loading'; bar.parentNode.hidden = false;
  const up = () => { n++; bar.style.width = (100 * n / tot) + '%'; };
  try {
    await Promise.all(sn.map((s) => loadSound(s).then(up)));
    for (let i = 0; i < im.length; i += 8) await Promise.all(im.slice(i, i + 8).map((x) => loadImage(x).then(up)));
  } catch (e) { msg.textContent = 'Could not load the game: ' + e.message; return; }
  bar.parentNode.hidden = true; begin();
};
window.__game = { run, GV, mouse, chan, log, unknown, IMG, step: (n) => { for (let i = 0; i < n && live; i++) step(); if (live && !trans) draw(); }, manual: (v) => { manual = v; last = performance.now(); acc = 0; }, fast: (n) => { for (let i = 0; i < n && live; i++) step(); }, startFrame, obj: (oi) => run.objs.find((o) => o.oi === oi), trans: () => trans, live: () => live, draw };
})();
