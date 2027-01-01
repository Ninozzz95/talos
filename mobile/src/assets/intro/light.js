const TAU = Math.PI * 2;
const reach = 118 / Math.SQRT2;
const nodes = [[0, 145, 26.5], [0, 25, 22.5], [-reach, 25 - reach, 18.5], [0, -88, 18.5], [reach, 25 - reach, 18.5]];
const paths = [[0, 1, 1, .9], [1, 2, 2, .85], [1, 3, 2, .85], [1, 4, 2, .85]];
const starts = [.05, 1.82, 2.78, 2.78, 2.78], bursts = [.86, 2.06, 3.02, 3.02, 3.02];
const clamp = x => Math.min(1, Math.max(0, x));
function smooth(a, b, t) { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); }

function project(m, x, y, z) {
  const k = 80 / 36 / (945 - m[2] * x - m[8] * z);
  return [.5 + (m[0] * x + m[6] * z) * k, .5 - y * k, k];
}
// Resolve the platform's actual CSS colour, including color-mix() in light themes.

export function palette(el) {
  const sampler = document.createElement('canvas');
  sampler.width = sampler.height = 1;
  const sample = sampler.getContext('2d', { willReadFrequently: true });
  const css = getComputedStyle(el).color;
  sample.fillStyle = css;
  sample.fillRect(0, 0, 1, 1);
  const rgb = Array.from(sample.getImageData(0, 0, 1, 1).data).slice(0, 3);
  const hex = '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  const color = (shade = 0, a = 1) => 'rgba(' + rgb.map(x => Math.round(shade < 0 ? x * (1 + shade) : x + (255 - x) * shade)).join(',') + ',' + clamp(a) + ')';
  return { hex, color };
}
// Geometry, lens colours and pulse timing from the TALOS V3 preview.

export function makeLight(low, high) {
  const halo = low.getContext('2d'), ctx = high.getContext('2d'), S = high.width;

  function mist(x, y, r, ink, strength) {
    if (strength <= .001)
      return;
    const g = halo.createRadialGradient(x, y, 0, x, y, r);
    for (const [u, a] of [[0, .76], [.24, .49], [.46, .21], [.72, .05], [1, 0]])
      g.addColorStop(u, ink(0, a * strength));
    halo.fillStyle = g;
    halo.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function disc(c, r) { c.beginPath(); c.arc(0, 0, r, 0, TAU); }

  function beam(c, x, y, u, v, tint, width) {
    c.strokeStyle = tint;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }

  return (p, m, palette) => {
    const ink = palette.color, base = palette.hex, t = p * 4;
    for (const c of [ctx, halo]) {
      c.resetTransform();
      c.clearRect(0, 0, S, S);
      c.lineCap = 'round';
      c.lineJoin = 'round';
    }
    const spot = (x, y, z) => project(m, x, y, z).map(q => q * S);
    // Propagate the pulse along the four conductors before lighting each lens.
    for (const [i, j, start, duration] of paths) {
      const u = (t - start) / duration, level = clamp(u);
      if (!level)
        continue;
      const a = nodes[i], b = nodes[j], dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      const at = q => { const f = (a[2] + q * (length - a[2] - b[2])) / length; return spot(a[0] + f * dx, a[1] + f * dy, 4.87); };
      const [x0, y0, k] = at(0), [x, y] = at(level);
      beam(halo, x0, y0, x, y, ink(0, .09), 11 * k);
      beam(ctx, x0, y0, x, y, ink(0, .41), 5.5 * k);
      beam(ctx, x0, y0, x, y, base, 2.35 * k);
      if (u < 1.12) {
        const amp = smooth(0, .08, u) * (1 - smooth(.94, 1.12, u));
        const [x1, y1] = at(clamp(u - .38));
        const trail = ctx.createLinearGradient(x1, y1, x, y);
        trail.addColorStop(0, ink(0, 0));
        trail.addColorStop(1, ink(.75, .95 * amp));
        beam(ctx, x1, y1, x, y, trail, 2.4 * k);
        mist(x, y, k * 26, ink, .88 * amp);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(y - y0, x - x0));
        ctx.scale(k * 16, k * 4.4);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, ink(.94, amp));
        g.addColorStop(.24, ink(.6, .81 * amp));
        g.addColorStop(.62, ink(0, .32 * amp));
        g.addColorStop(1, ink(0, 0));
        ctx.fillStyle = g;
        disc(ctx, 1);
        ctx.fill();
        ctx.restore();
      }
    }
    for (let i = 0; i < nodes.length; i++) {
      const [x, y, R] = nodes[i], [X, Y, K] = spot(x, y, 14.35);
      const power = smooth(starts[i], starts[i] + (i ? .26 : .9), t);
      const flash = Math.exp(-(((t - bursts[i]) / .225) ** 2));
      const heat = (1 - .17 * smooth(3, 4, t)) * power;
      const lens = R - 9;
      mist(X, Y, K * R * 2.85, ink, heat * .82 + flash * .55);
      ctx.save();
      ctx.setTransform(m[0] * K, 0, 0, -K, X, Y);
      function ring(r, tint, w) { disc(ctx, r); ctx.lineWidth = w; ctx.strokeStyle = tint; ctx.stroke(); }
      ring(R - 3.1, ink(0, .36 + heat * .49), .9);
      ring(lens + .37, ink(0, .46 + .45 * heat), 1.25);
      if (i === 0 && power < 1) {
        disc(ctx, lens);
        ctx.fillStyle = ink(0, .21 * (1 - power));
        ctx.fill();
      }
      if (power > .001) {
        ctx.globalAlpha = power;
        const face = ctx.createRadialGradient(0, 0, 0, 0, 0, lens);
        face.addColorStop(0, ink(.56 + .36 * flash));
        face.addColorStop(.13, ink(.23 + .41 * flash));
        face.addColorStop(.43, base);
        face.addColorStop(.71, base);
        face.addColorStop(.95, ink(-.24));
        face.addColorStop(1, ink(-.43));
        ctx.fillStyle = face;
        disc(ctx, lens);
        ctx.fill();
        ring(lens - .72, ink(.5, .4 + .4 * flash), .56);
        ring(R - 7.66, ink(.08, .75), .88);
        ring(R + .2, ink(0, .45), .65);
        const q = (t - starts[i] - (i ? .12 : .62)) / .77;
        if (q > 0 && q < 1)
          ring(R * (.99 + .94 * q), ink(0, .52 * Math.sin(Math.PI * q) * Math.pow(1 - q, .8)), 1.18);
        ring(R * 1.41, ink(0, .16 * heat), .84);
      }
      ctx.restore();
    }
  };
}
