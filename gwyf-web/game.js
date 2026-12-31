/* GWYF Web — Gamble With Your Friends browser prototype
   Three.js scene + FPS movement + casino systems + playable minigames + AI gamblers. */
'use strict';

// ---------------------------------------------------------------- helpers
var $ = function (id) { return document.getElementById(id); };
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function fmt(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

// ---------------------------------------------------------------- audio (tiny synth)
var AC = null;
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
function sWin() { beep(660, 0.12, 0.09); beep(880, 0.18, 0.09, 'square', 0.12); }
function sLose() { beep(300, 0.15, 0.08); beep(200, 0.22, 0.08, 'square', 0.13); }
function sClick() { beep(520, 0.05, 0.05); }
function sCard() { beep(760, 0.04, 0.04, 'triangle'); }
function sCash() { beep(980, 0.08, 0.07, 'triangle'); beep(1310, 0.12, 0.07, 'triangle', 0.08); }

// ---------------------------------------------------------------- state
var DAY_LEN = 300, QUOTA0 = 500, QUOTA_STEP = 1.6, VIP_AT = 2500;
var STATE = { day: 1, phase: 'lobby', timeLeft: DAY_LEN, bank: 0, quota: QUOTA0, tickets: 0, vip: false };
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
var SUITS = ['#2a2c3e', '#962636', '#227458', '#deb448', '#503884', '#e4e4e4'];
var SUIT_NAMES = ['Midnight', 'Velvet Red', 'Emerald', 'Gold', 'Royal Purple', 'White Tux'];
var SKINS = ['#f8d8be', '#d6a684', '#a67254', '#684432'];
var ACCS = ['#e03e3e', '#3ea4e8', '#f6ce48', '#3ed28c', '#f6f6f6', '#202020'];
var ACC_NAMES = ['Crimson', 'Sky', 'Gold', 'Mint', 'Pearl', 'Onyx'];
var HATS = ['None', 'Top Hat', 'Bowler', 'Cap', 'Crown', 'Horns'];
var BUILDS = ['Slim', 'Normal', 'Chunky'];

// ---------------------------------------------------------------- three.js setup
var canvas = $('c');
var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
var scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1a);
scene.fog = new THREE.Fog(0x0b0e1a, 70, 240);
var camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.1, 500);
window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
scene.add(new THREE.HemisphereLight(0x9db4ff, 0x2a2438, 0.85));
var sun = new THREE.DirectionalLight(0xfff2d0, 0.7); sun.position.set(40, 80, 30); scene.add(sun);

// ---------------------------------------------------------------- world building
var colliders = [];      // {x0,x1,y0,y1,z0,z1}
var world = new THREE.Group(); scene.add(world);
var interactables = [];  // {key,name,x,y,z,r,vip,cb}
var chandLights = [];

function addCollider(x0, x1, y0, y1, z0, z1) { colliders.push({ x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 }); }
function mat(color, opts) {
  opts = opts || {};
  var m = new THREE.MeshStandardMaterial({ color: color, roughness: 0.88, metalness: 0.08 });
  if (opts.neon) { m.emissive = new THREE.Color(color); m.emissiveIntensity = opts.intensity || 0.9; m.roughness = 0.4; }
  if (opts.flat) m.flatShading = true;
  return m;
}
function box(w, h, d, x, y, z, color, opts) {
  opts = opts || {};
  var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
  mesh.position.set(x, y, z);
  if (opts.ry) mesh.rotation.y = opts.ry;
  world.add(mesh);
  if (opts.collide !== false) {
    var hw = w / 2, hd = d / 2, c = Math.abs(Math.cos(opts.ry || 0)), s = Math.abs(Math.sin(opts.ry || 0));
    var ew = hw * c + hd * s, ed = hw * s + hd * c;
    addCollider(x - ew, x + ew, y - h / 2, y + h / 2, z - ed, z + ed);
  }
  return mesh;
}
function ball(r, x, y, z, color, opts) {
  var mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(color, opts || {}));
  mesh.position.set(x, y, z); world.add(mesh); return mesh;
}
function cyl(r, h, x, y, z, color, opts) {
  var mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat(color, opts || {}));
  mesh.position.set(x, y, z); world.add(mesh); return mesh;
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
  var tex = new THREE.CanvasTexture(cv);
  var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
  mesh.position.set(x, y, z); mesh.rotation.y = ry || 0;
  world.add(mesh); return mesh;
}
function chandelier(x, z) {
  cyl(0.06, 3.4, x, 8.8, z, 0x242430);
  ball(0.55, x, 6.8, z, 0xffd24a, { neon: true, intensity: 1.2 });
  for (var i = 0; i < 4; i++) {
    var a = i * Math.PI / 2;
    ball(0.22, x + Math.cos(a) * 0.9, 6.45, z + Math.sin(a) * 0.9, 0xfff6dd, { neon: true, intensity: 1 });
  }
  var l = new THREE.PointLight(0xffd9a0, 0.85, 26, 2); l.position.set(x, 6.6, z);
  scene.add(l); chandLights.push(l);
}

// Ground + plaza
var groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), mat(0x232630));
groundMesh.rotation.x = -Math.PI / 2; world.add(groundMesh);
box(52, 0.12, 44, 0, 0.06, 46, 0x2c3040);                 // spawn plaza
box(12, 0.12, 22, 0, 0.07, 36, 0x343950);                 // walkway to door
cyl(4.5, 1.0, 0, 0.55, 56, 0x8f93a3);                     // fountain basin
cyl(3.6, 0.9, 0, 0.6, 56, 0x5ab4ff, { neon: true, intensity: 0.5 });
cyl(0.5, 2.6, 0, 1.8, 56, 0x9fd9ff, { neon: true, intensity: 0.7 });
box(9, 1.6, 3.6, 0, 0.95, 32, 0x181820);                  // limo
box(5, 0.9, 3.2, 0, 2.0, 32, 0x202838);
textPlane('ENTER CASINO  [E]', 5, 1, '#ffd24a', null, 0, 3.4, 32, 0);
(function palms() {
  var spots = [[-16, 52], [16, 52], [-16, 34], [16, 34], [-26, 44], [26, 44]];
  for (var i = 0; i < spots.length; i++) {
    var x = spots[i][0], z = spots[i][1];
    cyl(0.28, 6, x, 3, z, 0x5e442e);
    for (var a = 0; a < 5; a++) {
      var r = a * Math.PI * 2 / 5;
      var frond = box(2.6, 0.12, 0.9, x + Math.cos(r) * 1.3, 6.1, z + Math.sin(r) * 1.3, 0x248c48, { collide: false });
      frond.rotation.y = -r; frond.rotation.z = 0.4;
    }
  }
})();

// Casino building: interior x -42..42, z -34..26, entrance gap on south
box(86, 0.16, 62, 0, 0.08, -4, 0x2a1e28);                                    // interior floor
box(86, 0.5, 8, 0, 0.25, 31, 0x1c1620, { collide: false });                  // entry step
box(88, 9, 1, 0, 4.5, -34.5, 0x241c2c);                                      // north wall
box(1, 9, 62, -42.5, 4.5, -4, 0x241c2c);                                     // west wall
box(1, 9, 62, 42.5, 4.5, -4, 0x241c2c);                                      // east wall
box(37, 9, 1, -24.5, 4.5, 26.5, 0x241c2c);                                   // south west of door
box(37, 9, 1, 24.5, 4.5, 26.5, 0x241c2c);                                    // south east of door
box(88, 1.2, 1, 0, 8.6, 26.5, 0x241c2c, { collide: false });                 // door lintel
textPlane("JEFF BOOTH'S PARADISE", 30, 4, '#ffd24a', null, 0, 7.4, 25.8, Math.PI, 52);
textPlane('JEFF BOOTH\u2019S PARADISE', 26, 3.2, '#ff5a7a', '#16060a', 0, 11.5, -33.6, 0, 46);
box(26, 0.5, 0.6, 0, 13.4, -33.8, 0xffd24a, { neon: true, collide: false });
// neon trims
box(84, 0.25, 0.25, 0, 8.2, -33.8, 0xff4a6a, { neon: true, collide: false });
box(0.25, 0.25, 60, -41.8, 8.2, -4, 0x4ac8ff, { neon: true, collide: false });
box(0.25, 0.25, 60, 41.8, 8.2, -4, 0x4ac8ff, { neon: true, collide: false });
// pillars + lights
for (var px = -28; px <= 28; px += 56) for (var pz = -26; pz <= 18; pz += 44) {
  cyl(0.55, 9, px, 4.5, pz, 0x3a2c44);
}
chandelier(-16, -8); chandelier(16, -8); chandelier(-16, 12); chandelier(16, 12);
// carpet
box(40, 0.06, 34, 0, 0.17, -6, 0x5e1e2e, { collide: false });

// Stations — ground floor
box(6, 0.4, 4.4, -20, 1.05, -8, 0x1e6e46);                                   // blackjack felt
box(0.8, 0.85, 0.8, -20, 0.45, -8, 0x241c1c);
textPlane('BLACKJACK  [E]', 4.5, 1, '#ffd24a', null, -20, 2.6, -8, 0);
box(6.4, 0.4, 6.4, 0, 1.05, -12, 0x1e5e6e);                                  // roulette
cyl(1.3, 0.35, 0, 1.4, -12, 0x8e2438);
textPlane('ROULETTE  [E]', 4.5, 1, '#ffd24a', null, 0, 2.9, -12, 0);
for (var si = 0; si < 3; si++) {                                             // slot machines
  var sz = -14 + si * 8;
  box(2.2, 3.6, 1.8, -36, 1.8, sz, 0x2c2440);
  box(1.7, 1.5, 0.2, -34.8, 2.5, sz, 0x3cdc9c, { neon: true, collide: false });
  box(0.9, 0.5, 1.2, -36, 3.85, sz, 0xffd24a, { neon: true, collide: false });
}
textPlane('SLOTS  [E]', 4, 1, '#ffd24a', null, -33.6, 4.6, -4, Math.PI / 2);
box(6, 8.5, 0.6, 22, 4.25, -16, 0x1c1428);                                   // plinko board
for (var dot = 0; dot < 12; dot++) ball(0.14, 19.5 + (dot % 6) * 1, 2.4 + Math.floor(dot / 6) * 2.2, -15.6, 0xffd24a, { neon: true });
textPlane('PLINKO  [E]', 4.5, 1, '#ffd24a', null, 22, 9.4, -15.5, 0);
// bar
box(10, 2.2, 2, 30, 1.1, 16, 0x3a2c1c);
box(10, 0.35, 2.4, 30, 2.35, 16, 0x54402a);
box(9, 5.5, 0.6, 30, 2.75, 19.5, 0x2c2016);
for (var b = 0; b < 5; b++) cyl(0.18, 0.9, 27 + b * 1.4, 5.9, 19.4, 0xffd24a, { neon: true });
for (var st = 0; st < 3; st++) cyl(0.5, 1.1, 27.5 + st * 2.5, 0.55, 13.6, 0x181820);

// VIP mezzanine (x -42..-6, z -34..-8, top at 5)
box(36, 0.5, 26, -24, 4.75, -21, 0x1e1828);                                  // slab
box(36, 1, 0.4, -24, 5.5, -34, 0x2c2438);                                    // railings
box(0.4, 1, 26, -42, 5.5, -21, 0x2c2438);
box(36, 1, 0.4, -24, 5.5, -8, 0x2c2438);
box(0.4, 1, 26, -6, 5.5, -21, 0x2c2438);
for (var step = 0; step < 10; step++) {                                      // stairs x 3 -> -6
  box(0.9, 0.5 * (step + 1), 4, 3 - step * 0.9, 0.25 * (step + 1), -4, 0x3a3048);
}
var vipRope = box(0.3, 1.1, 4, 4.4, 0.55, -4, 0xd9a325);                     // blocker at stair base
textPlane('VIP FLOOR \u2014 REACH $' + VIP_AT, 8, 1.6, '#ffd24a', '#1c1004', 4.4, 2.6, -4, Math.PI / 2);
textPlane('VIP MEZZANINE', 10, 1.6, '#ffd24a', null, -24, 7.2, -8.2, 0);
box(6, 0.4, 4.4, -30, 5.6, -26, 0x6e1e3e);                                   // VIP roulette
textPlane('VIP ROULETTE  [E]', 5, 1, '#ff9fc8', null, -30, 7.4, -26, 0);
box(6, 0.4, 4.4, -14, 5.6, -26, 0x1e6e46);                                   // VIP blackjack
textPlane('VIP BLACKJACK  [E]', 5, 1, '#ffd24a', null, -14, 7.4, -26, 0);
var vipLight = new THREE.PointLight(0xc9a0ff, 0.7, 30, 2); vipLight.position.set(-24, 8, -21); scene.add(vipLight);

// map bounds (invisible)
addCollider(-120, 120, 0, 30, -122, -120); addCollider(-120, 120, 0, 30, 118, 120);
addCollider(-122, -120, 0, 30, -120, 120); addCollider(120, 122, 0, 30, -120, 120);

// ---------------------------------------------------------------- characters
function buildGambler(colors, hat, build) {
  var g = new THREE.Group();
  var suit = colors.suit, skin = colors.skin, acc = colors.acc;
  var pants = new THREE.Color(suit).lerp(new THREE.Color(0x101014), 0.45);
  var bw = build === 'Slim' ? 0.82 : (build === 'Chunky' ? 1.3 : 1);
  function part(w, h, d, x, y, z, color, opts) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts || {}));
    m.position.set(x, y, z); g.add(m); return m;
  }
  part(0.62 * bw, 0.74, 0.34 * bw, 0, 1.16, 0, suit);                         // torso
  part(0.56 * bw, 0.16, 0.3 * bw, 0, 1.5, 0, acc);                            // collar
  part(0.24 * bw, 0.8, 0.26 * bw, -0.17 * bw, 0.4, 0, pants);                 // legs
  part(0.24 * bw, 0.8, 0.26 * bw, 0.17 * bw, 0.4, 0, pants);
  part(0.26, 0.12, 0.4, -0.17 * bw, 0.06, 0.06, acc);                         // shoes
  part(0.26, 0.12, 0.4, 0.17 * bw, 0.06, 0.06, acc);
  var armL = part(0.16, 0.68, 0.18, -0.42 * bw, 1.18, 0, suit);
  var armR = part(0.16, 0.68, 0.18, 0.42 * bw, 1.18, 0, suit);
  part(0.15, 0.15, 0.15, -0.42 * bw, 0.8, 0, skin);                           // hands
  part(0.15, 0.15, 0.15, 0.42 * bw, 0.8, 0, skin);
  var head = new THREE.Mesh(new THREE.SphereGeometry(0.235, 14, 12), mat(skin));
  head.position.set(0, 1.66, 0); g.add(head);
  // face (on -Z = forward)
  var eyeMat = mat(0x14141c);
  var eL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyeMat); eL.position.set(-0.08, 1.7, -0.21); g.add(eL);
  var eR = eL.clone(); eR.position.x = 0.08; g.add(eR);
  var mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.02), eyeMat); mouth.position.set(0, 1.58, -0.225); g.add(mouth);
  function hpart(w, h, d, x, y, z, color, opts) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts || {}));
    m.position.set(x, y, z); g.add(m); return m;
  }
  var cylHat = function (r, hh, x, y, z, color, opts) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, hh, 14), mat(color, opts || {}));
    m.position.set(x, y, z); g.add(m); return m;
  };
  if (hat === 'Top Hat') {
    cylHat(0.32, 0.05, 0, 1.87, 0, 0x18181e);
    cylHat(0.17, 0.34, 0, 2.03, 0, 0x18181e);
    cylHat(0.175, 0.06, 0, 1.92, 0, acc, { neon: false });
  } else if (hat === 'Bowler') {
    cylHat(0.3, 0.05, 0, 1.86, 0, 0x18181e);
    var dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x18181e));
    dome.position.set(0, 1.87, 0); g.add(dome);
  } else if (hat === 'Cap') {
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(suit));
    cap.position.set(0, 1.82, 0); g.add(cap);
    hpart(0.3, 0.04, 0.22, 0, 1.86, -0.26, acc);
  } else if (hat === 'Crown') {
    cylHat(0.21, 0.16, 0, 1.92, 0, 0xf5c84a, { neon: true, intensity: 0.5 });
    for (var c = 0; c < 4; c++) { var a = c * Math.PI / 2; hpart(0.06, 0.14, 0.06, Math.cos(a) * 0.16, 2.05, Math.sin(a) * 0.16, 0xf5c84a, { neon: true, intensity: 0.5 }); }
  } else if (hat === 'Horns') {
    var hornMat = mat(0xb41e28);
    var hL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.06, 0.24, 8), hornMat);
    hL.position.set(-0.16, 1.92, 0); hL.rotation.z = 0.5; g.add(hL);
    var hR = hL.clone(); hR.position.x = 0.16; hR.rotation.z = -0.5; g.add(hR);
  }
  return { group: g, armL: armL, armR: armR };
}

// ---------------------------------------------------------------- player
var player = {
  pos: new THREE.Vector3(0, 0, 44), vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, grounded: true, speed: 0,
  body: null, parts: null
};
var PR = 0.42, PH = 1.75, EYE = 1.7, STEP_H = 0.56;
function buildPlayerBody() {
  if (player.body) scene.remove(player.body);
  var colors = { suit: SUITS[LOOK.suit], skin: SKINS[LOOK.skin], acc: ACCS[LOOK.acc] };
  var made = buildGambler(colors, LOOK.hat, LOOK.build);
  player.body = made.group; player.parts = made;
  player.body.position.copy(player.pos);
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
  if (e.code === 'F3') { e.preventDefault(); toggleDebug(); }
  if (e.code === 'KeyR') respawn();
});
document.addEventListener('keyup', function (e) { keys[e.code] = false; });
canvas.addEventListener('click', function () {
  if (started && !menuOpen && !locked) canvas.requestPointerLock();
});
document.addEventListener('pointerlockchange', function () {
  locked = document.pointerLockElement === canvas;
});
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
  if (len === 0 && player.grounded) {
    var damp = Math.exp(-11 * dt); player.vel.x *= damp; player.vel.z *= damp;
  }
  if (keys.Space && player.grounded) { player.vel.y = 8.8 * (LOOK.build === 'Chunky' ? 0.92 : (LOOK.build === 'Slim' ? 1.06 : 1)); player.grounded = false; sClick(); }
  player.vel.y -= 24 * dt;

  // horizontal X then Z with step-up
  var axes = [['x', player.vel.x * dt], ['z', player.vel.z * dt]];
  for (var a = 0; a < 2; a++) {
    var axis = axes[a][0], delta = axes[a][1];
    if (delta === 0) continue;
    player.pos[axis] += delta;
    for (var i = 0; i < colliders.length; i++) {
      var c = colliders[i];
      if (!overlapsPlayer(c)) continue;
      var rise = c.y1 - player.pos.y;
      if (rise > 0 && rise <= STEP_H && player.vel.y <= 0.01) { player.pos.y = c.y1; continue; } // step up
      player.pos[axis] -= delta;
      player.vel[axis === 'x' ? 'x' : 'z'] = 0;
      break;
    }
  }
  // vertical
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
  player.body.position.copy(player.pos);
  player.body.rotation.y = player.yaw;
  var swing = player.grounded ? Math.sin(t * 9) * Math.min(player.speed / 6.3, 1.4) * 0.55 : 0;
  player.parts.armL.rotation.x = swing; player.parts.armR.rotation.x = -swing;
  player.body.position.y += player.grounded ? Math.abs(Math.sin(t * 9)) * Math.min(player.speed / 6.3, 1) * 0.05 : 0;
  var bobY = player.grounded ? Math.sin(t * 9.5) * Math.min(player.speed / 6.3, 1) * 0.05 : 0;
  var sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  camera.position.set(
    player.pos.x - sin * 0.18,
    player.pos.y + EYE + bobY,
    player.pos.z - cos * 0.18
  );
  var targetFov = (keys.ShiftLeft || keys.ShiftRight) && player.speed > 4 ? 84 : 76;
  camera.fov += (targetFov - camera.fov) * Math.min(1, 8 * dt);
  camera.updateProjectionMatrix();
  var dir = new THREE.Vector3(
    -sin * Math.cos(player.pitch), Math.sin(player.pitch), -cos * Math.cos(player.pitch)
  );
  camera.lookAt(camera.position.clone().add(dir));
}

// ---------------------------------------------------------------- AI buddies
var AI_NAMES = ['RICKY', 'LOLA', 'DICE'];
var aiList = [];
var waypoints = [[-20, 0, -4], [0, 0, -6], [-30, 0, -6], [16, 0, -6], [26, 0, 8], [0, 0, 12], [-14, 0, 16], [10, 0, -20], [-24, 0, 14]];
function spawnAI() {
  for (var i = 0; i < AI_NAMES.length; i++) {
    var colors = {
      suit: SUITS[Math.floor(Math.random() * SUITS.length)],
      skin: SKINS[Math.floor(Math.random() * SKINS.length)],
      acc: ACCS[Math.floor(Math.random() * ACCS.length)]
    };
    var made = buildGambler(colors, HATS[Math.floor(Math.random() * HATS.length)], BUILDS[Math.floor(Math.random() * 3)]);
    var ai = {
      name: AI_NAMES[i], body: made.group, parts: made,
      pos: new THREE.Vector3(waypoints[i][0], 0, waypoints[i][2] + 4),
      target: null, timer: Math.random() * 4, betT: 6 + Math.random() * 10,
      speed: 2.1 + Math.random() * 0.9, vy: 0, phase: Math.random() * 6
    };
    made.group.position.copy(ai.pos);
    scene.add(made.group);
    aiList.push(ai);
  }
}
function updateAI(dt, t) {
  for (var i = 0; i < aiList.length; i++) {
    var ai = aiList[i];
    ai.betT -= dt;
    if (ai.betT <= 0 && STATE.phase === 'day') {
      ai.betT = 8 + Math.random() * 12;
      var stake = Math.min(20 + Math.floor(Math.random() * 12) * 10, STATE.bank + 60);
      var games = ['BLACKJACK', 'ROULETTE', 'SLOTS', 'PLINKO'];
      var g = games[Math.floor(Math.random() * games.length)];
      var won = Math.random() < 0.45;
      changeBank(won ? stake : -stake);
      if (Math.random() < 0.55) {
        toast(ai.name + (won ? ' won ' + fmt(stake) + ' at ' + g + ' \uD83C\uDF40' : ' lost ' + fmt(stake) + ' at ' + g + ' \uD83D\uDC80'), won ? 'win' : 'lose');
        if (won) { ai.vy = 6; sWin(); } else sLose();
      }
    }
    if (!ai.target && ai.timer <= 0) {
      var w = waypoints[Math.floor(Math.random() * waypoints.length)];
      ai.target = new THREE.Vector3(w[0] + (Math.random() * 6 - 3), 0, w[2] + (Math.random() * 6 - 3));
    }
    if (ai.target) {
      var d = new THREE.Vector3().subVectors(ai.target, ai.pos); d.y = 0;
      var dist = d.length();
      if (dist < 0.6) { ai.target = null; ai.timer = 1.5 + Math.random() * 4; }
      else {
        d.normalize();
        ai.pos.x += d.x * ai.speed * dt; ai.pos.z += d.z * ai.speed * dt;
        ai.body.rotation.y = Math.atan2(-d.x, -d.z) + Math.PI;
      }
    } else ai.timer -= dt;
    ai.vy -= 20 * dt; ai.pos.y += ai.vy * dt;
    if (ai.pos.y < 0) { ai.pos.y = 0; ai.vy = 0; }
    var sway = ai.target ? Math.sin(t * 10 + ai.phase) * 0.5 : 0;
    ai.parts.armL.rotation.x = sway; ai.parts.armR.rotation.x = -sway;
    ai.body.position.copy(ai.pos);
    ai.body.position.y += ai.target ? Math.abs(Math.sin(t * 10 + ai.phase)) * 0.05 : 0;
  }
}

// ---------------------------------------------------------------- bank / systems
function changeBank(n) {
  STATE.bank = Math.max(0, STATE.bank + Math.round(n));
  if (!STATE.vip && STATE.bank >= VIP_AT) {
    STATE.vip = true;
    scene.remove(vipRope);
    for (var i = colliders.length - 1; i >= 0; i--) if (colliders[i] === vipRopeCollider) colliders.splice(i, 1);
    toast('VIP MEZZANINE UNLOCKED! High-stakes tables open \uD83C\uDFFA', 'win'); sCash();
  }
  save(); updateHUD();
}
var vipRopeCollider = { x0: 4.25, x1: 4.55, y0: 0, y1: 1.1, z0: -6, z1: -2 };
colliders.push(vipRopeCollider);
if (STATE.vip) { scene.remove(vipRope); colliders.splice(colliders.indexOf(vipRopeCollider), 1); }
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
function tryInteract() {
  if (menuOpen || !nearStation) return;
  openGame(nearStation.key, nearStation.name);
}
// station registry (positions match world builds)
interactables.push({ key: 'blackjack', name: 'PLAY BLACKJACK', x: -20, y: 1, z: -8, r: 3.6 });
interactables.push({ key: 'roulette', name: 'PLAY ROULETTE', x: 0, y: 1, z: -12, r: 3.8 });
interactables.push({ key: 'slots', name: 'PLAY SLOTS', x: -35.2, y: 1.5, z: -4, r: 4.2 });
interactables.push({ key: 'plinko', name: 'PLAY PLINKO', x: 22, y: 1.5, z: -13.5, r: 3.8 });
interactables.push({ key: 'vipbj', name: 'VIP BLACKJACK (min $100)', x: -14, y: 6, z: -26, r: 3.6, vip: true });
interactables.push({ key: 'vipr', name: 'VIP ROULETTE (min $100)', x: -30, y: 6, z: -26, r: 3.6, vip: true });
interactables.push({ key: 'limo', name: 'LIMO \u2014 END DAY EARLY', x: 0, y: 1, z: 32, r: 3.6, cb: 'limo' });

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
function chipsRow(container, values, onPick, getCurrent) {
  var row = el('div', 'chips');
  var btns = [];
  values.forEach(function (v) {
    var b = el('button', 'chip', fmt(v));
    b.addEventListener('click', function () {
      btns.forEach(function (x) { x.classList.remove('sel'); });
      b.classList.add('sel'); sClick(); onPick(v);
    });
    btns.push(b); row.appendChild(b);
  });
  container.appendChild(row);
  return { row: row, btns: btns, values: values };
}

// ---------------------------------------------------------------- BLACKJACK
var SUIT_CHARS = ['\u2660', '\u2665', '\u2666', '\u2663'];
var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
function drawCard() { return { r: Math.floor(Math.random() * 13), s: Math.floor(Math.random() * 4) }; }
function handVal(cards) {
  var total = 0, aces = 0;
  cards.forEach(function (c) {
    var v = c.r + 1; if (v > 10) v = 10; if (c.r === 0) { v = 11; aces++; }
    total += v;
  });
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}
function renderCards(container, cards, hideSecond) {
  container.innerHTML = '';
  cards.forEach(function (c, i) {
    var face = RANKS[c.r] + SUIT_CHARS[c.s];
    var d = el('span', 'card' + ((c.s === 1 || c.s === 2) ? ' red' : ''), (hideSecond && i === 1) ? '\u{1F0A0}' : face);
    container.appendChild(d);
  });
}
function gameBlackjack(vip) {
  var minBet = vip ? 100 : 10;
  openModal(vip ? 'VIP BLACKJACK' : 'BLACKJACK');
  var b = $('gBody');
  b.appendChild(el('div', 'money', 'BANK: ' + fmt(STATE.bank) + '   (blackjack pays 3:2)'));
  var bet = minBet;
  var chips = chipsRow(b, vip ? [100, 250, 500, 1000] : [10, 25, 50, 100, 250], function (v) { bet = Math.max(minBet, v); }, function () { return bet; });
  chips.btns[0].classList.add('sel');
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
  function finish() {
    playing = false; setBtns();
    while (handVal(dh) < 17) { dh.push(drawCard()); renderCards(dCards, dh); }
    var pv = handVal(ph), dv = handVal(dh);
    if (pv > 21) { msg.textContent = 'BUST! You lose ' + fmt(bet) + '.'; sLose(); }
    else if (dv > 21) { changeBank(bet * 2); msg.textContent = 'Dealer busts! You win ' + fmt(bet) + '.'; sWin(); }
    else if (pv > dv) { changeBank(bet * 2); msg.textContent = pv + ' vs ' + dv + ' \u2014 you win ' + fmt(bet) + '.'; sWin(); }
    else if (pv < dv) { msg.textContent = dv + ' vs ' + pv + ' \u2014 dealer wins ' + fmt(bet) + '.'; sLose(); }
    else { changeBank(bet); msg.textContent = 'Push at ' + pv + '. Bet returned.'; sClick(); }
    b.querySelector('.money').textContent = 'BANK: ' + fmt(STATE.bank) + '   (blackjack pays 3:2)';
  }
  dealB.addEventListener('click', function () {
    if (STATE.bank < bet) { msg.textContent = 'Bank too low for that bet.'; return; }
    playing = true; setBtns(); changeBank(-bet);
    ph = [drawCard(), drawCard()]; dh = [drawCard(), drawCard()];
    renderCards(pCards, ph); renderCards(dCards, dh, true);
    msg.textContent = 'Hit or stand?'; sCard(); sCard();
    if (handVal(ph) === 21) {
      renderCards(dCards, dh);
      var pay = Math.floor(bet * 2.5);
      changeBank(pay); msg.textContent = 'BLACKJACK! Paid ' + fmt(pay - bet) + '.'; sWin(); playing = false; setBtns();
    }
  });
  hitB.addEventListener('click', function () {
    ph.push(drawCard()); renderCards(pCards, ph); sCard();
    if (handVal(ph) > 21) { renderCards(dCards, dh); finish(); }
    else if (handVal(ph) === 21) finish();
  });
  standB.addEventListener('click', function () { renderCards(dCards, dh); finish(); });
}

// ---------------------------------------------------------------- ROULETTE
var RED_NUMS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
function gameRoulette(vip) {
  var minBet = vip ? 100 : 10;
  openModal(vip ? 'VIP ROULETTE' : 'ROULETTE');
  var b = $('gBody');
  b.appendChild(el('div', 'money', 'BANK: ' + fmt(STATE.bank)));
  var bet = minBet;
  chipsRow(b, vip ? [100, 250, 500, 1000] : [10, 25, 50, 100, 250], function (v) { bet = Math.max(minBet, v); });
  var mode = null, num = null;
  var out = el('div', 'wheelOut', '\u2014'); b.appendChild(out);
  var msg = el('div', 'msg', 'Pick a color/type or an exact number.');
  var types = el('div', 'chips');
  [['RED', 'red'], ['BLACK', 'blk'], ['ODD'], ['EVEN'], ['LOW 1-18'], ['HIGH 19-36']].forEach(function (t) {
    var bt = el('button', 'chip', t[0]);
    bt.addEventListener('click', function () { mode = t[0]; num = null; markSel(types, bt); clearSel(grid); sClick(); });
    types.appendChild(bt);
  });
  b.appendChild(types);
  var grid = el('div', 'rouletteGrid');
  for (var n = 0; n <= 36; n++) {
    (function (n) {
      var cls = n === 0 ? 'rNum grn' : (RED_NUMS.indexOf(n) >= 0 ? 'rNum red' : 'rNum blk');
      var nb = el('button', cls, '' + n);
      nb.addEventListener('click', function () { num = n; mode = 'NUM'; clearSel(types); markSel(grid, nb); sClick(); });
      grid.appendChild(nb);
    })(n);
  }
  b.appendChild(grid);
  var spinB = el('button', 'actBtn', 'SPIN'); b.appendChild(spinB);
  function markSel(parent, btn) { Array.prototype.forEach.call(parent.children, function (c) { c.classList.remove('sel'); }); btn.classList.add('sel'); }
  function clearSel(parent) { Array.prototype.forEach.call(parent.children, function (c) { c.classList.remove('sel'); }); }
  spinB.addEventListener('click', function () {
    if (mode === null) { msg.textContent = 'Pick something first.'; return; }
    if (STATE.bank < bet) { msg.textContent = 'Bank too low.'; return; }
    spinB.disabled = true; changeBank(-bet);
    var ticks = 0;
    var iv = setInterval(function () {
      out.textContent = '' + Math.floor(Math.random() * 37);
      out.style.color = ['#ff5a5a', '#ffffff', '#5aff8a'][ticks % 3];
      beep(400 + ticks * 30, 0.03, 0.03); ticks++;
      if (ticks > 12) {
        clearInterval(iv);
        var result = Math.floor(Math.random() * 37);
        out.textContent = result;
        out.style.color = result === 0 ? '#5aff8a' : (RED_NUMS.indexOf(result) >= 0 ? '#ff5a5a' : '#ffffff');
        var won = 0;
        if (mode === 'NUM' && num === result) won = bet * 36;
        else if (mode === 'RED' && RED_NUMS.indexOf(result) >= 0) won = bet * 2;
        else if (mode === 'BLACK' && result !== 0 && RED_NUMS.indexOf(result) < 0) won = bet * 2;
        else if (mode === 'ODD' && result !== 0 && result % 2 === 1) won = bet * 2;
        else if (mode === 'EVEN' && result !== 0 && result % 2 === 0) won = bet * 2;
        else if (mode === 'LOW 1-18' && result >= 1 && result <= 18) won = bet * 2;
        else if (mode === 'HIGH 19-36' && result >= 19) won = bet * 2;
        if (won) { changeBank(won); msg.textContent = result + ' \u2014 you win ' + fmt(won - bet) + '!'; sWin(); }
        else { msg.textContent = result + ' \u2014 house takes ' + fmt(bet) + '.'; sLose(); }
        b.querySelector('.money').textContent = 'BANK: ' + fmt(STATE.bank);
        spinB.disabled = false;
      }
    }, 70);
  });
}

// ---------------------------------------------------------------- SLOTS
var SLOT_SYMS = ['\uD83C\uDF52', '\uD83D\uDD14', '\u2B50', '\uD83D\uDC8E', '7\uFE0F\u20E3'];
var SLOT_PAY = { '\uD83C\uDF52': 5, '\uD83D\uDD14': 8, '\u2B50': 15, '\uD83D\uDC8E': 30, '7\uFE0F\u20E3': 77 };
function gameSlots() {
  openModal('SLOTS');
  var b = $('gBody');
  b.appendChild(el('div', 'money', 'BANK: ' + fmt(STATE.bank)));
  var bet = 10;
  chipsRow(b, [10, 25, 50, 100], function (v) { bet = v; });
  var cells = [];
  var row = el('div', 'slotRow');
  for (var i = 0; i < 3; i++) { var c = el('div', 'slotCell', '\uD83C\uDF52'); row.appendChild(c); cells.push(c); }
  b.appendChild(row);
  var msg = el('div', 'msg', 'Match 3 to hit the pay table.');
  var spinB = el('button', 'actBtn', 'SPIN'); b.appendChild(spinB);
  b.appendChild(el('div', 'payTable', '3\u00D7 \uD83C\uDF52=5 \uD83D\uDD14=8 \u2B50=15 \uD83D\uDC8E=30 7\uFE0F\u20E3=77 \u2014 any pair pays 1.5\u00D7'));
  spinB.addEventListener('click', function () {
    if (STATE.bank < bet) { msg.textContent = 'Bank too low.'; return; }
    spinB.disabled = true; changeBank(-bet); beep(300, 0.08, 0.06);
    var final = [0, 0, 0], done = 0;
    cells.forEach(function (c) { c.classList.add('spinning'); });
    cells.forEach(function (c, idx) {
      var ticks = 8 + idx * 7;
      var iv = setInterval(function () {
        c.textContent = SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)];
        beep(500 + idx * 120, 0.02, 0.02, 'triangle');
        ticks--;
        if (ticks <= 0) {
          clearInterval(iv); c.classList.remove('spinning');
          final[idx] = Math.floor(Math.random() * SLOT_SYMS.length);
          c.textContent = SLOT_SYMS[final[idx]];
          done++;
          if (done === 3) {
            var s0 = SLOT_SYMS[final[0]], s1 = SLOT_SYMS[final[1]], s2 = SLOT_SYMS[final[2]];
            if (s0 === s1 && s1 === s2) { changeBank(bet * SLOT_PAY[s0]); msg.textContent = 'JACKPOT ' + s0 + s0 + s0 + ' \u2014 ' + fmt(bet * SLOT_PAY[s0]) + '!'; sWin(); }
            else if (s0 === s1 || s1 === s2 || s0 === s2) { changeBank(Math.floor(bet * 1.5)); msg.textContent = 'Pair \u2014 paid ' + fmt(Math.floor(bet * 1.5)) + '.'; sCash(); }
            else { msg.textContent = 'No luck. ' + fmt(bet) + ' gone.'; sLose(); }
            b.querySelector('.money').textContent = 'BANK: ' + fmt(STATE.bank);
            spinB.disabled = false;
          }
        }
      }, 60);
    });
  });
}

// ---------------------------------------------------------------- PLINKO
function gamePlinko() {
  openModal('PLINKO');
  var b = $('gBody');
  b.appendChild(el('div', 'money', 'BANK: ' + fmt(STATE.bank)));
  var bet = 10;
  chipsRow(b, [10, 25, 50, 100], function (v) { bet = v; });
  var wrap = el('div', 'plinkoWrap');
  var cv = document.createElement('canvas'); cv.width = 340; cv.height = 400;
  cv.style.border = '2px solid #3a3a4c'; cv.style.borderRadius = '10px'; cv.style.background = '#101018';
  wrap.appendChild(cv); b.appendChild(wrap);
  var msg = el('div', 'msg', 'Drop a ball. Buckets: 10x 5x 1.5x 0.5x 0.2x 0.5x 1.5x 5x 10x');
  var dropB = el('button', 'actBtn', 'DROP \u2014 ' + fmt(10)); b.appendChild(dropB);
  var cx = cv.getContext('2d');
  var MULTS = [10, 5, 1.5, 0.5, 0.2, 0.5, 1.5, 5, 10];
  var BUCKET_COLORS = ['#ff5a5a', '#ff9a4a', '#ffd24a', '#7cf5a8', '#5ab4ff', '#7cf5a8', '#ffd24a', '#ff9a4a', '#ff5a5a'];
  var pegs = [];
  for (var r = 0; r < 9; r++) {
    for (var pcol = 0; pcol < (r % 2 === 0 ? 8 : 7); pcol++) {
      pegs.push({ x: 30 + pcol * 40 + (r % 2 === 0 ? 0 : 20), y: 50 + r * 30 });
    }
  }
  var balls = [], flash = null, flashT = 0;
  dropB.addEventListener('click', function () {
    if (STATE.bank < bet) { msg.textContent = 'Bank too low.'; return; }
    changeBank(-bet); beep(600, 0.06, 0.06);
    balls.push({ x: 150 + Math.random() * 40, y: 20, vx: (Math.random() - 0.5) * 1.4, vy: 0, bet: bet });
    msg.textContent = 'Ball dropped for ' + fmt(bet) + '...';
  });
  function step() {
    cx.clearRect(0, 0, 340, 400);
    for (var i = 0; i < pegs.length; i++) {
      cx.beginPath(); cx.arc(pegs[i].x, pegs[i].y, 4, 0, 7); cx.fillStyle = '#8a8aa8'; cx.fill();
    }
    for (var bkt = 0; bkt < 9; bkt++) {
      cx.fillStyle = BUCKET_COLORS[bkt];
      cx.fillRect(10 + bkt * 36.7, 372, 33, 24);
      cx.fillStyle = '#101018'; cx.font = 'bold 12px sans-serif'; cx.textAlign = 'center';
      cx.fillText(MULTS[bkt] + 'x', 10 + bkt * 36.7 + 16.5, 388);
    }
    if (flash && flashT > 0) {
      cx.strokeStyle = '#ffffff'; cx.lineWidth = 3;
      cx.strokeRect(10 + flash * 36.7, 372, 33, 24);
      flashT -= 1;
    }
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
        if (win > 0) { changeBank(win); msg.textContent = 'Landed in ' + MULTS[idx] + 'x \u2014 ' + fmt(win) + '!' + (win < ball.bet ? ' ouch.' : ''); if (win >= ball.bet) sWin(); else sLose(); }
        else { msg.textContent = 'Landed in 0.2x \u2014 ' + fmt(win) + '. Rough.'; sLose(); }
        b.querySelector('.money').textContent = 'BANK: ' + fmt(STATE.bank);
        balls.splice(bi, 1);
      }
    }
    if (!$('modal').classList.contains('hidden') && $('gTitle').textContent === 'PLINKO') requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------- LIMO (end day early)
function limoAction() {
  if (STATE.phase !== 'day') { toast('The limo waits for the day to start.'); return; }
  if (STATE.bank >= STATE.quota) { toast('Quota secured \u2014 bailing early!', 'win'); endDay(); }
  else toast('Quota not met yet (' + fmt(STATE.bank) + ' / ' + fmt(STATE.quota) + '). The driver laughs at you.');
}
function openGame(key, name) {
  if (key === 'limo') { limoAction(); return; }
  sClick();
  if (key === 'blackjack') gameBlackjack(false);
  else if (key === 'vipbj') gameBlackjack(true);
  else if (key === 'roulette') gameRoulette(false);
  else if (key === 'vipr') gameRoulette(true);
  else if (key === 'slots') gameSlots();
  else if (key === 'plinko') gamePlinko();
}

// ---------------------------------------------------------------- HUD
function updateHUD() {
  $('tDay').textContent = 'DAY ' + STATE.day + ' | ' + STATE.phase.toUpperCase();
  var t = Math.max(0, Math.ceil(STATE.timeLeft));
  $('tTime').textContent = Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2);
  $('tBank').textContent = 'BANK ' + fmt(STATE.bank);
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

// ---------------------------------------------------------------- customize (start screen / T)
var swatchState = {};
function buildSwatches(rowId, items, key, colors) {
  var row = $(rowId); row.innerHTML = '';
  items.forEach(function (item, idx) {
    var s = el('button', 'swatch');
    if (colors) s.style.background = colors[idx];
    else s.textContent = item;
    if (LOOK[key] === idx || LOOK[key] === item) s.classList.add('sel');
    s.addEventListener('click', function () {
      Array.prototype.forEach.call(row.children, function (c) { c.classList.remove('sel'); });
      s.classList.add('sel'); sClick();
      LOOK[key] = colors ? idx : item;
      swatchState[key] = true; save();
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
  audio(); sCash();
  buildPlayerBody();
  $('start').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (!started) {
    started = true;
    spawnAI();
    startDay();
    setTimeout(function () { toast('Walk to a table or machine and press E to gamble', 'win'); }, 1500);
    setTimeout(function () { toast('AI gamblers are betting into the shared bank too...'); }, 6000);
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
  ab('Unlock VIP', true, function () {
    if (!STATE.vip) { changeBank(VIP_AT); } else toast('VIP already open');
  });
  ab('Skip Day', true, function () { if (STATE.phase === 'day') { STATE.timeLeft = 1; } });
  ab('Respawn', true, function () { respawn(); });
  ab('RESET SAVE', true, function () {
    try { localStorage.removeItem('gwyf-web-save'); } catch (e) {}
    STATE.day = 1; STATE.bank = 0; STATE.tickets = 0;
    STATE.vip = false;
    if (vipRopeCollider && colliders.indexOf(vipRopeCollider) < 0) { colliders.push(vipRopeCollider); world.add(vipRope); }
    save(); updateHUD(); toast('Save wiped. Back to Day 1.'); sLose();
  });
}

// ---------------------------------------------------------------- debug
var dbgOn = false, fps = 0, frames = 0, fpsT = 0;
function toggleDebug() { dbgOn = !dbgOn; $('debug').classList.toggle('hidden', !dbgOn); }

// ---------------------------------------------------------------- main loop
var clock = new THREE.Clock();
var camOrbit = 0;
spawnAI();
function loop() {
  requestAnimationFrame(loop);
  var dt = Math.min(clock.getDelta(), 0.05);
  var t = clock.elapsedTime;
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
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
