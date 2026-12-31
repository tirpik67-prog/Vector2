/* GWYF Web v2 — Gamble With Your Friends browser prototype
   Three.js: procedural textures, shadows, 3D props (roulette wheel, slot reels, dealt cards),
   jointed characters with walk cycles, FPS movement, casino systems, four minigames, AI gamblers. */
'use strict';

// ---------------------------------------------------------------- constants & helpers
var $ = function (id) { return document.getElementById(id); };
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function fmt(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
function rnd(a, b) { return a + Math.random() * (b - a); }
function rndi(a, b) { return Math.floor(rnd(a, b + 1)); }

var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
var SUIT_CHARS = ['\u2660', '\u2665', '\u2666', '\u2663'];
var RED_NUMS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
var SLOT_SYMS = ['\uD83C\uDF52', '\uD83D\uDD14', '\u2B50', '\uD83D\uDC8E', '7\uFE0F\u20E3'];
var SLOT_PAY = { '\uD83C\uDF52': 5, '\uD83D\uDD14': 8, '\u2B50': 15, '\uD83D\uDC8E': 30, '7\uFE0F\u20E3': 77 };

// ---------------------------------------------------------------- audio
var AC = null, ambientOn = false;
function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } return AC; }
function beep(freq, dur, vol, type, when) {
  var a = audio(); if (!a) return;
  var t = a.currentTime + (when || 0);
  var o = a.createOscillator(), g = a.createGain();
  o.type = type || 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol || 0.08, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function startAmbient() {
  if (ambientOn) return;
  var a = audio(); if (!a) return;
  ambientOn = true;
  [96, 144, 192].forEach(function (f, i) {
    var o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.value = f; g.gain.value = 0.006 / (i + 1);
    o.connect(g); g.connect(a.destination); o.start();
  });
}
function sWin() { beep(660, 0.12, 0.09); beep(880, 0.18, 0.09, 'square', 0.12); beep(1320, 0.22, 0.07, 'triangle', 0.26); }
function sLose() { beep(300, 0.15, 0.08); beep(200, 0.22, 0.08, 'square', 0.13); }
function sClick() { beep(520, 0.05, 0.05); }
function sCard() { beep(760, 0.04, 0.04, 'triangle'); }
function sCash() { beep(980, 0.08, 0.07, 'triangle'); beep(1310, 0.12, 0.07, 'triangle', 0.08); }

// ---------------------------------------------------------------- state & save
var DAY_LEN = 300, QUOTA0 = 500, QUOTA_STEP = 1.6, VIP_AT = 2500, START_BANK = 200;
var STATE = { day: 1, phase: 'lobby', timeLeft: DAY_LEN, bank: START_BANK, quota: QUOTA0, tickets: 0, vip: false };
var LOOK = { suit: 0, skin: 0, acc: 0, hat: 'Top Hat', build: 'Normal' };
function save() {
  try { localStorage.setItem('gwyf-web-save', JSON.stringify({ day: STATE.day, bank: STATE.bank, tickets: STATE.tickets, vip: STATE.vip, look: LOOK })); } catch (e) {}
}
function load() {
  try {
    var d = JSON.parse(localStorage.getItem('gwyf-web-save'));
    if (d) {
      STATE.day = d.day || 1; STATE.bank = d.bank || 0; STATE.tickets = d.tickets || 0; STATE.vip = !!d.vip;
      if (d.look) LOOK = d.look;
    }
  } catch (e) {}
}
load();

// ---------------------------------------------------------------- palettes
var SUITS = ['#2a2c3e', '#962636', '#227458', '#c9a23a', '#503884', '#e4e4e4'];
var SUIT_NAMES = ['Midnight', 'Velvet Red', 'Emerald', 'Gold', 'Royal Purple', 'White Tux'];
var SKINS = ['#f8d8be', '#d6a684', '#a67254', '#684432'];
var ACCS = ['#e03e3e', '#3ea4e8', '#f6ce48', '#3ed28c', '#f6f6f6', '#202020'];
var ACC_NAMES = ['Crimson', 'Sky', 'Gold', 'Mint', 'Pearl', 'Onyx'];
var HATS = ['None', 'Top Hat', 'Bowler', 'Cap', 'Crown', 'Horns'];
var BUILDS = ['Slim', 'Normal', 'Chunky'];

// ---------------------------------------------------------------- renderer & scene
var canvas = $('c');
var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputEncoding = THREE.sRGBEncoding;
var scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1a);
scene.fog = new THREE.Fog(0x0b0e1a, 90, 300);
var camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.1, 800);
window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- procedural textures
function canvasTex(w, h, draw, rx, ry) {
  var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  var t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx || 1, ry || 1);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}
var TEX = {};
TEX.felt = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = '#1d6b47'; g.fillRect(0, 0, w, h);
  for (var i = 0; i < 4000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(170,255,200,0.06)'; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
}, 2, 2);
TEX.wood = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = '#6b4226'; g.fillRect(0, 0, w, h);
  for (var y = 0; y < h; y++) { var s = Math.random(); g.fillStyle = 'rgba(' + rndi(40, 95) + ',' + rndi(22, 55) + ',' + rndi(10, 28) + ',' + (0.25 + s * 0.4) + ')'; g.fillRect(0, y, w, 1 + (s > 0.8 ? 2 : 0)); }
  for (var k = 0; k < 14; k++) {
    g.strokeStyle = 'rgba(30,14,6,0.35)'; g.lineWidth = 1; g.beginPath();
    var y0 = rnd(0, h); g.moveTo(0, y0);
    g.bezierCurveTo(w * 0.3, y0 + rnd(-14, 14), w * 0.6, y0 + rnd(-14, 14), w, y0 + rnd(-6, 6)); g.stroke();
  }
}, 1, 1);
TEX.marble = canvasTex(512, 512, function (g, w, h) {
  g.fillStyle = '#ece6dc'; g.fillRect(0, 0, w, h);
  for (var k = 0; k < 22; k++) {
    g.strokeStyle = 'rgba(' + rndi(120, 170) + ',' + rndi(110, 150) + ',' + rndi(100, 140) + ',' + rnd(0.15, 0.45) + ')';
    g.lineWidth = rnd(0.8, 3.5); g.beginPath();
    var x0 = rnd(0, w), y0 = rnd(0, h);
    g.moveTo(x0, y0);
    g.bezierCurveTo(x0 + rnd(-200, 200), y0 + rnd(-80, 80), x0 + rnd(-200, 200), y0 + rnd(-80, 80), x0 + rnd(-260, 260), y0 + rnd(-260, 260));
    g.stroke();
  }
}, 3, 3);
TEX.carpet = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = '#6e1a2a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c9a04a'; g.lineWidth = 3;
  for (var x = -w; x <= 2 * w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.moveTo(x, h); g.lineTo(x + h, 0); g.stroke(); }
  g.fillStyle = 'rgba(201,160,74,0.5)';
  for (var a = 0; a < w; a += 64) for (var b = 0; b < h; b += 64) { g.beginPath(); g.arc(a + 32, b + 32, 5, 0, Math.PI * 2); g.fill(); }
}, 8, 6);
TEX.wall = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = '#2b1b33'; g.fillRect(0, 0, w, h);
  for (var x = 0; x < w; x += 16) { g.fillStyle = (x / 16) % 2 ? 'rgba(255,215,150,0.05)' : 'rgba(0,0,0,0.12)'; g.fillRect(x, 0, 16, h); }
  for (var i = 0; i < 1500; i++) { g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(rnd(0, w), rnd(0, h), 1, 1); }
}, 6, 3);
TEX.ceiling = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = '#1a1424'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4a3a5a'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = 'rgba(255,220,150,0.06)'; g.fillRect(40, 40, w - 80, h - 80);
}, 6, 6);
TEX.pave = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = '#3a3d48'; g.fillRect(0, 0, w, h);
  for (var i = 0; i < 3000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.05)'; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
  g.strokeStyle = '#2a2c34'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
}, 40, 40);
TEX.pin = canvasTex(64, 64, function (g, w, h) {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (var x = 0; x < w; x += 16) g.fillRect(x, 0, 3, h);
}, 2, 2);
TEX.sky = canvasTex(1024, 512, function (g, w, h) {
  var gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#05060f'); gr.addColorStop(1, '#1a1e3a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (var i = 0; i < 700; i++) { g.fillStyle = 'rgba(255,255,255,' + rnd(0.3, 1) + ')'; g.fillRect(rnd(0, w), rnd(0, h), rnd(1, 2.5), rnd(1, 2.5)); }
}, 1, 1);
TEX.layout = canvasTex(512, 256, function (g, w, h) {
  g.fillStyle = '#1d6b47'; g.fillRect(0, 0, w, h);
  var cw = w / 13, ch = h / 3;
  g.fillStyle = '#1a7a3a'; g.fillRect(0, 0, cw, h);
  g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('0', cw / 2, h / 2);
  for (var n = 1; n <= 36; n++) {
    var col = Math.floor((n - 1) / 3) + 1, row = 2 - ((n - 1) % 3);
    var x = col * cw, y = row * ch;
    g.fillStyle = RED_NUMS.indexOf(n) >= 0 ? '#8e3138' : '#141420';
    g.fillRect(x, y, cw, ch);
    g.strokeStyle = '#eaf5ea'; g.lineWidth = 2; g.strokeRect(x, y, cw, ch);
    g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.fillText('' + n, x + cw / 2, y + ch / 2);
  }
}, 1, 1);
TEX.reelStrip = canvasTex(128, 640, function (g, w, h) {
  for (var i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? '#f1ecd9' : '#e4dcc0'; g.fillRect(0, i * 128, w, 128);
    g.fillStyle = '#000'; g.font = '90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(SLOT_SYMS[i], w / 2, i * 128 + 66);
  }
}, 1, 0.2);
var cardTexCache = {};
function cardTex(r, s) {
  var key = r * 4 + s;
  if (!cardTexCache[key]) {
    cardTexCache[key] = canvasTex(128, 180, function (g, w, h) {
      g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#999'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
      var red = (s === 1 || s === 2);
      g.fillStyle = red ? '#c22' : '#111';
      g.font = 'bold 34px sans-serif'; g.textAlign = 'left'; g.fillText(RANKS[r], 10, 38);
      g.font = 'bold 48px sans-serif'; g.textAlign = 'center'; g.fillText(SUIT_CHARS[s], w / 2, h / 2 + 16);
    }, 1, 1);
  }
  return cardTexCache[key];
}
var cardBackTex = canvasTex(128, 180, function (g, w, h) {
  g.fillStyle = '#1a2a5a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d9a325'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16);
  for (var y = 16; y < h - 16; y += 18) for (var x = 16; x < w - 16; x += 18) {
    g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.closePath();
    g.fillStyle = 'rgba(217,163,37,0.5)'; g.fill();
  }
}, 1, 1);
function paintingTex(seed) {
  return canvasTex(256, 192, function (g, w, h) {
    var grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, ['#3a1c4a', '#1c3a4a', '#4a2c1c', '#1c4a2c'][seed % 4]);
    grad.addColorStop(1, ['#c9a04a', '#e0785a', '#5ab4ff', '#f6ce48'][seed % 4]);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (var i = 0; i < 14; i++) {
      g.fillStyle = 'rgba(' + rndi(0, 255) + ',' + rndi(0, 255) + ',' + rndi(0, 255) + ',0.35)';
      g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(10, 60), 0, Math.PI * 2); g.fill();
    }
  }, 1, 1);
}

// ---------------------------------------------------------------- materials & mesh helpers
var world = new THREE.Group(); scene.add(world);
var colliders = [], interactables = [], MAT_CACHE = {};
function addCollider(x0, x1, y0, y1, z0, z1) { colliders.push({ x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 }); }
function mat(c, o) {
  o = o || {};
  if (o.map) return new THREE.MeshStandardMaterial({ color: c, map: o.map, roughness: o.rough !== undefined ? o.rough : 0.8, metalness: o.metal || 0 });
  var key = c + '|' + [o.rough, o.metal, o.emit, o.ei, o.opacity].join(',');
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  var m = new THREE.MeshStandardMaterial({ color: c, roughness: o.rough !== undefined ? o.rough : 0.8, metalness: o.metal || 0 });
  if (o.emit !== undefined) { m.emissive = new THREE.Color(o.emit); m.emissiveIntensity = o.ei || 1; }
  if (o.opacity) { m.transparent = true; m.opacity = o.opacity; }
  MAT_CACHE[key] = m; return m;
}
function neon(c, i) { return mat(c, { emit: c, ei: i || 1.4, rough: 0.3 }); }
function place(mesh, x, y, z, o) {
  o = o || {};
  mesh.position.set(x, y, z);
  if (o.ry) mesh.rotation.y = o.ry;
  if (o.rx) mesh.rotation.x = o.rx;
  if (o.rz) mesh.rotation.z = o.rz;
  mesh.castShadow = !o.noShadow;
  mesh.receiveShadow = true;
  (o.parent || world).add(mesh);
  return mesh;
}
function box(w, h, d, x, y, z, m, o) {
  o = o || {};
  var mesh = place(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'number' ? mat(m) : m), x, y, z, o);
  if (!o.noCollide && !o.parent) {
    var c = Math.abs(Math.cos(o.ry || 0)), s = Math.abs(Math.sin(o.ry || 0));
    var hw = (w / 2) * c + (d / 2) * s, hd = (w / 2) * s + (d / 2) * c;
    addCollider(x - hw, x + hw, y - h / 2, y + h / 2, z - hd, z + hd);
  }
  return mesh;
}
function cyl(r, h, x, y, z, m, o) {
  o = o || {};
  var mesh = place(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), typeof m === 'number' ? mat(m) : m), x, y, z, o);
  if (o.collide) addCollider(x - r, x + r, y - h / 2, y + h / 2, z - r, z + r);
  return mesh;
}
function sph(r, x, y, z, m, o) {
  return place(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), typeof m === 'number' ? mat(m) : m), x, y, z, o);
}
function textPlane(text, w, h, fg, bg, x, y, z, ry, size) {
  var cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
  var cx = cv.getContext('2d');
  if (bg) { cx.fillStyle = bg; cx.fillRect(0, 0, 512, 128); }
  cx.font = 'bold ' + (size || 64) + 'px "Segoe UI", sans-serif';
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  cx.fillStyle = fg || '#ffd24a';
  cx.shadowColor = fg || '#ffd24a'; cx.shadowBlur = bg ? 0 : 18;
  cx.fillText(text, 256, 66);
  var tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
  var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  mesh.position.set(x, y, z); mesh.rotation.y = ry || 0;
  world.add(mesh); return mesh;
}
function mapMat(t, c, rough) { return mat(c || 0xffffff, { map: t, rough: rough !== undefined ? rough : 0.8 }); }

// ---------------------------------------------------------------- lights
scene.add(new THREE.HemisphereLight(0xbfd0ff, 0x3a2c38, 0.5));
scene.add(new THREE.AmbientLight(0x7a6a80, 0.45));
var sun = new THREE.DirectionalLight(0xfff0d8, 0.9);
sun.position.set(60, 110, 40); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -130; sun.shadow.camera.right = 130;
sun.shadow.camera.top = 130; sun.shadow.camera.bottom = -130;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 320;
sun.shadow.bias = -0.0006;
scene.add(sun);
var chandLights = [];
function addSpot(x, y, z, tx, tz) {
  var sp = new THREE.SpotLight(0xfff0d0, 0.9, 18, 0.55, 0.6, 1.4);
  sp.position.set(x, y, z); sp.target.position.set(tx, 1.3, tz);
  scene.add(sp); scene.add(sp.target);
}

// ---------------------------------------------------------------- environment
var sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 16), new THREE.MeshBasicMaterial({ map: TEX.sky, side: THREE.BackSide, fog: false }));
scene.add(sky);
var moon = new THREE.Mesh(new THREE.SphereGeometry(12, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff4d6, fog: false }));
moon.position.set(-150, 160, -200); scene.add(moon);
for (var bi = 0; bi < 42; bi++) {
  var bw = rnd(8, 22), bh = rnd(20, 90), ang = rnd(0, Math.PI * 2), dist = rnd(160, 230);
  var bx = Math.cos(ang) * dist, bz = Math.sin(ang) * dist;
  var bld = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), mat(0x12142a));
  bld.position.set(bx, bh / 2, bz); scene.add(bld);
  var strip = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, 0.8, bw + 0.2), neon([0xff4a6a, 0x4ac8ff, 0xffd24a, 0x7cf5a8][bi % 4], 1.2));
  strip.position.set(bx, bh * rnd(0.4, 0.9), bz); scene.add(strip);
}
var ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: TEX.pave, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; world.add(ground);

// dust motes in the light shafts
var MOTE_N = 350, moteGeo = new THREE.BufferGeometry(), moteArr = new Float32Array(MOTE_N * 3);
for (var mi = 0; mi < MOTE_N; mi++) { moteArr[mi * 3] = rnd(-40, 40); moteArr[mi * 3 + 1] = rnd(0, 9); moteArr[mi * 3 + 2] = rnd(-33, 25); }
moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(moteArr, 3));
var motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xffe2a8, size: 0.07, transparent: true, opacity: 0.45, depthWrite: false }));
scene.add(motes);

// ---------------------------------------------------------------- outdoor plaza
box(52, 0.12, 44, 0, 0.06, 46, mapMat(TEX.pave, 0x6a6e80, 0.9), { noCollide: true });
box(12, 0.14, 22, 0, 0.07, 36, mapMat(TEX.marble, 0xd8d4cc, 0.5), { noCollide: true });
cyl(4.5, 1.0, 0, 0.55, 56, mat(0x9aa0b0, { rough: 0.4, metal: 0.3 }), { collide: true });
cyl(3.6, 0.9, 0, 0.6, 56, neon(0x5ab4ff, 0.6), { noShadow: true });
cyl(0.5, 2.6, 0, 1.8, 56, neon(0x9fd9ff, 0.8));
sph(0.7, 0, 3.4, 56, neon(0xbfe8ff, 1.0), { noShadow: true });
// limo
var limoGroup = new THREE.Group(); world.add(limoGroup);
box(9, 1.1, 3.6, 0, 0.8, 32, mat(0x101014, { rough: 0.3, metal: 0.4 }));
box(5, 0.8, 3.2, 0, 1.75, 32, mat(0x14141c, { rough: 0.2, metal: 0.5 }), { noCollide: true });
[[-2.8, 34.1], [2.8, 34.1], [-2.8, 29.9], [2.8, 29.9]].forEach(function (p) {
  cyl(0.45, 0.4, p[0], 0.45, p[1], mat(0x111111, { rough: 0.9 }), { rz: Math.PI / 2, noCollide: true });
});
textPlane('ENTER CASINO  [E]', 5, 1, '#ffd24a', null, 0, 3.4, 32, 0);
[[-16, 52], [16, 52], [-16, 34], [16, 34], [-26, 44], [26, 44]].forEach(function (p) {
  var x = p[0], z = p[1];
  cyl(0.28, 6, x, 3, z, mat(0x5e442e, { rough: 0.9 }), { noCollide: true });
  for (var a = 0; a < 5; a++) {
    var r = a * Math.PI * 2 / 5;
    var frond = box(2.6, 0.1, 0.9, x + Math.cos(r) * 1.3, 6.1, z + Math.sin(r) * 1.3, mat(0x2a8c48, { rough: 0.7 }), { noCollide: true, ry: -r });
    frond.rotation.z = 0.4;
  }
});
// parked cars
[[32, 42, 0x962636], [36, 42, 0x3ea4e8], [32, 52, 0xf6f6f6], [36, 52, 0x202020]].forEach(function (c) {
  box(2.2, 0.9, 4.2, c[0], 0.75, c[1], mat(c[2], { rough: 0.35, metal: 0.4 }));
  box(1.9, 0.7, 2.2, c[0], 1.5, c[1] - 0.2, mat(0x1a1c24, { rough: 0.2, metal: 0.5 }), { noCollide: true });
});
// lamp posts
[[-22, 30], [22, 30], [-22, 62], [22, 62]].forEach(function (p) {
  cyl(0.12, 6, p[0], 3, p[1], mat(0x2a2a34, { metal: 0.5, rough: 0.5 }), { collide: true });
  sph(0.45, p[0], 6.2, p[1], neon(0xfff0c0, 1.6), { noShadow: true });
});

// ---------------------------------------------------------------- casino building
// interior x -42..42, z -34..26
box(86, 0.16, 62, 0, 0.08, -4, mapMat(TEX.marble, 0xffffff, 0.4), { noCollide: true });
box(86, 0.5, 8, 0, 0.25, 31, mat(0x1c1620), { noCollide: true });
var wallMat = mapMat(TEX.wall, 0xffffff, 0.9);
box(88, 9, 1, 0, 4.5, -34.5, wallMat);
box(1, 9, 62, -42.5, 4.5, -4, wallMat);
box(1, 9, 62, 42.5, 4.5, -4, wallMat);
box(37, 9, 1, -24.5, 4.5, 26.5, wallMat);
box(37, 9, 1, 24.5, 4.5, 26.5, wallMat);
box(88, 1.2, 1, 0, 8.6, 26.5, mat(0x241c2c), { noCollide: true });
// ceiling
var ceil = new THREE.Mesh(new THREE.PlaneGeometry(86, 62), mapMat(TEX.ceiling, 0xffffff, 0.9));
ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 9, -4); world.add(ceil);
// wood wainscot + gold crown molding
var wood = mapMat(TEX.wood, 0xffffff, 0.6), gold = mat(0xd9a325, { metal: 0.7, rough: 0.3 });
box(84, 1.1, 0.12, 0, 0.55, -33.92, wood, { noCollide: true });
box(0.12, 1.1, 60, -41.92, 0.55, -4, wood, { noCollide: true });
box(0.12, 1.1, 60, 41.92, 0.55, -4, wood, { noCollide: true });
box(84, 0.3, 0.3, 0, 8.55, -33.85, gold, { noCollide: true });
box(0.3, 0.3, 60, -41.85, 8.55, -4, gold, { noCollide: true });
box(0.3, 0.3, 60, 41.85, 8.55, -4, gold, { noCollide: true });
// neon trims & sign
box(84, 0.25, 0.25, 0, 8.2, -33.8, neon(0xff4a6a), { noCollide: true });
box(0.25, 0.25, 60, -41.8, 8.2, -4, neon(0x4ac8ff), { noCollide: true });
box(0.25, 0.25, 60, 41.8, 8.2, -4, neon(0x4ac8ff), { noCollide: true });
textPlane("JEFF BOOTH'S PARADISE", 30, 4, '#ffd24a', null, 0, 7.4, 25.8, Math.PI, 52);
textPlane('JEFF BOOTH\u2019S PARADISE', 26, 3.2, '#ff5a7a', '#16060a', 0, 11.5, -33.6, 0, 46);
box(26, 0.5, 0.6, 0, 13.4, -33.8, neon(0xffd24a), { noCollide: true });
// exit signs
[[-40, 25.9], [40, 25.9]].forEach(function (p) {
  box(2.2, 0.6, 0.12, p[0], 7.8, p[1], neon(0x3aff6a, 1.3), { noCollide: true });
});
// marble columns with capitals
[-28, 28].forEach(function (px) {
  [-26, 18].forEach(function (pz) {
    cyl(0.55, 8.2, px, 4.2, pz, mapMat(TEX.marble, 0xf2ece0, 0.4));
    box(1.5, 0.4, 1.5, px, 0.3, pz, mapMat(TEX.marble, 0xf2ece0, 0.4), { noCollide: true });
    box(1.5, 0.4, 1.5, px, 8.5, pz, mapMat(TEX.marble, 0xf2ece0, 0.4), { noCollide: true });
  });
});
// framed paintings
[[-30, -33.5, 0], [30, -33.5, 0], [41.4, -14, -Math.PI / 2], [41.4, 10, -Math.PI / 2]].forEach(function (p, i) {
  var ry = p[2];
  var off = (ry === 0) ? [0, 0, 0.08] : [-0.08, 0, 0];
  box(4.2, 3, 0.1, p[0] + (ry === 0 ? 0 : off[0]), 4.8, p[1] + (ry === 0 ? 0 : 0), gold, { noCollide: true, ry: ry });
  var pl = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.5), new THREE.MeshStandardMaterial({ map: paintingTex(i), roughness: 0.6 }));
  var nudge = (ry === 0) ? 0.07 : -0.07;
  pl.position.set(p[0] + (ry === 0 ? 0 : nudge), 4.8, p[1] + (ry === 0 ? nudge : 0));
  pl.rotation.y = ry === 0 ? 0 : Math.PI / 2 * -1 * -1;
  if (ry !== 0) pl.rotation.y = -Math.PI / 2;
  world.add(pl);
});
// chandeliers
function chandelier(x, z) {
  cyl(0.06, 3.4, x, 8.8, z, mat(0x242430, { metal: 0.6, rough: 0.4 }), { noShadow: true });
  sph(0.55, x, 6.8, z, neon(0xffd24a, 1.4), { noShadow: true });
  for (var i = 0; i < 4; i++) {
    var a = i * Math.PI / 2;
    sph(0.22, x + Math.cos(a) * 0.9, 6.45, z + Math.sin(a) * 0.9, neon(0xfff6dd, 1.5), { noShadow: true });
  }
  var l = new THREE.PointLight(0xffd9a0, 0.9, 28, 2); l.position.set(x, 6.6, z);
  scene.add(l); chandLights.push(l);
}
chandelier(-16, -8); chandelier(16, -8); chandelier(-16, 12); chandelier(16, 12);
// carpet
var carpet = new THREE.Mesh(new THREE.PlaneGeometry(40, 34), mapMat(TEX.carpet, 0xffffff, 0.95));
carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.17, -6); carpet.receiveShadow = true; world.add(carpet);

// ---------------------------------------------------------------- tables & stations
function table(x, z, w, d, topMat, baseY) {
  var by = baseY || 0;
  box(w, 1.25, d, x, by + 0.625, z, wood);
  box(w + 0.3, 0.12, d + 0.3, x, by + 1.2, z, mat(0x3a2418, { rough: 0.5 }), { noCollide: true });
  return box(w - 0.3, 0.05, d - 0.3, x, by + 1.275, z, topMat, { noCollide: true });
}
function chair(x, z, ry) {
  var g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.add(g);
  box(0.7, 0.12, 0.7, 0, 0.5, 0, mat(0x5e1e2e, { rough: 0.9 }), { parent: g, noCollide: true });
  box(0.7, 0.8, 0.1, 0, 0.92, -0.32, mat(0x5e1e2e, { rough: 0.9 }), { parent: g, noCollide: true });
  return g;
}
var feltMat = mapMat(TEX.felt, 0xffffff, 0.95);
// blackjack (-20,-8)
table(-20, -8, 6, 4.4, feltMat);
chair(-20, -6.2, 0); chair(-21.7, -6.2, 0); chair(-18.3, -6.2, 0);
textPlane('BLACKJACK  [E]', 4.5, 1, '#ffd24a', null, -20, 2.6, -8, 0);
addSpot(-20, 7.4, -8, -20, -8);
// roulette (0,-12)
table(0, -12, 6.4, 6.4, mapMat(TEX.layout, 0xffffff, 0.9));
textPlane('ROULETTE  [E]', 4.5, 1, '#ffd24a', null, 0, 3.0, -12, 0);
addSpot(0, 7.4, -12, 0, -12);
// plinko (22,-16 board)
box(6, 8.5, 0.6, 22, 4.25, -16, mat(0x1c1428, { rough: 0.6 }));
for (var dot = 0; dot < 18; dot++) sph(0.14, 19.3 + (dot % 6) * 1, 2.4 + Math.floor(dot / 6) * 2.2, -15.6, neon(0xffd24a, 1.2), { noShadow: true });
textPlane('PLINKO  [E]', 4.5, 1, '#ffd24a', null, 22, 9.4, -15.5, 0);
// slot machines (x -36, z -14/-6/2)
var slotReels = [], slotLevers = [], reelState = [];
for (var si = 0; si < 3; si++) {
  var sz = -14 + si * 8;
  box(2.2, 3.6, 1.8, -36, 1.8, sz, mat(0x7d8294, { metal: 0.6, rough: 0.35 }));
  box(2.2, 0.6, 1.82, -36, 3.9, sz, neon(0xffd24a, 1.1), { noCollide: true });
  box(1.6, 1.3, 0.05, -34.93, 2.6, sz, mat(0x07070c, { rough: 0.1, metal: 0.3 }), { noCollide: true });
  var rtex = [];
  [-0.5, 0, 0.5].forEach(function (dz, ri) {
    var t = TEX.reelStrip.clone(); t.repeat.set(1, 0.2); t.offset.y = 0;
    var reel = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), mapMat(t, 0xffffff, 0.4));
    reel.rotation.y = Math.PI / 2;
    reel.position.set(-34.9, 2.6, sz + dz);
    world.add(reel);
    slotReels.push(reel);
    reelState.push({ tex: t, off: 0, t: 0, target: 0 });
  });
  var lever = new THREE.Group(); lever.position.set(-34.6, 2.0, sz + 1.05); world.add(lever);
  var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 10), mat(0xc0c4d0, { metal: 0.8, rough: 0.2 }));
  rod.position.set(0, 0.45, 0); lever.add(rod);
  var knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), mat(0xc22, { rough: 0.3 })); knob.position.set(0, 0.95, 0); lever.add(knob);
  slotLevers.push(lever);
}
textPlane('SLOTS  [E]', 4, 1, '#ffd24a', null, -33.6, 4.8, -6, Math.PI / 2);
addSpot(-34, 7, -6, -34, -6);
// bar (30,16)
box(10, 1.1, 2, 30, 0.55, 16, wood);
box(10.4, 0.12, 2.4, 30, 1.16, 16, mapMat(TEX.marble, 0xffffff, 0.3), { noCollide: true });
box(9, 4.4, 0.5, 30, 3.2, 20.4, wood, { noCollide: true });
for (var b = 0; b < 7; b++) {
  var bc = [0x2a8c48, 0xa86a1c, 0x6a1c2c, 0x1c4a8c][b % 4];
  cyl(0.15, 0.7, 25.6 + b * 1.1, 4.1, 20.0, mat(bc, { rough: 0.2, opacity: 0.85 }), { noCollide: true });
  cyl(0.05, 0.3, 25.6 + b * 1.1, 4.6, 20.0, mat(bc, { rough: 0.2 }), { noCollide: true });
}
for (var gl = 0; gl < 4; gl++) cyl(0.12, 0.22, 27 + gl * 1.6, 1.36, 16.3, mat(0xbfe8ff, { rough: 0.05, opacity: 0.4 }), { noCollide: true });
for (var st = 0; st < 3; st++) {
  cyl(0.5, 0.12, 27.5 + st * 2.5, 1.1, 13.6, mat(0x7a1c28, { rough: 0.6 }), { noCollide: true });
  cyl(0.06, 1.0, 27.5 + st * 2.5, 0.55, 13.6, mat(0x181820, { metal: 0.6, rough: 0.3 }), { noCollide: true });
}
textPlane('BAR', 3, 1, '#ffd24a', null, 30, 5.8, 20.1, 0);

// VIP mezzanine (x -42..-6, z -34..-8, top y 5)
box(36, 0.5, 26, -24, 4.75, -21, mapMat(TEX.carpet, 0xffffff, 0.9));
box(36, 1, 0.4, -24, 5.5, -34, gold, { noCollide: true });
box(0.4, 1, 26, -42, 5.5, -21, gold, { noCollide: true });
box(36, 1, 0.4, -24, 5.5, -8, gold, { noCollide: true });
box(0.4, 1, 26, -6, 5.5, -21, gold, { noCollide: true });
for (var step = 0; step < 10; step++) {
  box(0.9, 0.5 * (step + 1), 4, 3 - step * 0.9, 0.25 * (step + 1), -4, mapMat(TEX.carpet, 0xffffff, 0.9));
}
// velvet rope blocking the VIP stairs
var vipRopeGroup = new THREE.Group(); world.add(vipRopeGroup);
var vipRopeCollider = { x0: 4.25, x1: 4.55, y0: 0, y1: 1.1, z0: -6, z1: -2 };
colliders.push(vipRopeCollider);
box(0.08, 0.08, 4, 4.4, 1.0, -4, mat(0x8e1020, { rough: 0.9 }), { parent: vipRopeGroup, noCollide: true });
[-6, -2].forEach(function (zz) {
  cyl(0.12, 1.1, 4.4, 0.55, zz, mat(0xd9a325, { metal: 0.8, rough: 0.3 }), { parent: vipRopeGroup, noCollide: true });
  sph(0.16, 4.4, 1.15, zz, mat(0xd9a325, { metal: 0.8, rough: 0.3 }), { parent: vipRopeGroup, noCollide: true });
});
textPlane('VIP FLOOR \u2014 REACH $' + VIP_AT, 8, 1.6, '#ffd24a', '#1c1004', 4.4, 2.6, -4, Math.PI / 2);
textPlane('VIP MEZZANINE', 10, 1.6, '#ffd24a', null, -24, 7.2, -8.2, 0);
table(-30, -26, 6, 4.4, mapMat(TEX.felt, 0x9a2a5a, 0.95), 5.0);
table(-14, -26, 6, 4.4, feltMat, 5.0);
chair(-30, -24.2, 0, 0); chair(-14, -24.2, 0);
textPlane('VIP ROULETTE  [E]', 5, 1, '#ff9fc8', null, -30, 7.4, -26, 0);
textPlane('VIP BLACKJACK  [E]', 5, 1, '#ffd24a', null, -14, 7.4, -26, 0);
var vipLight = new THREE.PointLight(0xc9a0ff, 0.8, 30, 2); vipLight.position.set(-24, 8, -21); scene.add(vipLight);
if (STATE.vip) { world.remove(vipRopeGroup); colliders.splice(colliders.indexOf(vipRopeCollider), 1); }

// map bounds
addCollider(-120, 120, 0, 30, -122, -120); addCollider(-120, 120, 0, 30, 118, 120);
addCollider(-122, -120, 0, 30, -120, 120); addCollider(120, 122, 0, 30, -120, 120);

// ---------------------------------------------------------------- 3D roulette wheel
var rouletteWheel = new THREE.Group(); rouletteWheel.position.set(0, 1.33, -12); world.add(rouletteWheel);
var rWheelSpin = 0;
cyl(0.92, 0.1, 0, 0.05, 0, mat(0x5a3a1c, { rough: 0.4, metal: 0.2 }), { parent: rouletteWheel });
for (var pk = 0; pk < 37; pk++) {
  var num = pk === 0 ? 0 : pk; // pocket order = sequence index
  var a = pk / 37 * Math.PI * 2;
  var pcol = (pk === 0) ? 0x1d7a46 : (RED_NUMS.indexOf(pk) >= 0 ? 0x8e3138 : 0x14141c);
  box(0.12, 0.1, 0.2, Math.cos(a) * 0.72, 0.13, Math.sin(a) * 0.72, mat(pcol, { rough: 0.4 }), { parent: rouletteWheel, ry: -a, noShadow: true });
}
cyl(0.16, 0.3, 0, 0.2, 0, mat(0xd9a325, { metal: 0.8, rough: 0.25 }), { parent: rouletteWheel });
for (var sp = 0; sp < 6; sp++) {
  var sa = sp / 6 * Math.PI * 2;
  box(0.7, 0.04, 0.05, Math.cos(sa) * 0.36, 0.1, Math.sin(sa) * 0.36, mat(0xc0c4d0, { metal: 0.7, rough: 0.3 }), { parent: rouletteWheel, ry: -sa, noShadow: true });
}

// ---------------------------------------------------------------- dealt cards (blackjack)
var bjGroup = new THREE.Group(); world.add(bjGroup);
function showTableCards(ph, dh, hideHole) {
  while (bjGroup.children.length) bjGroup.remove(bjGroup.children[0]);
  function spawn(c, x, z, up) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.48),
      new THREE.MeshStandardMaterial({ map: up ? cardTex(c.r, c.s) : cardBackTex, roughness: 0.5 }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 1.34, z); m.receiveShadow = true;
    bjGroup.add(m);
  }
  ph.forEach(function (c, i) { spawn(c, -20 + (i - (ph.length - 1) / 2) * 0.42, -7.0, true); });
  dh.forEach(function (c, i) { spawn(c, -20 + (i - (dh.length - 1) / 2) * 0.42, -9.0, !(hideHole && i === 1)); });
}

// ---------------------------------------------------------------- dust & sound helpers done; characters
function buildGambler(colors, hat, build) {
  var g = new THREE.Group();
  var bw = build === 'Slim' ? 0.82 : (build === 'Chunky' ? 1.3 : 1);
  var suitM = new THREE.MeshStandardMaterial({ color: colors.suit, map: TEX.pin, roughness: 0.65 });
  var pantsM = new THREE.MeshStandardMaterial({ color: colors.suit, map: TEX.pin, roughness: 0.7 });
  pantsM.color.multiplyScalar(0.6);
  var shirtM = mat(0xf4f1ea, { rough: 0.6 }), accM = mat(colors.acc, { rough: 0.4 });
  var skinM = mat(colors.skin, { rough: 0.55 }), eyeM = mat(0x14141c, { rough: 0.3 });
  var shoeM = mat(0x101014, { rough: 0.3, metal: 0.2 });
  function part(geo, m, x, y, z, parent) {
    var mm = new THREE.Mesh(geo, m); mm.position.set(x, y, z); mm.castShadow = true;
    (parent || g).add(mm); return mm;
  }
  part(new THREE.BoxGeometry(0.62 * bw, 0.74, 0.34 * bw), suitM, 0, 1.16, 0);
  part(new THREE.BoxGeometry(0.2, 0.6, 0.02), shirtM, 0, 1.16, -0.175 * bw);
  part(new THREE.BoxGeometry(0.08, 0.5, 0.03), accM, 0, 1.12, -0.19 * bw);
  part(new THREE.BoxGeometry(0.56 * bw, 0.14, 0.3 * bw), accM, 0, 1.5, 0);

  var legL = new THREE.Group(); legL.position.set(-0.17 * bw, 0.8, 0); g.add(legL);
  var legR = new THREE.Group(); legR.position.set(0.17 * bw, 0.8, 0); g.add(legR);
  part(new THREE.BoxGeometry(0.24 * bw, 0.8, 0.26 * bw), pantsM, 0, -0.4, 0, legL);
  part(new THREE.BoxGeometry(0.24 * bw, 0.8, 0.26 * bw), pantsM, 0, -0.4, 0, legR);
  part(new THREE.BoxGeometry(0.26, 0.12, 0.42), shoeM, 0, -0.74, -0.06, legL);
  part(new THREE.BoxGeometry(0.26, 0.12, 0.42), shoeM, 0, -0.74, -0.06, legR);

  var armL = new THREE.Group(); armL.position.set(-0.42 * bw, 1.5, 0); g.add(armL);
  var armR = new THREE.Group(); armR.position.set(0.42 * bw, 1.5, 0); g.add(armR);
  part(new THREE.BoxGeometry(0.16, 0.68, 0.18), suitM, 0, -0.34, 0, armL);
  part(new THREE.BoxGeometry(0.16, 0.68, 0.18), suitM, 0, -0.34, 0, armR);
  part(new THREE.BoxGeometry(0.15, 0.15, 0.15), skinM, 0, -0.76, 0, armL);
  part(new THREE.BoxGeometry(0.15, 0.15, 0.15), skinM, 0, -0.76, 0, armR);

  var head = new THREE.Group(); head.position.set(0, 1.66, 0); g.add(head);
  part(new THREE.SphereGeometry(0.235, 20, 16), skinM, 0, 0, 0, head);
  part(new THREE.SphereGeometry(0.032, 8, 6), eyeM, -0.08, 0.04, -0.21, head);
  part(new THREE.SphereGeometry(0.032, 8, 6), eyeM, 0.08, 0.04, -0.21, head);
  part(new THREE.BoxGeometry(0.12, 0.03, 0.02), eyeM, 0, -0.08, -0.225, head);
  part(new THREE.SphereGeometry(0.03, 8, 6), skinM, 0, -0.01, -0.24, head);
  part(new THREE.SphereGeometry(0.05, 8, 6), skinM, -0.23, 0, 0, head);
  part(new THREE.SphereGeometry(0.05, 8, 6), skinM, 0.23, 0, 0, head);

  var hatM = mat(0x18181e, { rough: 0.35 });
  if (hat === 'Top Hat') {
    part(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 20), hatM, 0, 0.21, 0, head);
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.34, 20), hatM, 0, 0.37, 0, head);
    part(new THREE.CylinderGeometry(0.175, 0.175, 0.06, 20), accM, 0, 0.26, 0, head);
  } else if (hat === 'Bowler') {
    part(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 20), hatM, 0, 0.2, 0, head);
    part(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hatM, 0, 0.21, 0, head);
  } else if (hat === 'Cap') {
    part(new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), suitM, 0, 0.16, 0, head);
    part(new THREE.BoxGeometry(0.3, 0.04, 0.22), accM, 0, 0.2, -0.26, head);
  } else if (hat === 'Crown') {
    var crownM = mat(0xf5c84a, { metal: 0.8, rough: 0.25 });
    part(new THREE.CylinderGeometry(0.21, 0.21, 0.16, 20), crownM, 0, 0.26, 0, head);
    for (var c = 0; c < 4; c++) { var ca = c * Math.PI / 2; part(new THREE.BoxGeometry(0.06, 0.14, 0.06), crownM, Math.cos(ca) * 0.16, 0.39, Math.sin(ca) * 0.16, head); }
  } else if (hat === 'Horns') {
    var hornM = mat(0xb41e28, { rough: 0.5 });
    var hl = part(new THREE.CylinderGeometry(0.02, 0.06, 0.24, 8), hornM, -0.16, 0.26, 0, head); hl.rotation.z = 0.5;
    var hr = part(new THREE.CylinderGeometry(0.02, 0.06, 0.24, 8), hornM, 0.16, 0.26, 0, head); hr.rotation.z = -0.5;
  }
  return { group: g, armL: armL, armR: armR, legL: legL, legR: legR, head: head };
}
// pose helpers: walk cycle, celebrate, lose head-shake
function poseGambler(p, t, speed, phase, celebrate, lose) {
  var s = Math.min(speed / 6.3, 1);
  var sw = Math.sin(t * 9 + phase) * 0.75 * s;
  p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
  p.armL.rotation.x = -sw * 0.8; p.armR.rotation.x = sw * 0.8;
  if (celebrate) { p.armL.rotation.x = -2.7; p.armR.rotation.x = -2.7; }
  p.head.rotation.y = lose ? Math.sin(t * 22) * 0.35 : 0;
  return Math.abs(Math.sin(t * 9 + phase)) * 0.05 * s + (celebrate ? Math.abs(Math.sin(t * 8)) * 0.5 : 0);
}

// ---------------------------------------------------------------- player
var player = { pos: new THREE.Vector3(0, 0, 44), vel: new THREE.Vector3(), yaw: 0, pitch: 0, grounded: true, speed: 0, body: null, parts: null };
var PR = 0.42, PH = 1.75, EYE = 1.7, STEP_H = 0.56;
function buildPlayerBody() {
  if (player.body) scene.remove(player.body);
  var made = buildGambler({ suit: SUITS[LOOK.suit], skin: SKINS[LOOK.skin], acc: ACCS[LOOK.acc] }, LOOK.hat, LOOK.build);
  player.body = made.group; player.parts = made;
  scene.add(player.body);
}
buildPlayerBody();

// ---------------------------------------------------------------- input
var keys = {}, locked = false, menuOpen = false, started = false;
document.addEventListener('keydown', function (e) {
  keys[e.code] = true;
  if (!started) return;
  if (e.code === 'KeyE') tryInteract();
  if (e.code === 'KeyT') openCustomize();
  if (e.code === 'KeyM') toggleAdmin();
  if (e.code === 'KeyH') openHelp();
  if (e.code === 'F3') { e.preventDefault(); toggleDebug(); }
  if (e.code === 'KeyR') respawn();
});
document.addEventListener('keyup', function (e) { keys[e.code] = false; });
canvas.addEventListener('click', function () { if (started && !menuOpen && !locked) canvas.requestPointerLock(); });
document.addEventListener('pointerlockchange', function () { locked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', function (e) {
  if (!locked) return;
  player.yaw -= e.movementX * 0.0023;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0023));
});

// ---------------------------------------------------------------- movement physics
function overlapsPlayer(c) {
  return player.pos.x + PR > c.x0 && player.pos.x - PR < c.x1 &&
         player.pos.z + PR > c.z0 && player.pos.z - PR < c.z1 &&
         player.pos.y + PH > c.y0 && player.pos.y < c.y1;
}
function movePlayer(dt) {
  if (menuOpen) { player.vel.x = 0; player.vel.z = 0; return; }
  var sprint = keys.ShiftLeft || keys.ShiftRight;
  var maxSpd = (LOOK.build === 'Chunky' ? 5.6 : (LOOK.build === 'Slim' ? 7.0 : 6.3)) * (sprint ? 1.5 : 1);
  var f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  var s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  var sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  var dx = (-sin * f + cos * s), dz = (-cos * f - sin * s);
  var len = Math.sqrt(dx * dx + dz * dz);
  if (len > 0) { dx /= len; dz /= len; }
  var accel = player.grounded ? 42 : 14;
  player.vel.x += dx * accel * dt; player.vel.z += dz * accel * dt;
  var hs = Math.sqrt(player.vel.x * player.vel.x + player.vel.z * player.vel.z);
  if (hs > maxSpd) { player.vel.x *= maxSpd / hs; player.vel.z *= maxSpd / hs; }
  if (len === 0 && player.grounded) { var damp = Math.exp(-11 * dt); player.vel.x *= damp; player.vel.z *= damp; }
  if (keys.Space && player.grounded) {
    player.vel.y = 8.8 * (LOOK.build === 'Chunky' ? 0.92 : (LOOK.build === 'Slim' ? 1.06 : 1));
    player.grounded = false; sClick();
  }
  player.vel.y -= 24 * dt;

  var axes = [['x', player.vel.x * dt], ['z', player.vel.z * dt]];
  for (var a = 0; a < 2; a++) {
    var axis = axes[a][0], delta = axes[a][1];
    if (delta === 0) continue;
    player.pos[axis] += delta;
    for (var i = 0; i < colliders.length; i++) {
      var c = colliders[i];
      if (!overlapsPlayer(c)) continue;
      var rise = c.y1 - player.pos.y;
      if (rise > 0 && rise <= STEP_H && player.vel.y <= 0.01) { player.pos.y = c.y1; continue; }
      player.pos[axis] -= delta;
      player.vel[axis] = 0;
      break;
    }
  }
  player.pos.y += player.vel.y * dt;
  var ground = 0;
  for (var gi = 0; gi < colliders.length; gi++) {
    var gc = colliders[gi];
    if (player.pos.x + PR * 0.8 > gc.x0 && player.pos.x - PR * 0.8 < gc.x1 &&
        player.pos.z + PR * 0.8 > gc.z0 && player.pos.z - PR * 0.8 < gc.z1 &&
        gc.y1 <= player.pos.y + STEP_H && gc.y1 > ground) ground = gc.y1;
  }
  if (player.pos.y <= ground && player.vel.y <= 0) { player.pos.y = ground; player.vel.y = 0; player.grounded = true; }
  else player.grounded = false;
  if (player.pos.y < -30) respawn();
  player.speed = Math.sqrt(player.vel.x * player.vel.x + player.vel.z * player.vel.z);
}
function respawn() {
  player.pos.set(0, 0, 44); player.vel.set(0, 0, 0);
  toast('Respawned at the plaza');
}
function updateCamera(dt, t) {
  player.body.position.set(player.pos.x, player.pos.y + poseGambler(player.parts, t, player.speed, 0, false, false), player.pos.z);
  player.body.rotation.y = player.yaw;
  player.body.visible = player.pitch > 0.45;
  var sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  var bob = player.grounded ? Math.sin(t * 9.5) * Math.min(player.speed / 6.3, 1) * 0.05 : 0;
  camera.position.set(player.pos.x - sin * 0.18, player.pos.y + EYE + bob, player.pos.z - cos * 0.18);
  var targetFov = (keys.ShiftLeft || keys.ShiftRight) && player.speed > 4 ? 84 : 76;
  camera.fov += (targetFov - camera.fov) * Math.min(1, 8 * dt);
  camera.updateProjectionMatrix();
  var dir = new THREE.Vector3(-sin * Math.cos(player.pitch), Math.sin(player.pitch), -cos * Math.cos(player.pitch));
  camera.lookAt(camera.position.clone().add(dir));
}

// ---------------------------------------------------------------- AI gamblers
var AI_NAMES = ['RICKY', 'LOLA', 'DICE'];
var aiList = [];
var waypoints = [[-20, -4], [0, -6], [-30, -6], [16, -6], [26, 8], [0, 12], [-14, 16], [10, -20], [-24, 14]];
function spawnAI() {
  if (aiList.length) return;
  for (var i = 0; i < AI_NAMES.length; i++) {
    var colors = { suit: SUITS[rndi(0, SUITS.length - 1)], skin: SKINS[rndi(0, 3)], acc: ACCS[rndi(0, ACCS.length - 1)] };
    var made = buildGambler(colors, HATS[rndi(0, HATS.length - 1)], BUILDS[rndi(0, 2)]);
    var w = waypoints[i];
    var ai = {
      name: AI_NAMES[i], parts: made, body: made.group,
      pos: new THREE.Vector3(w[0], 0, w[1] + 4), target: null, timer: Math.random() * 4,
      betT: 6 + Math.random() * 10, speed: 2.1 + Math.random() * 0.9, vy: 0, phase: Math.random() * 6,
      celebrate: 0, lose: 0
    };
    scene.add(made.group);
    aiList.push(ai);
  }
}
function updateAI(dt, t) {
  for (var i = 0; i < aiList.length; i++) {
    var ai = aiList[i];
    ai.betT -= dt;
    if (ai.celebrate > 0) ai.celebrate -= dt;
    if (ai.lose > 0) ai.lose -= dt;
    if (ai.betT <= 0 && STATE.phase === 'day') {
      ai.betT = 8 + Math.random() * 12;
      var stake = Math.min(20 + rndi(0, 11) * 10, STATE.bank + 60);
      var games = ['BLACKJACK', 'ROULETTE', 'SLOTS', 'PLINKO'];
      var g = games[rndi(0, 3)];
      var won = Math.random() < 0.45;
      if (stake > 0) changeBank(won ? stake : -stake);
      if (won) ai.celebrate = 1.6; else ai.lose = 1.2;
      if (Math.random() < 0.55) {
        toast(ai.name + (won ? ' won ' + fmt(stake) + ' at ' + g + ' \uD83C\uDF40' : ' lost ' + fmt(stake) + ' at ' + g + ' \uD83D\uDC80'), won ? 'win' : 'lose');
        if (won) { ai.vy = 6; sWin(); } else sLose();
      }
    }
    if (!ai.target && ai.timer <= 0) {
      var w = waypoints[rndi(0, waypoints.length - 1)];
      ai.target = new THREE.Vector3(w[0] + rnd(-3, 3), 0, w[1] + rnd(-3, 3));
    }
    var speedNow = 0;
    if (ai.target) {
      var d = new THREE.Vector3().subVectors(ai.target, ai.pos); d.y = 0;
      if (d.length() < 0.6) { ai.target = null; ai.timer = 1.5 + Math.random() * 4; }
      else {
        d.normalize();
        ai.pos.x += d.x * ai.speed * dt; ai.pos.z += d.z * ai.speed * dt;
        ai.body.rotation.y = Math.atan2(-d.x, -d.z);
        speedNow = ai.speed;
      }
    } else ai.timer -= dt;
    ai.vy -= 20 * dt; ai.pos.y += ai.vy * dt;
    if (ai.pos.y < 0) { ai.pos.y = 0; ai.vy = 0; }
    var bob = poseGambler(ai.parts, t, speedNow, ai.phase, ai.celebrate > 0, ai.lose > 0);
    ai.body.position.set(ai.pos.x, ai.pos.y + bob, ai.pos.z);
  }
}

// ---------------------------------------------------------------- bank & systems
var shownBank = 0;
function pulseEl(id) { var e = $(id); if (!e) return; e.classList.remove('pulse'); void e.offsetWidth; e.classList.add('pulse'); }
function changeBank(n) {
  STATE.bank = Math.max(0, STATE.bank + Math.round(n));
  if (n !== 0) pulseEl('tBank');
  if (!STATE.vip && STATE.bank >= VIP_AT) {
    STATE.vip = true;
    world.remove(vipRopeGroup);
    var idx = colliders.indexOf(vipRopeCollider); if (idx >= 0) colliders.splice(idx, 1);
    toast('VIP MEZZANINE UNLOCKED! High-stakes tables open \uD83C\uDFBA', 'win'); sCash();
  }
  save(); updateHUD();
}
function addTickets(n) { STATE.tickets = Math.max(0, STATE.tickets + n); save(); updateHUD(); }
function quotaFor(day) { return Math.floor(QUOTA0 * Math.pow(QUOTA_STEP, day - 1)); }
function startDay() {
  STATE.phase = 'day'; STATE.timeLeft = DAY_LEN; STATE.quota = quotaFor(STATE.day);
  updateHUD();
  toast('DAY ' + STATE.day + ' \u2014 hit ' + fmt(STATE.quota) + ' in 5:00 or the loan shark visits \u{1F408}');
  sClick();
}
function endDay() {
  if (STATE.phase !== 'day') return;
  STATE.phase = 'result';
  var met = STATE.bank >= STATE.quota;
  if (met) { addTickets(3); sWin(); } else { addTickets(1); sLose(); }
  $('resTitle').textContent = met ? 'QUOTA MET \u2705' : 'QUOTA MISSED \u274C';
  $('resTitle').style.color = met ? '#7cf5a8' : '#ff8f8f';
  $('resText').innerHTML = met
    ? 'The loan shark tips his hat. Bank: ' + fmt(STATE.bank) + ' &mdash; +3 Tickets (total ' + STATE.tickets + ').<br>Quota next day: ' + fmt(quotaFor(STATE.day + 1))
    : 'He takes a souvenir finger. Bank: ' + fmt(STATE.bank) + ' / needed ' + fmt(STATE.quota) + '.<br>+1 pity Ticket (total ' + STATE.tickets + '). Quota next day: ' + fmt(quotaFor(STATE.day + 1));
  $('result').classList.remove('hidden');
  menuOpen = true; document.exitPointerLock && document.exitPointerLock();
  save();
}
$('resBtn').addEventListener('click', function () {
  STATE.day++; STATE.phase = 'day'; STATE.timeLeft = DAY_LEN; STATE.quota = quotaFor(STATE.day);
  $('result').classList.add('hidden'); menuOpen = false;
  canvas.requestPointerLock(); save(); updateHUD();
  toast('DAY ' + STATE.day + ' \u2014 quota ' + fmt(STATE.quota)); sClick();
});

// ---------------------------------------------------------------- interact
var nearStation = null;
interactables.push({ key: 'blackjack', name: 'PLAY BLACKJACK', x: -20, y: 1, z: -8, r: 3.6 });
interactables.push({ key: 'roulette', name: 'PLAY ROULETTE', x: 0, y: 1, z: -12, r: 3.8 });
interactables.push({ key: 'slots', name: 'PLAY SLOTS', x: -35.2, y: 1.5, z: -6, r: 5 });
interactables.push({ key: 'plinko', name: 'PLAY PLINKO', x: 22, y: 1.5, z: -13.5, r: 3.8 });
interactables.push({ key: 'vipbj', name: 'VIP BLACKJACK (min $100)', x: -14, y: 6, z: -26, r: 3.6, vip: true });
interactables.push({ key: 'vipr', name: 'VIP ROULETTE (min $100)', x: -30, y: 6, z: -26, r: 3.6, vip: true });
interactables.push({ key: 'limo', name: 'LIMO \u2014 END DAY EARLY', x: 0, y: 1, z: 32, r: 3.6 });
function updateInteract() {
  nearStation = null;
  if (menuOpen) { $('prompt').style.display = 'none'; return; }
  var best = 1e9;
  for (var i = 0; i < interactables.length; i++) {
    var it = interactables[i];
    if (it.vip && !STATE.vip) continue;
    var dx = player.pos.x - it.x, dz = player.pos.z - it.z, dy = player.pos.y - it.y;
    var d = Math.sqrt(dx * dx + dz * dz + dy * dy);
    if (d < it.r && d < best) { best = d; nearStation = it; }
  }
  var p = $('prompt');
  if (nearStation) { p.textContent = '[E]  ' + nearStation.name; p.style.display = 'block'; }
  else p.style.display = 'none';
}
function tryInteract() { if (!menuOpen && nearStation) openGame(nearStation.key, nearStation.name); }

// ---------------------------------------------------------------- modal plumbing
function openModal(title) {
  $('gTitle').textContent = title;
  $('modal').classList.remove('hidden');
  $('gBody').innerHTML = '';
  menuOpen = true;
  document.exitPointerLock && document.exitPointerLock();
}
function closeModal() {
  $('modal').classList.add('hidden');
  $('gBody').innerHTML = '';
  menuOpen = false;
  if (started) canvas.requestPointerLock();
}
$('gClose').addEventListener('click', closeModal);
function showBanner(text, win) {
  var b = $('gBody'); if (!b) return;
  var d = el('div', win ? 'bannerWin' : 'bannerLose', text);
  b.appendChild(d);
  setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2600);
}
function chipsRow(container, values, onPick) {
  var row = el('div', 'chips'), btns = [];
  values.forEach(function (v) {
    var b = el('button', 'chip', fmt(v));
    b.addEventListener('click', function () {
      btns.forEach(function (x) { x.classList.remove('sel'); });
      b.classList.add('sel'); sClick(); onPick(v);
    });
    btns.push(b); row.appendChild(b);
  });
  container.appendChild(row);
  if (btns[0]) btns[0].classList.add('sel');
  return { row: row, btns: btns };
}

// ---------------------------------------------------------------- BLACKJACK
function drawCard() { return { r: rndi(0, 12), s: rndi(0, 3) }; }
function handVal(cards) {
  var total = 0, aces = 0;
  cards.forEach(function (c) { var v = Math.min(c.r + 1, 10); if (c.r === 0) { v = 11; aces++; } total += v; });
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}
function renderCards(container, cards, hideSecond) {
  container.innerHTML = '';
  cards.forEach(function (c, i) {
    var face = RANKS[c.r] + SUIT_CHARS[c.s];
    container.appendChild(el('span', 'card' + ((c.s === 1 || c.s === 2) ? ' red' : ''), (hideSecond && i === 1) ? '\u{1F0A0}' : face));
  });
}
function gameBlackjack(vip) {
  var minBet = vip ? 100 : 10;
  openModal(vip ? 'VIP BLACKJACK' : 'BLACKJACK');
  var b = $('gBody');
  var money = el('div', 'money', 'BANK: ' + fmt(STATE.bank) + '   (blackjack pays 3:2)');
  b.appendChild(money);
  var bet = minBet;
  var chips = chipsRow(b, vip ? [100, 250, 500, 1000] : [10, 25, 50, 100, 250], function (v) { bet = Math.max(minBet, v); });
  var pCards = el('div', 'cards'), dCards = el('div', 'cards');
  var msg = el('div', 'msg', 'Place a bet and deal.');
  var rowBtns = el('div');
  var dealB = el('button', 'actBtn', 'DEAL'), hitB = el('button', 'actBtn', 'HIT'), standB = el('button', 'actBtn red', 'STAND');
  hitB.disabled = standB.disabled = true;
  rowBtns.appendChild(dealB); rowBtns.appendChild(hitB); rowBtns.appendChild(standB);
  b.appendChild(el('div', '', 'Dealer:')); b.appendChild(dCards);
  b.appendChild(el('div', '', 'You:')); b.appendChild(pCards);
  b.appendChild(msg); b.appendChild(rowBtns);
  var ph = [], dh = [], playing = false;
  function setBtns() {
    dealB.disabled = playing; hitB.disabled = !playing; standB.disabled = !playing;
    chips.btns.forEach(function (x) { x.disabled = playing; });
  }
  function refreshWorld(hide) { showTableCards(ph, dh, hide); }
  function finish() {
    playing = false; setBtns();
    while (handVal(dh) < 17) { dh.push(drawCard()); }
    renderCards(dCards, dh); refreshWorld(false);
    var pv = handVal(ph), dv = handVal(dh);
    if (pv > 21) { msg.textContent = 'BUST! You lose ' + fmt(bet) + '.'; showBanner('BUST', false); sLose(); }
    else if (dv > 21) { changeBank(bet * 2); msg.textContent = 'Dealer busts! You win ' + fmt(bet) + '.'; showBanner('DEALER BUSTS!', true); sWin(); }
    else if (pv > dv) { changeBank(bet * 2); msg.textContent = pv + ' vs ' + dv + ' \u2014 you win ' + fmt(bet) + '.'; showBanner('YOU WIN ' + fmt(bet), true); sWin(); }
    else if (pv < dv) { msg.textContent = dv + ' vs ' + pv + ' \u2014 dealer wins ' + fmt(bet) + '.'; showBanner('DEALER WINS', false); sLose(); }
    else { changeBank(bet); msg.textContent = 'Push at ' + pv + '. Bet returned.'; sClick(); }
    money.textContent = 'BANK: ' + fmt(STATE.bank) + '   (blackjack pays 3:2)';
  }
  dealB.addEventListener('click', function () {
    if (STATE.bank < bet) { msg.textContent = 'Bank too low for that bet.'; return; }
    playing = true; setBtns(); changeBank(-bet);
    ph = [drawCard(), drawCard()]; dh = [drawCard(), drawCard()];
    renderCards(pCards, ph); renderCards(dCards, dh, true); refreshWorld(true);
    msg.textContent = 'Hit or stand?'; sCard(); sCard();
    if (handVal(ph) === 21) {
      renderCards(dCards, dh); refreshWorld(false);
      var pay = Math.floor(bet * 2.5);
      changeBank(pay); msg.textContent = 'BLACKJACK! Paid ' + fmt(pay - bet) + '.'; showBanner('BLACKJACK!', true); sWin();
      playing = false; setBtns();
    }
  });
  hitB.addEventListener('click', function () {
    ph.push(drawCard()); renderCards(pCards, ph); refreshWorld(true); sCard();
    if (handVal(ph) > 21) { renderCards(dCards, dh); finish(); }
    else if (handVal(ph) === 21) finish();
  });
  standB.addEventListener('click', function () { finish(); });
}

// ---------------------------------------------------------------- ROULETTE
function gameRoulette(vip) {
  var minBet = vip ? 100 : 10;
  openModal(vip ? 'VIP ROULETTE' : 'ROULETTE');
  var b = $('gBody');
  var money = el('div', 'money', 'BANK: ' + fmt(STATE.bank));
  b.appendChild(money);
  var bet = minBet;
  chipsRow(b, vip ? [100, 250, 500, 1000] : [10, 25, 50, 100, 250], function (v) { bet = Math.max(minBet, v); });
  var mode = null, num = null;
  var out = el('div', 'wheelOut', '\u2014'); b.appendChild(out);
  var msg = el('div', 'msg', 'Pick a color/type or an exact number.');
  var types = el('div', 'chips');
  var grid = el('div', 'rouletteGrid');
  function markSel(parent, btn) { Array.prototype.forEach.call(parent.children, function (c) { c.classList.remove('sel'); }); if (btn) btn.classList.add('sel'); }
  [['RED'], ['BLACK'], ['ODD'], ['EVEN'], ['LOW 1-18'], ['HIGH 19-36']].forEach(function (t) {
    var bt = el('button', 'chip', t[0]);
    bt.addEventListener('click', function () { mode = t[0]; num = null; markSel(types, bt); markSel(grid, null); sClick(); });
    types.appendChild(bt);
  });
  b.appendChild(types);
  for (var n = 0; n <= 36; n++) {
    (function (n) {
      var cls = n === 0 ? 'rNum grn' : (RED_NUMS.indexOf(n) >= 0 ? 'rNum red' : 'rNum blk');
      var nb = el('button', cls, '' + n);
      nb.addEventListener('click', function () { num = n; mode = 'NUM'; markSel(types, null); markSel(grid, nb); sClick(); });
      grid.appendChild(nb);
    })(n);
  }
  b.appendChild(grid);
  b.appendChild(msg);
  var spinB = el('button', 'actBtn', 'SPIN'); b.appendChild(spinB);
  spinB.addEventListener('click', function () {
    if (mode === null) { msg.textContent = 'Pick something first.'; return; }
    if (STATE.bank < bet) { msg.textContent = 'Bank too low.'; return; }
    spinB.disabled = true; changeBank(-bet);
    rWheelSpin = 2.4;
    var ticks = 0;
    var iv = setInterval(function () {
      out.textContent = '' + rndi(0, 36);
      out.style.color = ['#ff5a5a', '#ffffff', '#5aff8a'][ticks % 3];
      beep(400 + ticks * 30, 0.03, 0.03); ticks++;
      if (ticks > 12) {
        clearInterval(iv);
        var result = rndi(0, 36);
        out.textContent = '' + result;
        out.style.color = result === 0 ? '#5aff8a' : (RED_NUMS.indexOf(result) >= 0 ? '#ff5a5a' : '#ffffff');
        var won = 0;
        if (mode === 'NUM' && num === result) won = bet * 36;
        else if (mode === 'RED' && RED_NUMS.indexOf(result) >= 0) won = bet * 2;
        else if (mode === 'BLACK' && result !== 0 && RED_NUMS.indexOf(result) < 0) won = bet * 2;
        else if (mode === 'ODD' && result !== 0 && result % 2 === 1) won = bet * 2;
        else if (mode === 'EVEN' && result !== 0 && result % 2 === 0) won = bet * 2;
        else if (mode === 'LOW 1-18' && result >= 1 && result <= 18) won = bet * 2;
        else if (mode === 'HIGH 19-36' && result >= 19) won = bet * 2;
        if (won) { changeBank(won); msg.textContent = result + ' \u2014 you win ' + fmt(won - bet) + '!'; showBanner('WINNER \u2014 ' + fmt(won - bet), true); sWin(); }
        else { msg.textContent = result + ' \u2014 house takes ' + fmt(bet) + '.'; showBanner('HOUSE WINS', false); sLose(); }
        money.textContent = 'BANK: ' + fmt(STATE.bank);
        spinB.disabled = false;
      }
    }, 70);
  });
}

// ---------------------------------------------------------------- SLOTS
function gameSlots() {
  openModal('SLOTS');
  var b = $('gBody');
  var money = el('div', 'money', 'BANK: ' + fmt(STATE.bank));
  b.appendChild(money);
  var bet = 10;
  chipsRow(b, [10, 25, 50, 100], function (v) { bet = v; });
  var cells = [];
  var row = el('div', 'slotRow');
  for (var i = 0; i < 3; i++) { var c = el('div', 'slotCell', SLOT_SYMS[0]); row.appendChild(c); cells.push(c); }
  b.appendChild(row);
  var msg = el('div', 'msg', 'Match 3 to hit the pay table.');
  var spinB = el('button', 'actBtn', 'SPIN'); b.appendChild(spinB);
  b.appendChild(msg);
  b.appendChild(el('div', 'payTable', '3\u00D7 \uD83C\uDF52=5 \uD83D\uDD14=8 \u2B50=15 \uD83D\uDC8E=30 7\uFE0F\u20E3=77 \u2014 any pair pays 1.5\u00D7'));
  spinB.addEventListener('click', function () {
    if (STATE.bank < bet) { msg.textContent = 'Bank too low.'; return; }
    spinB.disabled = true; changeBank(-bet); beep(300, 0.08, 0.06);
    var finals = [rndi(0, 4), rndi(0, 4), rndi(0, 4)];
    for (var r = 0; r < 3; r++) { reelState[si3(r)].t = 1.0 + 0.4 * r; reelState[si3(r)].target = finals[r]; }
    slotLevers[0].rotation.z = 0; // lever animation is handled in the loop
    leverT = 0.5;
    var done = 0;
    cells.forEach(function (c) { c.classList.add('spinning'); });
    cells.forEach(function (c, idx) {
      var ticks = 8 + idx * 7;
      var iv = setInterval(function () {
        c.textContent = SLOT_SYMS[rndi(0, 4)];
        beep(500 + idx * 120, 0.02, 0.02, 'triangle');
        ticks--;
        if (ticks <= 0) {
          clearInterval(iv); c.classList.remove('spinning');
          c.textContent = SLOT_SYMS[finals[idx]];
          done++;
          if (done === 3) {
            var s0 = SLOT_SYMS[finals[0]], s1 = SLOT_SYMS[finals[1]], s2 = SLOT_SYMS[finals[2]];
            if (s0 === s1 && s1 === s2) {
              changeBank(bet * SLOT_PAY[s0]); msg.textContent = 'JACKPOT ' + s0 + s0 + s0 + ' \u2014 ' + fmt(bet * SLOT_PAY[s0]) + '!';
              showBanner('JACKPOT!', true); sWin();
            } else if (s0 === s1 || s1 === s2 || s0 === s2) {
              changeBank(Math.floor(bet * 1.5)); msg.textContent = 'Pair \u2014 paid ' + fmt(Math.floor(bet * 1.5)) + '.'; sCash();
            } else { msg.textContent = 'No luck. ' + fmt(bet) + ' gone.'; showBanner('NO LUCK', false); sLose(); }
            money.textContent = 'BANK: ' + fmt(STATE.bank);
            spinB.disabled = false;
          }
        }
      }, 60);
    });
  });
}
function si3(r) { return r; } // reel index (3 reels per cabinet share the reelState array indexing)
var leverT = 0, leverIdx = 0;

// ---------------------------------------------------------------- PLINKO
function gamePlinko() {
  openModal('PLINKO');
  var b = $('gBody');
  var money = el('div', 'money', 'BANK: ' + fmt(STATE.bank));
  b.appendChild(money);
  var bet = 10;
  chipsRow(b, [10, 25, 50, 100], function (v) { bet = v; });
  var wrap = el('div', 'plinkoWrap');
  var cv = document.createElement('canvas'); cv.width = 340; cv.height = 400;
  cv.style.border = '2px solid #3a3a4c'; cv.style.borderRadius = '10px'; cv.style.background = '#101018';
  wrap.appendChild(cv); b.appendChild(wrap);
  var msg = el('div', 'msg', 'Drop a ball. Buckets: 10x 5x 1.5x 0.5x 0.2x 0.5x 1.5x 5x 10x');
  var dropB = el('button', 'actBtn', 'DROP \u2014 ' + fmt(10)); b.appendChild(dropB);
  b.appendChild(msg);
  var cx = cv.getContext('2d');
  var MULTS = [10, 5, 1.5, 0.5, 0.2, 0.5, 1.5, 5, 10];
  var BUCKET_COLORS = ['#ff5a5a', '#ff9a4a', '#ffd24a', '#7cf5a8', '#5ab4ff', '#7cf5a8', '#ffd24a', '#ff9a4a', '#ff5a5a'];
  var pegs = [];
  for (var r = 0; r < 9; r++) for (var pcol = 0; pcol < (r % 2 === 0 ? 8 : 7); pcol++) pegs.push({ x: 30 + pcol * 40 + (r % 2 === 0 ? 0 : 20), y: 50 + r * 30 });
  var balls = [], flash = null, flashT = 0;
  dropB.addEventListener('click', function () {
    if (STATE.bank < bet) { msg.textContent = 'Bank too low.'; return; }
    changeBank(-bet); beep(600, 0.06, 0.06);
    balls.push({ x: 150 + Math.random() * 40, y: 20, vx: (Math.random() - 0.5) * 1.4, vy: 0, bet: bet });
    msg.textContent = 'Ball dropped for ' + fmt(bet) + '...';
  });
  function step() {
    if ($('gTitle').textContent !== 'PLINKO') return;
    cx.clearRect(0, 0, 340, 400);
    for (var i = 0; i < pegs.length; i++) { cx.beginPath(); cx.arc(pegs[i].x, pegs[i].y, 4, 0, 7); cx.fillStyle = '#8a8aa8'; cx.fill(); }
    for (var bkt = 0; bkt < 9; bkt++) {
      cx.fillStyle = BUCKET_COLORS[bkt]; cx.fillRect(10 + bkt * 36.7, 372, 33, 24);
      cx.fillStyle = '#101018'; cx.font = 'bold 12px sans-serif'; cx.textAlign = 'center';
      cx.fillText(MULTS[bkt] + 'x', 10 + bkt * 36.7 + 16.5, 388);
    }
    if (flash !== null && flashT > 0) { cx.strokeStyle = '#ffffff'; cx.lineWidth = 3; cx.strokeRect(10 + flash * 36.7, 372, 33, 24); flashT -= 1; }
    for (var bi = balls.length - 1; bi >= 0; bi--) {
      var ball = balls[bi];
      ball.vy += 0.35; ball.x += ball.vx; ball.y += ball.vy;
      if (ball.x < 14) { ball.x = 14; ball.vx = Math.abs(ball.vx) * 0.8; }
      if (ball.x > 326) { ball.x = 326; ball.vx = -Math.abs(ball.vx) * 0.8; }
      for (var pi = 0; pi < pegs.length; pi++) {
        var peg = pegs[pi];
        var dx = ball.x - peg.x, dy = ball.y - peg.y, dd = Math.sqrt(dx * dx + dy * dy);
        if (dd < 9 && dd > 0.01) {
          var nx = dx / dd, ny = dy / dd;
          var dot = ball.vx * nx + ball.vy * ny;
          ball.vx = (ball.vx - 2 * dot * nx) * 0.72 + (Math.random() - 0.5) * 0.9;
          ball.vy = (ball.vy - 2 * dot * ny) * 0.72;
          ball.x = peg.x + nx * 9.2; ball.y = peg.y + ny * 9.2;
          beep(700 + Math.random() * 500, 0.02, 0.02, 'triangle');
        }
      }
      cx.beginPath(); cx.arc(ball.x, ball.y, 6, 0, 7); cx.fillStyle = '#ffd24a'; cx.fill();
      if (ball.y >= 366) {
        var idx = Math.max(0, Math.min(8, Math.floor((ball.x - 10) / 36.7)));
        var win = Math.floor(ball.bet * MULTS[idx]);
        flash = idx; flashT = 60;
        if (win > 0) {
          changeBank(win);
          msg.textContent = 'Landed in ' + MULTS[idx] + 'x \u2014 ' + fmt(win) + '!' + (win < ball.bet ? ' ouch.' : '');
          if (win >= ball.bet) { sWin(); showBanner('+' + fmt(win - ball.bet), true); } else sLose();
        } else { msg.textContent = 'Landed in 0.2x \u2014 ' + fmt(win) + '. Rough.'; sLose(); }
        money.textContent = 'BANK: ' + fmt(STATE.bank);
        balls.splice(bi, 1);
      }
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------- LIMO, game router, help
function limoAction() {
  if (STATE.phase !== 'day') { toast('The limo waits for the day to start.'); return; }
  if (STATE.bank >= STATE.quota) { toast('Quota secured \u2014 bailing early!', 'win'); endDay(); }
  else toast('Quota not met yet (' + fmt(STATE.bank) + ' / ' + fmt(STATE.quota) + '). The driver laughs at you.');
}
function openGame(key) {
  if (key === 'limo') { limoAction(); return; }
  sClick();
  if (key === 'blackjack') gameBlackjack(false);
  else if (key === 'vipbj') gameBlackjack(true);
  else if (key === 'roulette') gameRoulette(false);
  else if (key === 'vipr') gameRoulette(true);
  else if (key === 'slots') gameSlots();
  else if (key === 'plinko') gamePlinko();
}
function openHelp() {
  if (!started) return;
  openModal('HOW TO PLAY');
  $('gBody').innerHTML =
    '<div class="helpList">' +
    '<h3>THE LOOP</h3>Each day is <b>5:00</b>. Hit the <b>quota</b> in the shared bank or the loan shark visits. Quota grows every day.' +
    '<h3>SHARED BANK</h3>Every bet, win and loss from you <i>and</i> your AI friends hits the same bank.' +
    '<h3>TICKETS & VIP</h3>Quota met = +3 Tickets. Missed = +1 pity Ticket. Reach <b>$2,500</b> to open the VIP mezzanine.' +
    '<h3>CONTROLS</h3><span class="keycap">WASD</span> move &nbsp; <span class="keycap">Shift</span> sprint &nbsp; <span class="keycap">Space</span> jump<br>' +
    '<span class="keycap">E</span> play station &nbsp; <span class="keycap">T</span> customize &nbsp; <span class="keycap">R</span> respawn<br>' +
    '<span class="keycap">M</span> admin &nbsp; <span class="keycap">F3</span> debug &nbsp; <span class="keycap">H</span> this help &nbsp; <span class="keycap">Esc</span> free mouse' +
    '</div>';
}

// ---------------------------------------------------------------- HUD
function updateHUD() {
  $('tDay').textContent = 'DAY ' + STATE.day + ' | ' + STATE.phase.toUpperCase();
  var t = Math.max(0, Math.ceil(STATE.timeLeft));
  $('tTime').textContent = Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2);
  $('tQuota').textContent = 'QUOTA ' + fmt(STATE.quota);
  $('tTix').textContent = 'TIX ' + STATE.tickets + ' | ' + (STATE.vip ? 'VIP OPEN' : 'VIP ' + fmt(VIP_AT));
}
function toast(text, kind) {
  var box = $('toasts');
  while (box.children.length >= 4) box.removeChild(box.firstChild);
  var t = el('div', 'toast' + (kind ? ' ' + kind : ''), text);
  box.appendChild(t);
  setTimeout(function () { t.style.opacity = '0'; t.style.transition = 'opacity 0.5s'; }, 3600);
  setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 4200);
}
$('helpBtn').addEventListener('click', openHelp);

// ---------------------------------------------------------------- customize (start screen / T)
function buildSwatches(rowId, items, key, colors) {
  var row = $(rowId); row.innerHTML = '';
  items.forEach(function (item, idx) {
    var s = el('button', 'swatch');
    if (colors) s.style.background = colors[idx]; else s.textContent = item;
    if (LOOK[key] === idx || LOOK[key] === item) s.classList.add('sel');
    s.addEventListener('click', function () {
      Array.prototype.forEach.call(row.children, function (c) { c.classList.remove('sel'); });
      s.classList.add('sel'); sClick();
      LOOK[key] = colors ? idx : item;
      save();
    });
    row.appendChild(s);
  });
}
function refreshSwatches() {
  buildSwatches('suitRow', SUIT_NAMES, 'suit', SUITS);
  buildSwatches('skinRow', ['A', 'B', 'C', 'D'], 'skin', SKINS);
  buildSwatches('accRow', ACC_NAMES, 'acc', ACCS);
  buildSwatches('hatRow', HATS, 'hat', null);
  buildSwatches('buildRow', BUILDS, 'build', null);
}
refreshSwatches();
function openCustomize() {
  if (!started) return;
  refreshSwatches();
  $('start').classList.remove('hidden');
  $('playBtn').textContent = 'APPLY LOOK';
  menuOpen = true;
  document.exitPointerLock && document.exitPointerLock();
}
$('playBtn').addEventListener('click', function () {
  audio(); startAmbient(); sCash();
  buildPlayerBody();
  $('start').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (!started) {
    started = true;
    spawnAI();
    startDay();
    setTimeout(function () { toast('Walk to a table or machine and press E to gamble', 'win'); }, 1500);
    setTimeout(function () { toast('Press H anytime for rules. AI gamblers are betting too.'); }, 6000);
  } else { menuOpen = false; canvas.requestPointerLock(); toast('Looking sharp.'); }
  updateHUD();
});

// ---------------------------------------------------------------- admin
function toggleAdmin() {
  var a = $('admin');
  a.classList.toggle('hidden');
  if (!a.classList.contains('hidden')) { menuOpen = true; document.exitPointerLock && document.exitPointerLock(); buildAdmin(); }
  else if (started && $('modal').classList.contains('hidden') && $('result').classList.contains('hidden') && $('start').classList.contains('hidden')) { menuOpen = false; canvas.requestPointerLock(); }
}
$('aClose').addEventListener('click', toggleAdmin);
function buildAdmin() {
  var b = $('aBody'); b.innerHTML = '';
  function ab(label, wide, fn) {
    var bt = el('button', 'actBtn' + (wide ? ' wide' : ''), label);
    bt.style.width = wide ? '100%' : 'auto';
    bt.addEventListener('click', fn); b.appendChild(bt);
  }
  ab('+ $500', false, function () { changeBank(500); sCash(); });
  ab('+ $5,000', false, function () { changeBank(5000); sCash(); });
  ab('Bank = 0', false, function () { STATE.bank = 0; save(); updateHUD(); sLose(); });
  ab('+10 Tickets', false, function () { addTickets(10); sCash(); });
  ab('Unlock VIP', true, function () { if (!STATE.vip) changeBank(VIP_AT); else toast('VIP already open'); });
  ab('Skip Day', true, function () { if (STATE.phase === 'day') STATE.timeLeft = 1; });
  ab('Respawn', true, function () { respawn(); });
  ab('RESET SAVE', true, function () {
    try { localStorage.removeItem('gwyf-web-save'); } catch (e) {}
    STATE.day = 1; STATE.bank = START_BANK; STATE.tickets = 0; STATE.vip = false;
    if (colliders.indexOf(vipRopeCollider) < 0) colliders.push(vipRopeCollider);
    world.add(vipRopeGroup);
    save(); updateHUD(); toast('Save wiped. Back to Day 1.'); sLose();
  });
}

// ---------------------------------------------------------------- debug
var dbgOn = false, fps = 0, frames = 0, fpsT = 0;
function toggleDebug() { dbgOn = !dbgOn; $('debug').classList.toggle('hidden', !dbgOn); }

// ---------------------------------------------------------------- main loop
var clock = new THREE.Clock();
function updateSlotsAndWheel(dt) {
  if (rWheelSpin > 0) {
    rWheelSpin -= dt;
    rouletteWheel.rotation.y += dt * (2 + 14 * Math.max(0, Math.min(1, rWheelSpin)));
  }
  for (var r = 0; r < reelState.length; r++) {
    var R = reelState[r];
    if (R.t > 0) {
      R.t -= dt;
      if (R.t > 0) R.off = (R.off + dt * (2.2 + Math.min(R.t, 1) * 2)) % 1;
      else R.off = 1 - (R.target + 1) / 5;
      R.tex.offset.y = R.off;
    }
  }
  if (leverT > 0) { leverT -= dt; slotLevers[0].rotation.z = leverT > 0 ? -0.8 : 0; }
}
var camOrbit = 0;
function loop() {
  requestAnimationFrame(loop);
  var dt = Math.min(clock.getDelta(), 0.05);
  var t = clock.elapsedTime;
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
  var pos = moteGeo.attributes.position.array;
  for (var mi = 0; mi < MOTE_N; mi++) {
    pos[mi * 3 + 1] += dt * 0.03 + Math.sin(t * 0.5 + mi) * dt * 0.01;
    if (pos[mi * 3 + 1] > 9) pos[mi * 3 + 1] = 0;
  }
  moteGeo.attributes.position.needsUpdate = true;
  updateSlotsAndWheel(dt);
  shownBank += (STATE.bank - shownBank) * Math.min(1, dt * 6);
  $('tBank').textContent = 'BANK ' + fmt(shownBank);
  if (!started) {
    camOrbit += dt * 0.12;
    camera.position.set(Math.sin(camOrbit) * 46, 20, Math.cos(camOrbit) * 46 + 8);
    camera.lookAt(0, 3, 0);
    updateAI(dt, t);
    renderer.render(scene, camera);
    return;
  }
  if (STATE.phase === 'day') {
    STATE.timeLeft -= dt;
    if (STATE.timeLeft <= 0) endDay();
    updateHUD();
  }
  movePlayer(dt);
  updateAI(dt, t);
  updateInteract();
  updateCamera(dt, t);
  if (dbgOn) {
    $('debug').textContent =
      'FPS    ' + fps +
      '\nPOS    ' + player.pos.x.toFixed(1) + ', ' + player.pos.y.toFixed(1) + ', ' + player.pos.z.toFixed(1) +
      '\nSPEED  ' + player.speed.toFixed(1) + (player.grounded ? '  grounded' : '  air') +
      '\nDAY    ' + STATE.day + ' ' + STATE.phase + ' ' + Math.ceil(STATE.timeLeft) + 's' +
      '\nBANK   ' + fmt(STATE.bank) + ' / quota ' + fmt(STATE.quota) +
      '\nTIX    ' + STATE.tickets + '  VIP ' + STATE.vip +
      '\nAI     ' + aiList.length + ' gamblers';
  }
  renderer.render(scene, camera);
}
updateHUD();
loop();
