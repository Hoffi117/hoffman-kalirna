// Rozžhavený blok se při scrollování rozletí na kusy a zůstane z něj ocelová krychle z loga.
// Samotné ponoření do lázně je video (js/kaleni.js), které na scénu navazuje. Čisté WebGL bez knihoven. Bez WebGL zůstane na pozadí obrázek img/krychle.webp.

const FRAGMENT = `
precision highp float;
uniform vec2 uRes, uShift, uRot;
uniform float uUnit, uZoom, uTime, uHeat, uDrop, uSteam, uShell;
const float LEVEL = -1.75;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash(vec3 p) {
  p = fract(p * .3183099 + .1) * 17.;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

vec3 local(vec3 p) {
  p.y += uDrop;
  p.yz *= rot(uRot.y);
  p.xz *= rot(uRot.x);
  return p;
}

// Krychle: 12 hran, 2 úhlopříčky a 9 uzlů jako v logu
float cube(vec3 p) {
  p = local(p);
  vec3 k = abs(p) - 1., m = max(k, 0.);
  float bars = min(min(length(vec3(m.x, k.yz)), length(vec3(k.x, m.y, k.z))), length(vec3(k.xy, m.z))) - .085;
  vec3 d = vec3(1., -1., (p.x - p.y) * p.z > 0. ? 1. : -1.);
  bars = min(bars, length(p - d * clamp(dot(p, d) / 3., -1., 1.)) - .075);
  float nodes = min(length(k), length(p)) - .19;
  float h = clamp(.5 + .5 * (nodes - bars) / .07, 0., 1.);
  return mix(nodes, bars, h) - .07 * h * (1. - h);
}

// Pod hladinou ocel rychle chladne
float heatAt(vec3 p) { return uHeat * smoothstep(-.8, .05, p.y - LEVEL); }

vec3 glowColor(float t) { return vec3(3.4 * pow(t, 1.6), 1.25 * pow(t, 3.2), .34 * pow(t, 6.)); }

vec3 shade(vec3 p, vec3 rd) {
  vec2 e = vec2(.002, -.002);
  vec3 n = normalize(e.xyy * cube(p + e.xyy) + e.yyx * cube(p + e.yyx) + e.yxy * cube(p + e.yxy) + e.xxx * cube(p + e.xxx));
  vec3 q = local(p);
  float grain = noise(q * 5.) * .6 + noise(q * 19.) * .4;
  float scale = smoothstep(.46, .74, noise(q * 11.) * .5 + noise(q * 27.) * .3 + noise(q * 61.) * .2);
  float facing = max(dot(n, -rd), 0.);

  vec3 r = reflect(rd, n);
  float light = .13 + .12 * facing + .9 * smoothstep(.35, .95, r.y) + .7 * smoothstep(.75, .95, r.x * .8 + r.z * .5) + .25 * smoothstep(.5, 1., -r.x);
  vec3 steel = vec3(.5, .52, .55);
  vec3 col = steel * light * (.85 + .5 * grain - .5 * scale) + steel * pow(1. - facing, 4.) * .35;

  float t = heatAt(p) * (.86 + .2 * grain - .28 * scale);
  return col * (1. - .7 * smoothstep(.1, .6, t)) + glowColor(t * (.62 + .45 * facing));
}

// Vrací vzdálenost zásahu (nebo -1), do glow sčítá záři kolem žhavé oceli
float march(vec3 ro, vec3 rd, float t, float end, out float glow) {
  glow = 0.;
  for (int i = 0; i < 60; i++) {
    vec3 p = ro + rd * t;
    float d = cube(p);
    if (d < .003) return t;
    glow += (exp(-d * 5.) + .22 * exp(-d * 1.5)) * min(d, .3) * heatAt(p);
    t += d * .95;
    if (t > end) break;
  }
  return -1.;
}

void main() {
  vec2 uv = ((gl_FragCoord.xy - .5 * uRes) / uUnit - uShift) / uZoom;
  vec3 ro = vec3(0., .9, 7.6), rd = normalize(vec3(uv * .52, -1.));
  rd.yz *= rot(-.11);

  float glow, water = rd.y < 0. ? (LEVEL - ro.y) / rd.y : 1e3;
  float hit = march(ro, rd, 3.5 + .5 * hash(vec3(gl_FragCoord.xy, 2.)), min(water, 12.), glow);
  vec3 halo = vec3(1.5, .34, .07);
  vec3 col = halo * glow * glow * .5 + halo * glow * .2;

  if (hit > 0.) {
    col += shade(ro + rd * hit, rd);
  } else if (water < 16.) {
    // Hladina lázně: odraz, var kolem ponořené oceli a tlumená záře zpod hladiny
    vec3 p = ro + rd * water;
    float near = cube(p);
    float boil = uSteam * exp(-max(near, 0.) * 1.6);
    float wave = .012 + .07 * boil;
    vec3 w = vec3(p.xz * 2.6, uTime * .7);
    vec3 n = normalize(vec3((noise(w) - .5) * wave * 4., 1., (noise(w + 9.) - .5) * wave * 4.));
    vec3 r = reflect(rd, n);
    float g2, fresnel = .16 + .7 * pow(1. - max(dot(n, -rd), 0.), 4.);
    float h2 = march(p, r, .03, 8., g2);
    vec3 mirror = halo * (g2 * g2 * .5 + g2 * .2);
    if (h2 > 0.) mirror += shade(p + r * h2, r);
    mirror *= 1. - uShell;
    col += mirror * fresnel * exp(-max(water - 8., 0.) * .28);
    float bubbles = noise(vec3(p.xz * 13., uTime * 5.));
    col += glowColor(uHeat * .85) * uSteam * exp(-abs(near) * 9.) * smoothstep(.35, .8, bubbles) * .8;
    float g3, deep = march(p, rd, 0., 4., g3);
    if (deep > 0.) col += glowColor(uHeat * .8) * exp(-deep * 2.4) * .5;
  }

  // Pára nad lázní
  if (uSteam > .01) {
    vec3 p = ro + rd * (ro.z / -rd.z);
    float h = p.y - LEVEL;
    vec3 s = vec3(p.x * .9, h * .75 - uTime * .55, uTime * .12);
    s.x += noise(s * 1.4 + 5.) * .9;
    float f = noise(s * 1.9) * .46 + noise(s * 4.3) * .27 + noise(s * 9.7) * .16 + noise(s * 21.) * .11;
    float d = smoothstep(.4, .72, f) * smoothstep(-.1, .5, h) * exp(-max(h, 0.) * .3) * exp(-p.x * p.x * .16) * uSteam;
    vec3 steam = mix(vec3(.75, .78, .82), vec3(1.9, .7, .25), uHeat * exp(-max(h, 0.) * .9));
    col = mix(col, steam, d * .85);
  }

  // Jiskry
  for (int i = 0; i < 16; i++) {
    float id = float(i), life = fract(uTime * (.1 + .07 * hash(vec3(id, 1., 2.))) + hash(vec3(id, 4., 7.)));
    vec2 s = vec2(hash(vec3(id, 3., 1.)) * 1.5 - .75 + sin(life * 7. + id) * .07, life * 1.5 - .7);
    float d = length((uv - s) * vec2(1., .55));
    col += vec3(1.6, .6, .15) * smoothstep(.0032, .0008, d) * sin(life * 3.14) * smoothstep(.5, .9, uHeat) * (1. - uSteam);
  }

  col = 1. - exp(-col);
  col = col * .945 + .055 + (hash(vec3(gl_FragCoord.xy, 1.)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

// Kusy bloku. Kamera i natočení musí odpovídat scéně výše.
const SHARD_VERTEX = `
precision highp float;
attribute vec3 aPos, aCenter, aNormal;
attribute vec2 aFace;
uniform vec2 uRes, uShift, uRot;
uniform float uUnit, uZoom, uBurst, uMirror;
varying vec3 vPos, vNormal;
varying vec2 vFace;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec3 turn(vec3 p) {
  p.xz *= rot(-uRot.x);
  p.yz *= rot(-uRot.y);
  return p;
}

void main() {
  vec3 rnd = fract(sin(aCenter.yzx * 91.7 + aCenter.zxy * 37.3) * 4375.5);
  float t = max(0., uBurst * 1.2 - .2 * rnd.x);
  vec3 center = turn(aCenter);

  // Každý kus se točí kolem svého středu, ty za krychlí zmizí
  vec3 axis = normalize(rnd - .5), v = aPos + .045 * sin(aPos.yzx * 4. + aPos.zxy * 3.) - aCenter;
  float angle = t * (2. + 5. * rnd.y), c = cos(angle), s = sin(angle);
  v = v * c + cross(axis, v) * s + axis * dot(axis, v) * (1. - c);
  v *= mix(1., smoothstep(-.9, -.4, center.z), smoothstep(0., .08, t)) * (1. - smoothstep(.5, .95, t));
  vec3 n = aNormal * c + cross(axis, aNormal) * s + axis * dot(axis, aNormal) * (1. - c);

  vec3 p = center + turn(v) + normalize(center) * vec3(1., 1., .6) * (.5 * t + 8. * t * t);
  if (uMirror > 0.) p.y = -3.5 - p.y;
  vPos = aPos;
  vNormal = turn(n);
  vFace = aFace;

  p -= vec3(0., .9, 7.6);
  p.yz *= rot(.11);
  float w = -p.z;
  gl_Position = vec4(2. * uUnit / uRes * (p.xy / .52 * uZoom + uShift * w), (w * 30.5 - 30.) / 29.5, w);
}`;

const SHARD_FRAGMENT = FRAGMENT.slice(0, FRAGMENT.indexOf('vec3 local')) + `
uniform float uBurst, uMirror;
varying vec3 vPos, vNormal;
varying vec2 vFace;

vec3 glowColor(float t) { return vec3(3.4 * pow(t, 1.6), 1.25 * pow(t, 3.2), .34 * pow(t, 6.)); }

void main() {
  vec3 n = normalize(vNormal);
  float coarse = noise(vPos * 2.6), grain = noise(vPos * 7.) * .5 + noise(vPos * 19.) * .3 + noise(vPos * 47.) * .2;
  float light = max(dot(n, normalize(vec3(-.4, .8, .5))), 0.);
  float edge = exp(-vFace.x * (20. + 40. * grain));

  // Povrch má tmavou krustu s žhavými prasklinami, lom je rozžhavený celý
  float vein = smoothstep(.035, 0., abs(noise(vPos * 5. + grain) - .5)) * smoothstep(.45, .75, coarse);
  float crust = max(max(edge * 1.1, vein * .62), .34 * smoothstep(.5, .9, coarse) * grain * 1.5);
  float core = .5 + .55 * grain * (.6 + .6 * coarse) + .3 * edge;
  vec3 col = vec3(.15, .14, .14) * (.25 + 1.1 * light) * (.3 + 1.4 * grain) + glowColor(mix(core, crust, vFace.y) * uHeat) * (.55 + .6 * light);
  col = 1. - exp(-col);
  gl_FragColor = vec4(col * .945 + .055, uMirror > 0. ? .2 * smoothstep(.5, 0., uBurst) : 1.);
}`;

// Rozbije blok na kusy (Voroného buňky). Vrchol: poloha, střed kusu, normála, vzdálenost od hrany, vnější plocha
function shatter() {
  const size = 1.29;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const unit = (a) => a.map((v) => v / Math.hypot(...a));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const average = (points) => points.reduce((sum, p) => sum.map((v, i) => v + p[i] / points.length), [0, 0, 0]);
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const seeds = Array.from({ length: 64 }, () => [0, 0, 0].map(() => (random() * 2 - 1) * size));
  const data = [];

  seeds.forEach((center) => {
    let faces = [];
    for (let axis = 0; axis < 3; axis++) {
      for (const side of [-1, 1]) {
        const normal = [0, 0, 0];
        normal[axis] = side;
        const points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
          const p = [0, 0, 0];
          p[axis] = side * size;
          p[(axis + 1) % 3] = u * size;
          p[(axis + 2) % 3] = v * size;
          return p;
        });
        faces.push({ normal, points, outer: 1 });
      }
    }
    seeds.forEach((other) => {
      if (other === center) return;
      const normal = unit(other.map((v, i) => v - center[i]));
      const level = dot(mix(center, other, .5), normal);
      const cut = [];
      faces = faces.map((face) => {
        const points = [];
        face.points.forEach((a, i) => {
          const b = face.points[(i + 1) % face.points.length];
          const da = dot(a, normal) - level;
          const db = dot(b, normal) - level;
          if (da <= 0) points.push(a);
          if (da * db < 0) {
            const p = mix(a, b, da / (da - db));
            points.push(p);
            if (!cut.some((c) => Math.hypot(...c.map((v, k) => v - p[k])) < 1e-5)) cut.push(p);
          }
        });
        return { ...face, points };
      }).filter((face) => face.points.length > 2);
      if (cut.length < 3) return;
      const middle = average(cut);
      const u = unit(cut[0].map((v, i) => v - middle[i]));
      const v = cross(normal, u);
      const angle = (p) => Math.atan2(dot(p, v) - dot(middle, v), dot(p, u) - dot(middle, u));
      faces.push({ normal, points: cut.sort((a, b) => angle(a) - angle(b)), outer: 0 });
    });
    faces.forEach(({ normal, points, outer }) => {
      const middle = average(points);
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        const edge = b.map((v, k) => v - a[k]);
        const inner = Math.hypot(...cross(edge, middle.map((v, k) => v - a[k]))) / (Math.hypot(...edge) || 1);
        [[middle, inner], [a, 0], [b, 0]].forEach(([p, distance]) => data.push(...p, ...center, ...normal, distance, outer));
      });
    });
  });
  return new Float32Array(data);
}

const stage = document.getElementById('stage');
const canvas = stage.querySelector('canvas');
const pause = stage.querySelector('button');
const chapters = [...document.querySelectorAll('.story > section')];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gl = canvas.getContext('webgl', { powerPreference: 'high-performance' });

// Průběh podle kapitoly (celé číslo = začátek kapitoly): [kapitola, žár, ponoření, pára]
const TIMELINE = [
  [0.0, 0.93, 0.0, 0.0],
  [1.2, 0.93, 0.0, 0.0],
  [1.5, 0.97, 1.3, 1.0],
  [1.8, 0.80, 3.7, 1.0],
  [2.0, 0.00, 3.7, 0.4],
  [3.0, 0.00, 3.7, 0.4]
];
function stateAt(position) {
  const i = Math.max(1, TIMELINE.findIndex((key) => key[0] >= position));
  const a = TIMELINE[i - 1];
  const b = TIMELINE[i];
  const t = Math.min(1, Math.max(0, (position - a[0]) / (b[0] - a[0])));
  const ease = t * t * (3 - 2 * t);
  return a.map((value, k) => value + (b[k] - value) * ease);
}

// Která kapitola je právě uprostřed obrazovky
function chapterPosition() {
  const middle = innerHeight / 2;
  for (let i = 0; i < chapters.length; i++) {
    const box = chapters[i].getBoundingClientRect();
    if (box.bottom > middle) return i + Math.max(0, (middle - box.top) / box.height);
  }
  return chapters.length;
}

let program;
let shards;
let shardCount;
let quality = 1;
const uniforms = new Map();

function link(vertex, fragment, attributes) {
  const result = gl.createProgram();
  [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(result, shader);
  });
  attributes.forEach(([name, index]) => gl.bindAttribLocation(result, index, name));
  gl.linkProgram(result);
  return gl.getProgramParameter(result, gl.LINK_STATUS) && result;
}

function upload(data) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
}

function compile() {
  program = link('attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }', FRAGMENT, [['p', 0]]);
  shards = link(SHARD_VERTEX, SHARD_FRAGMENT, [['aPos', 1], ['aCenter', 2], ['aNormal', 3], ['aFace', 4]]);
  if (!program || !shards) return false;
  upload(new Float32Array([-1, -1, 3, -1, -1, 3]));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const mesh = shatter();
  shardCount = mesh.length / 11;
  upload(mesh);
  [[1, 3, 0], [2, 3, 12], [3, 3, 24], [4, 2, 36]].forEach(([index, size, offset]) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, 44, offset);
  });
  gl.depthFunc(gl.LEQUAL);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  [program, shards].forEach((target) => {
    uniforms.set(target, {});
    for (let i = 0; i < gl.getProgramParameter(target, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(target, i);
      uniforms.get(target)[name] = gl.getUniformLocation(target, name);
    }
  });
  return true;
}
// Měřítko, posun a přiblížení krychle podle tvaru okna
function framing(w, h) {
  if (w > h) return [h, Math.max(w / h * .22, w / h / 2 - .498), .045, .9];
  const unit = Math.min(w * 1.05, h * .58);
  return [unit, .04, h / unit * .21, .92];
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  const scale = Math.min(devicePixelRatio * 1.25, 2, Math.sqrt(2.4e6 / (w * h))) * quality;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  gl.viewport(0, 0, canvas.width, canvas.height);
}

function draw([, heat, drop, steam], time, yaw, pitch, burst) {
  const { width: w, height: h } = canvas;
  const [unit, x, y, near] = framing(w, h);
  const zoom = near * (.76 + .24 * burst * (2 - burst)); // celý blok je větší než krychle
  const use = (target, extra) => {
    gl.useProgram(target);
    const at = uniforms.get(target);
    gl.uniform2f(at.uRes, w, h);
    gl.uniform2f(at.uShift, x, y);
    gl.uniform2f(at.uRot, yaw, pitch);
    Object.entries({ uUnit: unit, uZoom: zoom, uHeat: heat, ...extra }).forEach(([name, value]) => gl.uniform1f(at[name], value));
  };
  use(program, { uTime: time, uDrop: drop, uSteam: steam, uShell: Math.max(0, 1 - burst * 3) });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (burst === 1) return;

  // Nejdřív odraz bloku v hladině, potom blok
  gl.enable(gl.DEPTH_TEST);
  [1, 0].forEach((mirror) => {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(shards, { uBurst: burst, uMirror: mirror });
    if (mirror) { // průhledný odraz potřebuje hloubku předem, jinak prosvítá vnitřek
      gl.enable(gl.BLEND);
      gl.colorMask(false, false, false, false);
      gl.drawArrays(gl.TRIANGLES, 0, shardCount);
      gl.colorMask(true, true, true, true);
    }
    gl.drawArrays(gl.TRIANGLES, 0, shardCount);
    gl.disable(gl.BLEND);
  });
  gl.disable(gl.DEPTH_TEST);
}
if (!gl || !compile()) {
  canvas.remove();
  pause.remove();
} else if (still) {
  pause.remove();
  const drawStill = () => { resize(); draw(stateAt(0), 3, -.5, .3, 0); };
  addEventListener('resize', drawStill);
  drawStill();
} else {
  let playing = true;
  let onScreen = true;
  let frame = 0;
  let last = 0;
  let time = 0;
  let position = chapterPosition();
  let speed = 0;
  let slow = 0;
  let scene = '';
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const clamp = (value) => Math.min(1, Math.max(0, value));

  // Snímky videa se dekódují přímo podle scrollování, přetáčení <video> se seká.
  // Prohlížeč bez WebCodecs ukáže místo videa ponoření ve 3D scéně.
  const film = document.createElement('canvas');
  const sheet = (canvas) => {
    canvas.width = 1920;
    canvas.height = 1080;
    return canvas.getContext('2d', { alpha: false });
  };
  const paint = sheet(film);
  film.className = 'film';
  film.style.opacity = 0;
  canvas.after(film);
  gl.clearColor(.055, .055, .055, 1);

  let samples = [];
  let decoder;
  let asked = []; // osm naposledy vyžádaných a dekódovaných snímků
  const decoded = Array.from({ length: 8 }, () => ({ index: -1, sheet: sheet(document.createElement('canvas')) }));
  let latest;
  let shown = 0;

  const openDecoder = () => {
    asked = [];
    decoder = new VideoDecoder({
      output: (image) => {
        latest = decoded[image.timestamp % 8];
        latest.index = image.timestamp;
        latest.sheet.drawImage(image, 0, 0);
        image.close(); // dekodér jich drží jen pár najednou
      },
      error: () => {} // prohlížeč dekodér na pozadí zavřel, příště se otevře nový
    });
    decoder.configure({ codec: KALENI.codec, optimizeForLatency: true });
  };

  const loadFilm = async () => {
    const support = await VideoDecoder.isConfigSupported({ codec: KALENI.codec, optimizeForLatency: true });
    if (!support.supported) return;
    const data = await (await fetch(KALENI.data)).arrayBuffer();
    let start = 0;
    samples = KALENI.sizes.map((size) => new Uint8Array(data, (start += size) - size, size));
    drawFilm(0); // dekodér se připraví předem
  };

  if (window.VideoDecoder) {
    const script = document.createElement('script');
    script.src = 'js/kaleni.js';
    script.onload = loadFilm;
    document.head.append(script);
  }

  // Vyžádá snímky pro tuto chvíli a vykreslí ty z minula, které už jsou hotové.
  // Mezi dvěma sousedními snímky se prolíná, v klidu zůstane sudý, ten je z původního videa a je ostřejší.
  const drawFilm = (moment) => {
    if (decoder?.state !== 'configured') openDecoder();
    const first = Math.min(samples.length - 2, Math.floor(moment));
    [first, first + 1].forEach((i) => {
      if (asked[i % 8] === i || decoder.decodeQueueSize > 2) return;
      asked[i % 8] = i;
      decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: i, data: samples[i] }));
    });
    const index = Math.min(samples.length - 2, Math.floor(shown));
    const part = shown - index;
    shown = moment;
    const now = decoded[index % 8];
    const next = decoded[(index + 1) % 8];
    if (now.index === index && next.index === index + 1) {
      const moving = clamp(Math.abs(speed) * 40);
      paint.drawImage(now.sheet.canvas, 0, 0);
      paint.globalAlpha = part * moving + (index % 2) * (1 - moving);
      paint.drawImage(next.sheet.canvas, 0, 0);
      paint.globalAlpha = 1;
    } else if (latest) {
      paint.drawImage(latest.sheet.canvas, 0, 0);
    }
  };

  // Krychle ve videu musí sedět přesně na krychli ve scéně
  const placeFilm = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    const [unit, x, y, zoom] = framing(w, h);
    const height = unit * zoom / .9;
    film.style.height = height + 'px';
    film.style.left = w / 2 + x * unit - (.391 + 8 / 9) * height + 'px';
    film.style.top = h / 2 - y * unit - .4 * height + 'px';
  };

  const loop = (now) => {
    const dt = Math.min(.1, (now - last) / 1000);
    last = now;

    // Když grafika nestíhá, sníží se rozlišení (mimo video a okno na pozadí)
    slow = dt > .026 && dt < .1 && film.style.opacity < 1 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 20 && quality > .6) {
      quality *= .8;
      slow = 0;
      resize();
    }

    // Pohyb se plynule rozjede i zastaví, jako by krychle měla hmotnost
    const target = chapterPosition();
    const offset = position - target;
    const push = (speed + 8 * offset) * dt;
    const fade = Math.exp(-8 * dt);
    speed = (speed - 8 * push) * fade;
    position = target + (offset + push) * fade;

    const follow = 1 - Math.exp(-dt * 6);
    pointer.sx += (pointer.x - pointer.sx) * follow;
    pointer.sy += (pointer.y - pointer.sy) * follow;

    const near = samples.length && position > .97;
    if (near) drawFilm(clamp((position - 1.04) / .78) * (samples.length - 1));
    const show = near && latest ? clamp((position - 1) / .05) : 0;
    film.style.opacity = show;

    // Pod videem se scéna nekreslí a při prolnutí stojí, jinak grafika nestíhá obojí
    const mode = show === 0 ? 'live' : show === 1 ? 'hidden' : 'still';
    if (mode === 'hidden') {
      if (mode !== scene) gl.clear(gl.COLOR_BUFFER_BIT);
    } else if (mode === 'live' || mode !== scene) {
      time += dt;
      const state = stateAt(position);
      state[1] *= Math.min(1, time / 2.6); // rozžhavení po načtení
      if (samples.length) state[3] = 0; // páru má video vlastní
      const free = clamp(Math.abs(position - 1.03) * 2.5); // u začátku videa drží krychle jeho natočení
      const yaw = .35 + free * (Math.sin(time * .35) * .35 + (position - 1) * .5 + pointer.sx * .25);
      draw(state, time, yaw, .3 + free * pointer.sy * .15, clamp((position - .28) / .62));
    }
    scene = mode;
    frame = requestAnimationFrame(loop);
  };

  const update = () => {
    cancelAnimationFrame(frame);
    if (playing && onScreen) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  };

  pause.addEventListener('click', () => {
    playing = !playing;
    pause.textContent = playing ? 'Zastavit animaci' : 'Spustit animaci';
    update();
  });
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  }).observe(stage);
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX / innerWidth - .5;
    pointer.y = e.clientY / innerHeight - .5;
  }, { passive: true });
  new ResizeObserver(() => { resize(); placeFilm(); scene = ''; }).observe(canvas);
  resize();
}
