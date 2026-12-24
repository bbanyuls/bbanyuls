/* Draws the pictures of the README from the portfolio: node make.mjs [path to portfolio-site]
   GitHub shows an SVG as an image, so it cannot load anything or run a script:
   fonts, screens and film frames go inside, and every movement is worked out here.
   Needs ffmpeg, cwebp, pyftsubset (fonttools with brotli) and Google Chrome. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SITE = resolve(process.argv[2] ?? join(homedir(), 'dev/portfolio-site')),
  CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  OUT = join(import.meta.dirname, 'assets'),
  TMP = mkdtempSync(join(tmpdir(), 'profile-'));
mkdirSync(OUT, { recursive: true });
process.on('exit', () => rmSync(TMP, { recursive: true, force: true }));

const { made } = await import(join(SITE, 'src/data/made.js'));
const { nav, path: jobs, YEARS } = await import(join(SITE, 'src/data/me.js'));

const W = 846,
  INK = '#16181B',
  THEMES = {
    light: { ink: '#16181B', soft: '#5F646B', rule: '#E4E5E2' },
    dark: { ink: '#F4F4F0', soft: '#A9AEB5', rule: '#2C2F34' },
  },
  TAU = Math.PI * 2;

/* ---- small helpers ---- */
const n = (x) => String(+x.toFixed(1)),
  n3 = (x) => String(+x.toFixed(3)),
  lerp = (a, b, k) => a + (b - a) * k,
  cl = (x) => Math.min(1, Math.max(0, x)),
  ss = (a, b, x) => ((k) => k * k * (3 - 2 * k))(cl((x - a) / (b - a))),
  gs = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s)),
  out = (k) => 1 - (1 - cl(k)) ** 4,
  range = (count, f) => Array.from({ length: count }, (_, i) => f(i)),
  esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
  uri = (type, bytes) => `data:${type};base64,${bytes.toString('base64')}`,
  run = (cmd, args) => execFileSync(cmd, args, { maxBuffer: 2 ** 30, stdio: ['ignore', 'pipe', 'pipe'] });

/* the calm line of the site (src/page/wave.js), but a turns it round once and it is back where it began */
const wave = (x, s, a) =>
  Math.sin(x * 1.13 + s * 4.7 + a) * 0.5 +
  Math.sin(x * 2.37 + s * 2.9 + 1.3 + a) * 0.28 +
  Math.sin(x * 4.91 + s * 7.1 + 0.6 + 2 * a) * 0.14 +
  Math.sin(x * 9.7 + s * 3.3 + 2 * a) * 0.08;

/* a smooth curve through points */
const curve = (p) =>
  p.slice(0, -1).reduce((d, b, i) => {
    const a = p[i - 1] ?? b,
      c = p[i + 1],
      e = p[i + 2] ?? c;
    return `${d}C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, ...c].map(n).join(' ')}`;
  }, `M${p[0].map(n).join(' ')}`);
const poly = (p) => `M${p.map((q) => q.map(n).join(' ')).join('L')}`;

const anim = (name, values, dur, more = 'repeatCount="indefinite"') =>
  `<animate attributeName="${name}" values="${values.join(';')}" dur="${n3(dur)}s" ${more}/>`;
/* f(0..1) again and again */
const loop = (name, f, keys, dur) => anim(name, range(keys + 1, (i) => f(i / keys)), dur);

/* ---- fonts ---- */
const FONTS = { Geist: 'geist', 'Plus Jakarta Sans': 'plus-jakarta-sans' };
const fontFile = (family) => join(SITE, 'src/fonts', `${FONTS[family]}.woff2`);
function face(family, text) {
  const file = join(TMP, 'font.woff2');
  run('pyftsubset', [fontFile(family), `--text=${text}`, '--flavor=woff2', `--output-file=${file}`]);
  return `@font-face{font-family:'${family}';src:url(${uri('font/woff2', readFileSync(file))});font-weight:100 900}`;
}

/* ---- images and films ---- */
const webp = (file, width, quality = 80) => uri('image/webp', run('cwebp', ['-quiet', '-q', String(quality), '-resize', String(width), '0', file, '-o', '-']));

/* a film as pictures: the first one whole, and then only the part that changed */
function film(file, width, height, fps) {
  const scale = `fps=${fps},scale=${width}:${height}:flags=lanczos`,
    grey = run('ffmpeg', ['-v', 'error', '-i', file, '-vf', scale, '-pix_fmt', 'gray', '-f', 'rawvideo', '-']),
    size = width * height,
    count = grey.length / size,
    shown = Buffer.from(grey.subarray(0, size)),
    patches = [];
  run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', scale, join(TMP, 'f%04d.png')]);
  const cut = (i, x, y, w, h, quality) =>
    uri('image/webp', run('cwebp', ['-quiet', '-q', String(quality), '-crop', ...[x, y, w, h].map(String), join(TMP, `f${String(i + 1).padStart(4, '0')}.png`), '-o', '-']));
  for (let i = 1; i < count; i++) {
    const now = grey.subarray(i * size, (i + 1) * size);
    let [l, t, r, b] = [width, height, -1, -1];
    for (let p = 0; p < size; p++)
      if (Math.abs(now[p] - shown[p]) > 7) {
        const x = p % width,
          y = (p / width) | 0;
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
    if (r < 0) continue;
    l = Math.max(0, l - 3) & ~1;
    t = Math.max(0, t - 3) & ~1;
    const w = Math.min(width, r + 4) - l,
      h = Math.min(height, b + 4) - t;
    for (let y = t; y < t + h; y++) now.copy(shown, y * width + l, y * width + l, y * width + l + w);
    patches.push({ at: i / fps, x: l, y: t, w, h, image: cut(i, l, t, w, h, 66) });
  }
  return { first: cut(0, 0, 0, width, height, 80), patches, length: count / fps };
}

/* ---- the parts of every picture ---- */
const svg = (name, w, h, label, style, body) => {
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><style>${style}</style>${body}</svg>\n`;
  writeFileSync(join(OUT, `${name}.svg`), text);
  console.log(`${name}.svg`, `${Math.round(text.length / 1024)} KB`);
};

/* the soft colours of the site (src/page/glow.js), painted small and stretched as there.
   its three speeds are 1, 2 and 3 turns here, so it ends where it began. each painting fades over the one before */
function glow(colours, w, h) {
  const PW = 96,
    PH = 64,
    COUNT = 36,
    T = 52,
    rgb = colours.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))),
    seed = [...colours.join()].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 40;
  const paint = (a) => {
    const bytes = Buffer.alloc(PW * PH * 3);
    for (let j = 0, p = 0; j < PH; j++)
      for (let i = 0; i < PW; i++, p += 3) {
        let x = (i / PW) * 1.65,
          y = (j / PH) * 1.1;
        for (let m = 1; m < 4; m++) {
          const bent = x + (0.62 / m) * Math.sin(m * 1.7 * y + 3 * a + seed + m);
          y += (0.55 / m) * Math.cos(m * 1.5 * x - 2 * a + seed * 1.7);
          x = bent;
        }
        const v = 0.5 + 0.27 * Math.sin(x * 1.5 + y * 0.8 + seed) + 0.23 * Math.sin(y * 2.1 - x * 0.6 + a),
          at = (v - Math.floor(v)) * rgb.length,
          k = 0.5 - 0.5 * Math.cos((at % 1) * Math.PI),
          one = rgb[Math.floor(at) % rgb.length],
          two = rgb[(Math.floor(at) + 1) % rgb.length];
        for (let c = 0; c < 3; c++) bytes[p + c] = Math.round(lerp(one[c], two[c], k));
      }
    const file = join(TMP, 'glow.ppm');
    writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${PW} ${PH}\n255\n`), bytes]));
    return uri('image/webp', run('cwebp', ['-quiet', '-q', '92', file, '-o', '-']));
  };
  const box = `width="${w}" height="${h}" preserveAspectRatio="none"`,
    step = 100 / COUNT;
  return {
    style: `.g{opacity:0;animation:g ${T}s linear infinite}@keyframes g{0%{opacity:0}${n3(step)}%,${n3(step * 2)}%{opacity:1}${n3(step * 2 + 0.01)}%,100%{opacity:0}}`,
    /* the last one is the first again, so nothing jumps when it starts over */
    body: range(COUNT + 1, (i) =>
      i == 0
        ? `<image id="g" href="${paint(0)}" ${box}/>`
        : i == COUNT
          ? `<use href="#g" class="last"/>`
          : `<image class="g" style="animation-delay:${n3(((i - 1) / COUNT - 1) * T)}s" href="${paint((i / COUNT) * TAU)}" ${box}/>`,
    ).join(''),
    end: `.last{opacity:0;animation:last ${T}s linear infinite}@keyframes last{0%,${n3(100 - step)}%{opacity:0}100%{opacity:1}}`,
  };
}
const STILL = '@media (prefers-reduced-motion:reduce){*{animation:none!important}.move{display:none}}@media (prefers-reduced-motion:no-preference){.still{display:none}}';
const shadow = (id, y, blur, a) =>
  `<filter id="${id}" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${y}" stdDeviation="${blur}" flood-color="${INK}" flood-opacity="${a}"/></filter>`;

/* ---- the opening: the lines, and the sentence with its small drawings ---- */
const CHIPS = {
  /* what happened, and the ways it could go on */
  forecast(w, h) {
    const now = 0.5,
      T = 11,
      y = (x, a) => h * (0.5 - 0.52 * (wave(x * 2.6, 0, a) * 0.55 + Math.sin(x * 1.6 + a + 1) * 0.2)),
      way = (m, q, a) => lerp(y(now, a), y(lerp(now, 1, q), a) + h * 0.46 * q ** 0.75 * wave(q * 1.5 + m * 9.1, m, a), q ** 0.6),
      at = (q) => lerp(now, 1.03, q) * w,
      cloud = (a) => {
        const side = (up) => range(9, (i) => [at(i / 8), y(now, a) + up * h * (0.34 + 0.05 * Math.sin(3 * a + up)) * (i / 8) ** 0.7]);
        return `${poly([...side(-1), ...side(1).reverse()])}Z`;
      },
      way1 = (m) => (a) => curve(range(6, (i) => [at(i / 5), way(m, i / 5, a)])),
      past = (a) => curve(range(9, (i) => [(i / 8) * now * w, y((i / 8) * now, a)]));
    const path = (f, look) => (moves) => `<path d="${f(1)}" ${look}>${moves ? loop('d', (k) => f(k * TAU + 1), 32, T) : ''}</path>`;
    const parts = [
      path(cloud, 'fill="#fff" fill-opacity=".7"'),
      ...range(5, (m) => path(way1(m + 1), `fill="none" stroke="${INK}" stroke-opacity=".6"`)),
      path(past, `fill="none" stroke="${INK}" stroke-width="${n(h * 0.065)}" stroke-linecap="round"`),
      (moves) => `<circle cx="${n(now * w)}" cy="${n(y(now, 1))}" r="${n(h * 0.11)}" fill="${INK}">${moves ? loop('cy', (k) => n(y(now, k * TAU + 1)), 32, T) : ''}</circle>`,
    ];
    return (moves) => parts.map((part) => part(moves)).join('');
  },
  /* all kinds come in, the same good ones go out, in one line */
  pipeline(w, h) {
    const mid = h / 2,
      beat = 0.6,
      box = h * 0.29;
    /* spread, but always the same */
    const dots = range(14, (i) => [(i * 0.618) % 1, (i * 0.382 + 0.1) % 1, (i * 0.733) % 1]);
    const shape = (i, r) =>
      i % 3 == 0
        ? `<rect x="${n(-r)}" y="${n(-r)}" width="${n(r * 2)}" height="${n(r * 2)}"/>`
        : i % 3 == 1
          ? `<path d="M0 ${n(-r * 1.3)}L${n(r * 1.2)} ${n(r)}H${n(-r * 1.2)}Z"/>`
          : `<circle r="${n(r)}"/>`;
    return (moves) =>
      `<g fill="${INK}">` +
      dots
        .map(([a, b, g], i) => {
          const at = (q) => `${n(lerp(-0.05, 0.44, q) * w)} ${n(lerp(h * (0.14 + 0.72 * b), mid, ss(0.35, 1, q)))}`,
            dur = 1 / (0.24 + 0.1 * g);
          return `<g transform="translate(${at(a)})">${moves ? `<animateTransform attributeName="transform" type="translate" values="${range(11, (j) => at(j / 10)).join(';')}" dur="${n3(dur)}s" begin="${n3(-a * dur)}s" repeatCount="indefinite"/>` : ''}${shape(i, h * (0.045 + 0.05 * g))}</g>`;
        })
        .join('') +
      `<g>${moves ? `<animateTransform attributeName="transform" type="translate" values="0 0;${n3(0.125 * w)} 0" dur="${beat}s" repeatCount="indefinite"/>` : ''}${range(5, (i) => `<circle cx="${n((0.5 + i * 0.125) * w)}" cy="${n(mid)}" r="${n(h * 0.075)}"/>`).join('')}</g>` +
      `<rect x="${n(w / 2 - box)}" y="${n(mid - box)}" width="${n(box * 2)}" height="${n(box * 2)}" rx="${n(box * 0.55)}"/></g>` +
      `<path d="M${n(w / 2 - box * 0.42)} ${n(mid + box * 0.05)}L${n(w / 2 - box * 0.08)} ${n(mid + box * 0.38)}L${n(w / 2 + box * 0.48)} ${n(mid - box * 0.34)}" fill="none" stroke="var(--c)" stroke-width="${n(h * 0.06)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
  /* two versions start the same. wait a little, and one is clearly better */
  test(w, h) {
    const low = h * 0.84,
      T = 6,
      z = (k) => out((0.5 - 0.5 * Math.cos(k * TAU)) * 1.15),
      hill = (m, s, a) => (k) =>
        `${poly([[0, low], ...range(25, (i) => [(i / 24) * w, low - gs(i / 24, lerp(...m, z(k)), lerp(...s, z(k))) * h * lerp(...a, z(k))]), [w, low]])}Z`,
      one = hill([0.5, 0.3], [0.17, 0.085], [0.4, 0.44]),
      two = hill([0.5, 0.69], [0.17, 0.075], [0.4, 0.68]),
      look = `stroke="${INK}" stroke-width="${n(h * 0.045)}" stroke-linejoin="round"`;
    return (moves) =>
      `<path d="${one(0.5)}" fill="#fff" fill-opacity=".85" ${look}>${moves ? loop('d', one, 24, T) : ''}</path>` +
      `<path d="${two(0.5)}" fill="${INK}" ${look}>${moves ? loop('d', two, 24, T) + loop('fill-opacity', (k) => n3(lerp(0.25, 1, z(k))), 24, T) : ''}</path>`;
  },
};

const SENTENCE = [
  'I’m Bernard. Day to day, I figure out what may happen next',
  ['forecast', '#FFD75E', ','],
  'keep the data clean',
  ['pipeline', '#E3B7EA'],
  'and check if an idea really works',
  ['test', '#A9D6FF', '.'],
  'Then I make it simple enough to use. I built',
  ['icon', '#FFD75E'],
  'Roomio the same way.',
];

/* Chrome sets the sentence as on the site, and says where every word and drawing went */
function measure(size, width) {
  const words = (text) => text.split(' ').map((word) => `<b>${word}</b>`).join(' ');
  const html = `<!doctype html><meta charset="utf-8"><style>
    @font-face{font-family:Geist;src:url(${uri('font/woff2', readFileSync(fontFile('Geist')))});font-weight:100 900}
    body{margin:0}p{margin:0;width:${width}px;font:500 ${size}px/1.2 Geist;letter-spacing:-.045em;text-align:center;text-wrap:pretty}
    b{font-weight:500}span{white-space:nowrap}i{display:inline-block;width:2em;height:.92em;vertical-align:-.1em;margin:0 .06em}i.icon{width:.92em}</style>
    <p>${SENTENCE.map((part) => (typeof part == 'string' ? words(part) : `<span><i class="${part[0]}"></i>${part[2] ? `<b>${part[2]}</b>` : ''}</span>`)).join(' ')}</p>
    <script>document.fonts.load('500 20px Geist').then(()=>{const c=document.createElement('canvas').getContext('2d');c.font='500 ${size}px Geist';
    const up=c.measureText('x').fontBoundingBoxAscent;const r=[...document.querySelectorAll('b,i')].map(e=>{const q=e.getBoundingClientRect();
    return e.tagName=='B'?{text:e.textContent,x:q.x,y:q.y+up}:{chip:e.className,x:q.x,y:q.y,w:q.width,h:q.height}});
    const a=document.createElement('pre');a.textContent='<<'+JSON.stringify({r,h:document.querySelector('p').offsetHeight})+'>>';document.body.append(a)})</script>`;
  const file = join(TMP, 'measure.html');
  writeFileSync(file, html);
  const dom = run(CHROME, ['--headless=new', '--window-size=1200,800', '--virtual-time-budget=3000', '--dump-dom', `file://${file}`]).toString();
  return JSON.parse(dom.match(/&lt;&lt;(.*)&gt;&gt;/)[1]);
}

function opening() {
  const SIZE = 37,
    WIDE = 700,
    TOP = 176,
    T = 22,
    KEYS = 22,
    DRAW = 2.4,
    { r: places, h } = measure(SIZE, WIDE),
    H = Math.ceil(TOP + h + 14),
    colours = nav.map((link) => link.colour),
    last = colours.length - 1,
    x0 = 6,
    x1 = W - 10;
  const free = (i, x, a) =>
    (i * 0.52) / last + 0.17 * (wave(x * (3.1 + i * 0.35) + i * 2.3, i, a) + 0.5 * wave(x * 1.2, i + 6, a)) - x * 0.058 * (2 - (i * 4) / last);
  /* as high and as low as they ever go, so no line leaves the picture */
  const all = colours.flatMap((_, i) => range(61, (j) => range(49, (k) => free(i, j / 60, (k / 48) * TAU))).flat()),
    high = Math.min(...all),
    low = Math.max(...all),
    y = (i, x, a) => lerp(9, TOP - 22, (free(i, x, a) - high) / (low - high));
  const turn = (t) => (t / T) * TAU,
    points = (i, a, count = 17) => range(count, (j) => [lerp(x0, x1, j / (count - 1)), y(i, j / (count - 1), a)]);
  /* the point after this share of the line's length, so the dot stays on its tip */
  const tip = (i, share, a) => {
    const p = points(i, a, 121),
      steps = p.slice(1).map((q, j) => Math.hypot(q[0] - p[j][0], q[1] - p[j][1]));
    let left = share * steps.reduce((s, v) => s + v, 0);
    for (let j = 0; j < steps.length; j++) {
      if (left <= steps[j]) return [lerp(p[j][0], p[j + 1][0], left / steps[j]), lerp(p[j][1], p[j + 1][1], left / steps[j])];
      left -= steps[j];
    }
    return p.at(-1);
  };
  const line = (i, moves) => {
    const look = `fill="none" stroke="${colours[i]}" stroke-width="4.5" stroke-linecap="round"`,
      d = curve(points(i, turn(DRAW))),
      [cx, cy] = tip(i, 1, turn(DRAW));
    if (!moves) return `<path d="${d}" ${look}/><circle cx="${n(cx)}" cy="${n(cy)}" r="7" fill="${colours[i]}"/>`;
    const times = range(41, (j) => (j / 40) * DRAW),
      share = (t) => out(t / 1.8 - i * 0.1),
      tips = times.map((t) => tip(i, share(t), turn(t))),
      once = 'fill="freeze"',
      then = `begin="${DRAW}s" repeatCount="indefinite"`;
    return (
      `<path d="${d}" ${look} pathLength="1" stroke-dasharray="1 2">${loop('d', (k) => curve(points(i, k * TAU)), KEYS, T)}${anim('stroke-dashoffset', times.map((t) => n3(1 - share(t))), DRAW, once)}</path>` +
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="7" fill="${colours[i]}">${anim('cx', tips.map((p) => n(p[0])), DRAW, once)}${anim('cy', tips.map((p) => n(p[1])), DRAW, once)}` +
      `${anim('cy', range(KEYS * 2 + 1, (j) => n(y(i, 1, turn(DRAW) + (j / KEYS / 2) * TAU))), T, then)}</circle>`
    );
  };
  const icon = webp(join(SITE, 'src/images/icon.png'), 128, 90),
    left = (W - WIDE) / 2;
  const word = ({ text, chip, x, y: top, w, h: tall }, i) => {
    const late = `style="animation-delay:${500 + i * 42}ms`;
    if (text) return `<text class="in" ${late}" x="${n(left + x)}" y="${n(TOP + top)}">${esc(text)}</text>`;
    const at = `transform="translate(${n(left + x)} ${n(TOP + top)})"`;
    if (chip == 'icon') return `<g ${at}><g class="in" ${late}"><image class="key" href="${icon}" width="${n(w)}" height="${n(tall)}" clip-path="url(#i)"/></g></g>`;
    const draw = CHIPS[chip](w, tall),
      colour = SENTENCE.find((part) => part[0] == chip)[1];
    return `<g ${at}><g class="in" ${late};--c:${colour}" clip-path="url(#p)"><rect width="${n(w)}" height="${n(tall)}" fill="${colour}"/><g class="move">${draw(true)}</g><g class="still">${draw(false)}</g></g></g>`;
  };
  const chip = places.find((p) => p.chip == 'forecast'),
    small = places.find((p) => p.chip == 'icon');
  const font = face('Geist', places.map((p) => p.text ?? '').join(''));
  for (const [theme, { ink }] of Object.entries(THEMES))
    svg(
      `hero-${theme}`,
      W,
      H,
      'I’m Bernard. Day to day, I figure out what may happen next, keep the data clean and check if an idea really works. Then I make it simple enough to use. I built Roomio the same way.',
      `${font}text{font:500 ${SIZE}px Geist,sans-serif;letter-spacing:-.045em;fill:${ink}}.in{animation:in 620ms ease backwards}@keyframes in{from{opacity:0}}` +
        `.key{transform-box:fill-box;transform-origin:center;animation:key 2.6s cubic-bezier(.77,0,.175,1) 3s infinite}@keyframes key{0%,45%{transform:rotate(0)}62%,78%{transform:rotate(18deg)}100%{transform:rotate(0)}}${STILL}`,
      `<defs><clipPath id="p"><rect width="${n(chip.w)}" height="${n(chip.h)}" rx="${n(chip.h / 2)}"/></clipPath><clipPath id="i"><rect width="${n(small.w)}" height="${n(small.h)}" rx="${n(small.h * 0.24)}"/></clipPath></defs>` +
        `<g class="move">${colours.map((_, i) => line(i, true)).join('')}</g><g class="still">${colours.map((_, i) => line(i, false)).join('')}</g>${places.map(word).join('')}`,
    );
}

/* ---- Roomio: the screens of the app, and then the web, as the switch of the site does ---- */
function roomio() {
  const H = 400,
    w = 134,
    h = (w * 1900) / 874,
    T = 16,
    pc = (t) => `${n3((t / T) * 100)}%`,
    /* turn and height, as in Roomio.astro */
    lie = [[-2, 0.01], [1.4, -0.015], [-0.8, 0.01], [1.6, -0.01], [-1.4, 0.015]],
    WEB = 7,
    APP = 14,
    MOVE = 0.72,
    ease = 'animation-timing-function:cubic-bezier(.32,.72,0,1)',
    back = glow(['#DED4F5', '#F6CFE0', '#FFEBCB', '#BDB8F7'], W, H),
    says = ['Choose a flat by the', 'people who live there.'];
  /* there and back: a until the web comes, b until the app comes */
  const swap = (name, a, b, go = 0, come = 0) =>
    `.${name}{transform:${a};animation:${name} ${T}s infinite}@keyframes ${name}{0%,${pc(WEB + go)}{transform:${a};${ease}}${pc(WEB + go + MOVE)},${pc(APP + come)}{transform:${b};${ease}}${pc(APP + come + MOVE)},100%{transform:${a}}}`;
  const cards = lie.map(([r, y], i) => {
    const x = (i - 2) * w * 1.12;
    return {
      style:
        swap(`c${i}`, `translate(${n(x)}px,${n(y * h)}px) rotate(${r}deg)`, `translate(${n(x)}px,${n(h * 1.6)}px) rotate(${r * 4}deg)`, i * 0.035, 0.14 + i * 0.045) +
        `.d${i}{animation:d${i} 900ms ${400 + i * 60}ms cubic-bezier(.22,1,.3,1) backwards}@keyframes d${i}{from{transform:translate(${n(-x)}px,${n(h * 0.06)}px) rotate(${i * 3 - 6}deg) scale(.94)}}`,
      body: `<g class="c${i}"><g class="d${i}"><rect x="${-w / 2}" y="${n(-h / 2)}" width="${w}" height="${n(h)}" rx="9" fill="#fff" filter="url(#s)"/><image href="${webp(join(SITE, `src/images/app/en/${i + 1}.png`), 402, 84)}" x="${-w / 2}" y="${n(-h / 2)}" width="${w}" height="${n(h)}" clip-path="url(#k)"/></g></g>`,
    };
  });
  const ww = 456,
    bar = 15,
    wh = bar + (ww * 1318) / 2310,
    wx = (W - ww) / 2,
    wy = H - 26 - wh,
    site = `<g class="web"><rect x="${wx}" y="${n(wy)}" width="${ww}" height="${n(wh)}" rx="8" fill="#fff" filter="url(#s)"/>${range(3, (i) => `<circle cx="${wx + 11 + i * 9}" cy="${n(wy + bar / 2)}" r="2.7" fill="#E2E3E6"/>`).join('')}<image href="${webp(join(SITE, 'src/images/app/en/site.jpg'), 1100, 80)}" x="${wx}" y="${n(wy + bar)}" width="${ww}" height="${n(wh - bar)}" clip-path="url(#w)"/></g>`;
  const half = 68,
    sx = W / 2 - half;
  svg(
    'roomio',
    W,
    H + 28,
    'Roomio: choose a flat by the people who live there. The screens of the app, and then the web.',
    `${face('Plus Jakarta Sans', `${says.join('')}See RoomioAppWeb`)}text{font:700 19px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.035em;fill:${INK}}.small{font-size:15.5px;letter-spacing:-.015em}${back.style}${back.end}${cards.map((c) => c.style).join('')}` +
      `${swap('web', `translate(0px,${n(wh * 1.3)}px) rotate(2deg)`, 'translate(0px,0px) rotate(0deg)', 0.12)}.web{transform-origin:${W / 2}px ${H}px}${swap('thumb', 'translate(0px,0px)', `translate(${half}px,0px)`)}${STILL}`,
    `<defs><clipPath id="b"><rect width="${W}" height="${H}" rx="16"/></clipPath><clipPath id="k"><rect x="${-w / 2}" y="${n(-h / 2)}" width="${w}" height="${n(h)}" rx="9"/></clipPath><clipPath id="w"><path d="M${wx} ${n(wy + bar)}h${ww}v${n(wh - bar - 8)}a8 8 0 0 1-8 8h${16 - ww}a8 8 0 0 1-8-8z"/></clipPath><clipPath id="i"><rect x="24" y="22" width="44" height="44" rx="10.5"/></clipPath>${shadow('s', 9, 9, 0.2)}</defs>` +
      `<g clip-path="url(#b)">${back.body}<g transform="translate(${W / 2} 238)">${cards.map((c) => c.body).join('')}</g>${site}</g>` +
      `<image href="${webp(join(SITE, 'src/images/icon.png'), 128, 90)}" x="24" y="22" width="44" height="44" clip-path="url(#i)"/><text x="80" y="41">${says[0]}</text><text x="80" y="63">${says[1]}</text>` +
      `<rect x="${sx - 4}" y="23" width="${half * 2 + 8}" height="42" rx="13" fill="#fff" fill-opacity=".55"/><rect class="thumb" x="${sx}" y="27" width="${half}" height="34" rx="9.5" fill="#fff"/><text class="small" x="${sx + half / 2}" y="49.5" text-anchor="middle">App</text><text class="small" x="${sx + half * 1.5}" y="49.5" text-anchor="middle">Web</text>` +
      `<rect x="${W - 24 - 118}" y="23" width="118" height="42" rx="12" fill="${INK}"/><text class="small" x="${W - 24 - 59}" y="49.5" text-anchor="middle" style="fill:#fff">See Roomio</text>`,
  );
}

/* ---- a project, as its card on the site: a film of it working, and its name under it ---- */
function project({ name, line, tools, year, glow: colours, clip, loops }, i) {
  const CARD = 413,
    PAD = 27,
    w = CARD - PAD * 2,
    h = (w * 600) / 960,
    H = Math.round(h + PAD * 2),
    /* it rests at the end, fades and starts again (src/page/made.js) */
    REST = loops ? 0 : 1.8,
    FADE = loops ? 0 : 0.42,
    FILM = 720,
    /* the two of a row touch the edges of the README, with the gap in the middle */
    x = i % 2 ? 10 : 0,
    back = glow(colours, CARD, H),
    { first, patches, length } = film(join(SITE, `public/made/${clip}-en.mp4`), FILM, 450, 12),
    all = length + REST + FADE,
    pc = (t) => `${n3((t / all) * 100)}%`,
    whole = ({ w, h }) => w >= FILM - 8 && h >= 442,
    meta = `${tools}, ${year}`,
    font = face('Geist', name + line + meta);
  /* a part stays until one that covers everything has come */
  const parts = patches.map((patch, j) => ({ ...patch, until: patches.slice(j + 1).find(whole)?.at }));
  const films =
    `<image id="f" href="${first}" width="${FILM}" height="450"/>` +
    parts.map(({ x, y, w, h, image }, j) => `<image class="f${j}" href="${image}" x="${x}" y="${y}" width="${w}" height="${h}"/>`).join('') +
    (FADE ? '<use href="#f" class="again"/>' : '');
  const frames = parts
    .map(({ at, until }, j) => `.f${j}{animation:f${j} ${n3(all)}s step-end infinite}@keyframes f${j}{0%{opacity:0}${pc(at)}{opacity:1}${until ? `${pc(until + 0.03)}{opacity:0}` : ''}100%{opacity:${until ? 0 : 1}}}`)
    .join('');
  for (const [theme, { ink, soft }] of Object.entries(THEMES))
    svg(
      `${clip}-${theme}`,
      423,
      H + 104,
      `${name}: ${line} ${meta}.`,
      `${font}text{font:430 15px Geist,sans-serif;letter-spacing:-.015em;fill:${ink}}.name{font-size:21px;font-weight:550;letter-spacing:-.035em}.soft{font-size:14px;fill:${soft}}${back.style}${back.end}${frames}` +
        (FADE ? `.again{opacity:0;animation:again ${n3(all)}s linear infinite}@keyframes again{0%,${pc(all - FADE)}{opacity:0}100%{opacity:1}}` : '') +
        STILL,
      `<defs><clipPath id="b"><rect width="${CARD}" height="${H}" rx="16"/></clipPath><clipPath id="k"><rect width="${FILM}" height="450" rx="14"/></clipPath>${shadow('s', 8, 9, 0.24)}</defs>` +
        `<g transform="translate(${x})"><g clip-path="url(#b)">${back.body}</g><g transform="translate(${PAD} ${PAD}) scale(${n3(w / FILM)})"><rect width="${FILM}" height="450" rx="14" fill="#fff" filter="url(#s)"/><g clip-path="url(#k)">${films}</g></g>` +
        `<text class="name" y="${H + 30}">${esc(name)}</text><text y="${H + 52}">${esc(line)}</text><text class="soft" y="${H + 74}">${esc(meta)}</text></g>`,
    );
}

/* ---- where I have been ---- */
function path() {
  const ROW = 44,
    HEAD = 30,
    X = [0, 176, 440],
    step = (W - X[2]) / YEARS.length,
    H = HEAD + ROW * jobs.length + 2,
    font = face('Geist', jobs.map((j) => j.place + j.role).join('') + YEARS.join(''));
  for (const [theme, { ink, soft, rule }] of Object.entries(THEMES))
    svg(
      `path-${theme}`,
      W,
      H,
      `My path: ${jobs.map(({ place, role, years: [a, b], now }) => `${place}, ${role}, ${now ? `since ${a}` : `${a} to ${b}`}`).join('; ')}.`,
      `${font}text{font:430 17px Geist,sans-serif;letter-spacing:-.02em;fill:${soft}}.place{font-weight:500;fill:${ink}}.year{font-size:13.5px;letter-spacing:0;font-variant-numeric:tabular-nums}`,
      YEARS.map((year, i) => `<text class="year" x="${n(X[2] + i * step)}" y="16">${year}</text>`).join('') +
        jobs
          .map(({ place, role, years: [a, b], colour }, i) => {
            const y = HEAD + i * ROW;
            return `<path d="M0 ${y + 0.5}H${W}" stroke="${rule}"/><text class="place" x="0" y="${y + 28}">${esc(place)}</text><text x="${X[1]}" y="${y + 28}">${esc(role)}</text><rect x="${n(X[2] + (a - YEARS[0]) * step)}" y="${y + 14}" width="${n((b - a + 1) * step)}" height="16" rx="5" fill="${colour}"/>`;
          })
          .join(''),
    );
}

opening();
roomio();
made.forEach(project);
path();
