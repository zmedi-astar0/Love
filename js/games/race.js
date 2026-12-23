// سباقات الحركة: كل لاعب يحاكي سباقه محليًا من نفس البذرة، ويرسل تقدمه، والخادم يتحقق ويحدد الفائز.
import { html, icon } from '../lib/dom.js';
import { makeClock, keyDir, swipeDir } from './kit.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const KINDS = {
  car: {
    W: 360, H: 560, hint: 'اسحب يمينًا ويسارًا أو استخدم الأسهم لتغيير المسار',
    obstacles(rng, length) { const out = []; let d = 60; while (d < length - 30) { const a = Math.floor(rng() * 3); out.push({ d, lane: a, k: Math.floor(rng() * 3) }); if (rng() < 0.28) out.push({ d, lane: (a + 1 + Math.floor(rng() * 2)) % 3, k: 0 }); d += 26 + rng() * 22; } return out; },
  },
  runner: {
    W: 640, H: 300, hint: 'اضغط أو المس الشاشة أو مسافة للقفز',
    obstacles(rng, length) { const out = []; let d = 50; while (d < length - 20) { out.push({ d, h: 30 + Math.floor(rng() * 28) }); d += 17 + rng() * 17; } return out; },
  },
};

function makeRace(kind) {
  const K = KINDS[kind];
  return {
    mount(el, { me, partner, send }) {
      const clock = makeClock();
      el.innerHTML = html`<div class="gm-center"><div class="tracks"><div><span>أنت</span><div class="progress"><i id="tm"></i></div><span id="lm"></span></div><div><span>${partner.displayName}</span><div class="progress"><i id="tp"></i></div><span id="lp"></span></div></div>
        <canvas id="c" class="game-canvas ${kind === 'car' ? 'tall' : ''}" width="${K.W}" height="${K.H}"></canvas><p class="hint">${K.hint}</p></div>`.s;
      const cv = el.querySelector('#c'); const ctx = cv.getContext('2d');
      let v = null; let obs = []; let raf; let prev = 0; let sentAt = 0; let paused = false; let done = false;
      const sim = { d: 0, v: 0, lives: 3, lane: 1, x: 1, y: 0, vy: 0, inv: 0, slow: 0 };
      const other = { d: 0, lives: 3 };
      const lanes = [90, 180, 270];
      let hero = localStorage.getItem('ls_hero') || '🧸';
      const emoji = (ch, x, y, size) => { ctx.font = `${size}px system-ui`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(ch, x, y); };
      const car = (x, y, color) => {
        const box = (c, dx, dy, w, h, r) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x + dx, y + dy, w, h, r); ctx.fill(); };
        for (const dx of [-25, 17]) for (const dy of [-26, 10]) box('#000', dx, dy, 8, 18, 3);
        box(color, -21, -34, 42, 68, 14); box('#bfe6ff', -15, -16, 30, 15, 5); box('#bfe6ff', -14, 14, 28, 9, 4);
        box('#fff3a0', -16, -32, 9, 5, 2); box('#fff3a0', 7, -32, 9, 5, 2);
      };
      const lives = (n) => '♥'.repeat(Math.max(0, n));
      const act = (d) => { if (kind === 'car') { if (d === 'left') sim.lane = Math.max(0, sim.lane - 1); if (d === 'right') sim.lane = Math.min(2, sim.lane + 1); } else if ((d === 'up') && sim.y === 0) sim.vy = -520; };
      const key = (e) => { if (e.code === 'Space' || e.key === 'ArrowUp') { e.preventDefault(); act('up'); } const d = keyDir[e.key]; if (d) act(d); };
      addEventListener('keydown', key);
      if (kind === 'car') {
        cv.insertAdjacentHTML('afterend', '<div class="pad"><button class="btn" data-d="left" aria-label="شمال">◀</button><button class="btn" data-d="right" aria-label="يمين">▶</button></div>');
        el.querySelectorAll('.pad button').forEach((b) => b.addEventListener('pointerdown', () => act(b.dataset.d)));
        swipeDir(cv, act); // السحب فقط على الشاشة، بدون لمسة مزدوجة
      } else cv.addEventListener('pointerdown', () => act('up'));
      if (kind === 'runner') {
        cv.insertAdjacentHTML('beforebegin', '<div class="row">الشخصية ' + ['🧸', '🐰', '🐱', '🐼'].map((h) => `<button class="chip" data-hero="${h}">${h}</button>`).join('') + '</div>');
        el.querySelectorAll('[data-hero]').forEach((b) => b.addEventListener('click', () => { hero = b.dataset.hero; localStorage.setItem('ls_hero', hero); b.blur(); }));
      }
      cv.style.touchAction = 'none';

      function step(dt) {
        const [v0, acc, vmax] = kind === 'car' ? [25, 0.9, 50] : [12, 0.15, 22];
        sim.v = Math.max(sim.slow > 0 ? 9 : 0, Math.min(vmax, (sim.v || v0) + acc * dt));
        if (sim.slow > 0) { sim.slow -= dt; sim.v = Math.min(sim.v, 11); }
        sim.d += sim.v * dt; sim.inv = Math.max(0, sim.inv - dt);
        if (kind === 'runner') { sim.vy += 1500 * dt; sim.y = Math.min(0, sim.y + sim.vy * dt); if (sim.y === 0) sim.vy = 0; }
        else sim.x += (sim.lane - sim.x) * Math.min(1, dt * 14);
        if (sim.inv === 0) for (const o of obs) {
          if (Math.abs(o.d - sim.d) > 2.2) continue;
          const hit = kind === 'car' ? Math.abs(sim.x - o.lane) < 0.55 : -sim.y < o.h - 6;
          if (hit) { sim.lives--; sim.inv = 1.6; sim.slow = 1.2; break; }
        }
        if (sim.lives <= 0 || sim.d >= v.length) done = true;
      }
      function render() {
        const css = getComputedStyle(document.documentElement); const acc = css.getPropertyValue('--accent').trim();
        const { W, H } = K; ctx.clearRect(0, 0, W, H);
        if (kind === 'car') {
          ctx.fillStyle = '#20232e'; ctx.fillRect(40, 0, W - 80, H);
          ctx.strokeStyle = '#fff6'; ctx.lineWidth = 3; ctx.setLineDash([26, 22]); ctx.lineDashOffset = -(sim.d * 6) % 48;
          [135, 225].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }); ctx.setLineDash([]);
          const py = H - 110;
          for (const o of obs) { const y = py - (o.d - sim.d) * 6; if (y < -40 || y > H + 40) continue; car(lanes[o.lane], y, ['#ff8a2a', '#2a8cff', '#9b7bff'][o.k]); }
          car(90 + sim.x * 90, py, acc); ctx.globalAlpha = 1;
          const ey = py - (other.d - sim.d) * 6; if (ey > -40 && ey < H + 40) { ctx.globalAlpha = 0.4; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(180 - 18, ey - 30, 36, 60, 10); ctx.fill(); ctx.globalAlpha = 1; }
        } else {
          const g = 240; ctx.fillStyle = '#0d1a2b'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#1d3b2f'; ctx.fillRect(0, g, W, H - g);
          ctx.strokeStyle = '#fff3'; for (let x = -((sim.d * 10) % 80); x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, g + 14); ctx.lineTo(x + 40, g + 14); ctx.stroke(); }
          for (const o of obs) { const x = 100 + (o.d - sim.d) * 10; if (x < -40 || x > W + 40) continue; emoji('🌵', x, g, o.h + 6); }
          const fx = 100 + (v.length - sim.d) * 10; if (fx < W) { ctx.fillStyle = '#fff'; ctx.fillRect(fx, g - 120, 6, 120); emoji('💃', fx + 30, g, 56); }
          ctx.globalAlpha = sim.inv > 0 && Math.floor(sim.inv * 10) % 2 ? 0.35 : 1; emoji(hero, 100, g - 4 + sim.y, 44); ctx.globalAlpha = 1;
        }
        const left = (v.startAt - clock.now()) / 1000;
        if (left > 0) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = 'bold 80px system-ui'; ctx.textAlign = 'center'; ctx.fillText(Math.ceil(left), W / 2, H / 2 + 26); }
        el.querySelector('#tm').style.width = `${Math.min(100, (sim.d / v.length) * 100)}%`; el.querySelector('#tp').style.width = `${Math.min(100, (other.d / v.length) * 100)}%`;
        el.querySelector('#lm').textContent = lives(sim.lives); el.querySelector('#lp').textContent = lives(other.lives);
      }
      function loop(t) {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (t - prev) / 1000 || 0); prev = t;
        if (!v) return;
        if (!obs.length) obs = K.obstacles(mulberry32(v.seed), v.length);
        const running = !paused && !done && !v.over && clock.now() >= v.startAt;
        if (running) {
          step(dt);
          if (t - sentAt > 100 || done) { sentAt = t; send({ type: 'progress', d: sim.d, lives: sim.lives }); }
        }
        render();
      }
      raf = requestAnimationFrame(loop);
      return {
        update(s, room) { clock.sync(room); v = s; paused = room.paused; if (s.over) done = true; const o = s.racers[partner.id]; other.d = Math.max(other.d, o.d); other.lives = o.lives; },
        event(ev) { if (ev.type === 'pos' && ev.uid === partner.id) { other.d = Math.max(other.d, ev.d); other.lives = ev.lives; } },
        destroy() { cancelAnimationFrame(raf); removeEventListener('keydown', key); },
      };
    },
  };
}
export const carRace = makeRace('car');
export const obstacleRace = makeRace('runner');
