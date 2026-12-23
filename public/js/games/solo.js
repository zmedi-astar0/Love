// الألعاب الفردية ضد الجهاز. كل دالة ترجع دالة تنظيف
const btn = (k, t) => `<button class="btn" data-k="${k}">${t}</button>`;
const bar = (s) => `<div dir="ltr" class="row" style="justify-content:center">${s}</div>`;

function canvas(root, controls, onKey, step, draw) {
  root.innerHTML = `<b></b><canvas width="320" height="420" style="width:100%;max-width:360px;margin:auto;border-radius:16px;touch-action:none"></canvas>${bar(controls + btn('new', '🔄 من جديد'))}`;
  const cv = root.querySelector('canvas'); const g = cv.getContext('2d'); const info = root.querySelector('b');
  let s = {}; let last = 0; let id;
  const loop = (t) => { const dt = Math.min(2, (t - last) / 16.7 || 1); last = t; if (!s.over) step(s, dt); draw(g, s); info.textContent = `النقاط: ${s.score}${s.over ? ' · خلصت الجولة 💔' : ''}`; id = requestAnimationFrame(loop); };
  const reset = () => { s = { score: 0 }; onKey(s, 'new'); };
  const click = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k === 'new') reset(); else if (k) onKey(s, k); };
  const point = (e) => { const r = cv.getBoundingClientRect(); onKey(s, e.type, (e.clientX - r.left) * 320 / r.width, (e.clientY - r.top) * 420 / r.height); };
  root.addEventListener('click', click); cv.onpointerdown = cv.onpointermove = cv.onpointerup = point;
  reset(); id = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(id); root.removeEventListener('click', click); };
}
const clear = (g, c) => { g.fillStyle = c; g.fillRect(0, 0, 320, 420); };
const em = (g, t, x, y, n = 30) => { g.font = `${n}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };

function snake(root) {
  const D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }; let speed = 8; let bg = 0; let from;
  const turn = (s, k) => { const d = D[k]; if (d && (d[0] !== -s.dir[0] || d[1] !== -s.dir[1])) s.next = d; };
  return canvas(root, btn('left', '◀') + btn('up', '▲') + btn('down', '▼') + btn('right', '▶') + btn('slow', '🐢') + btn('fast', '🐇') + btn('bg', '🎨'), (s, k, x, y) => {
    if (k === 'new') Object.assign(s, { body: [[5, 10], [4, 10], [3, 10]], dir: [1, 0], next: [1, 0], food: [10, 10], wait: 0 });
    else if (k === 'slow') speed = Math.min(16, speed + 2); else if (k === 'fast') speed = Math.max(4, speed - 2); else if (k === 'bg') bg = (bg + 1) % 3;
    else if (k === 'pointerdown') from = [x, y];
    else if (k === 'pointerup' && from) { const dx = x - from[0]; const dy = y - from[1]; turn(s, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); }
    else turn(s, k);
  }, (s, dt) => {
    if ((s.wait += dt) < speed) return; s.wait = 0; s.dir = s.next;
    const h = [s.body[0][0] + s.dir[0], s.body[0][1] + s.dir[1]];
    if (h[0] < 0 || h[0] > 15 || h[1] < 0 || h[1] > 20 || s.body.some((p) => p[0] === h[0] && p[1] === h[1])) { s.over = true; return; }
    s.body.unshift(h);
    if (h[0] === s.food[0] && h[1] === s.food[1]) { s.score++; do s.food = [Math.random() * 16 | 0, Math.random() * 21 | 0]; while (s.body.some((p) => p[0] === s.food[0] && p[1] === s.food[1])); } else s.body.pop();
  }, (g, s) => {
    clear(g, ['#10331f', '#2a1540', '#0d2b45'][bg]);
    s.body.forEach(([x, y], i) => { g.fillStyle = i % 2 ? '#4caf50' : '#8bc34a'; g.beginPath(); g.arc(x * 20 + 10, y * 20 + 10, i ? 10 : 12, 0, 7); g.fill(); });
    em(g, '👀', s.body[0][0] * 20 + 10, s.body[0][1] * 20 + 8, 14); em(g, '🍎', s.food[0] * 20 + 10, s.food[1] * 20 + 10, 20);
  });
}
function dino(root) {
  return canvas(root, btn('jump', '⬆ نط'), (s, k) => {
    if (k === 'new') Object.assign(s, { y: 0, v: 0, x: 340 }); else if ((k === 'jump' || k === 'pointerdown') && !s.y) s.v = 11;
  }, (s, dt) => {
    s.y = Math.max(0, s.y + s.v * dt); s.v = s.y ? s.v - 0.6 * dt : 0; s.x -= (4.5 + s.score * 0.2) * dt;
    if (s.x < -20) { s.x = 340 + Math.random() * 120; s.score++; }
    if (Math.abs(s.x - 60) < 26 && s.y < 30) s.over = true;
  }, (g, s) => { clear(g, '#fdf1f6'); g.fillStyle = '#b5838d'; g.fillRect(0, 320, 320, 4); em(g, '🧸', 60, 298 - s.y, 44); em(g, '🌵', s.x, 300, 38); em(g, '👩‍❤️‍👨', 290, 40); });
}
function cars(root) {
  const lane = (n) => 60 + n * 100;
  return canvas(root, btn('left', '◀ شمال') + btn('right', 'يمين ▶'), (s, k, x) => {
    if (k === 'new') Object.assign(s, { me: 1, other: 0, y: -40 });
    else if (k === 'left' || (k === 'pointerdown' && x < 160)) s.me = Math.max(0, s.me - 1);
    else if (k === 'right' || k === 'pointerdown') s.me = Math.min(2, s.me + 1);
  }, (s, dt) => {
    s.y += (4 + s.score * 0.25) * dt;
    if (s.y > 460) { s.y = -40; s.other = Math.random() * 3 | 0; s.score++; }
    if (s.other === s.me && Math.abs(s.y - 360) < 55) s.over = true;
  }, (g, s) => { clear(g, '#333'); g.fillStyle = '#fff'; for (const x of [110, 210]) for (let y = 0; y < 420; y += 60) g.fillRect(x - 2, y, 4, 30); em(g, '🚘', lane(s.me), 360, 56); em(g, '🚖', lane(s.other), s.y, 56); });
}
function hockey(root) {
  const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); };
  const serve = (s, d) => Object.assign(s, { x: 160, y: 210, vx: 2, vy: 3 * d });
  let bg = 0;
  return canvas(root, btn('bg', '🎨'), (s, k, x, y) => {
    if (k === 'new') { serve(s, 1); Object.assign(s, { mx: 160, my: 380, bx: 160, cpu: 0 }); } else if (k === 'bg') bg = (bg + 1) % 3;
    else if (k.startsWith('pointer')) { s.mx = x; s.my = Math.max(230, y); }
  }, (s, dt) => {
    s.x += s.vx * dt; s.y += s.vy * dt; s.bx += Math.max(-2.2, Math.min(2.2, s.x - s.bx)) * dt;
    if (s.x < 12 || s.x > 308) { s.vx *= -1; s.x = Math.max(12, Math.min(308, s.x)); }
    for (const [px, py] of [[s.mx, s.my], [s.bx, 40]]) { const dx = s.x - px; const dy = s.y - py; const d = Math.hypot(dx, dy) || 1; if (d < 36) { s.vx = dx / d * 5; s.vy = dy / d * 5; s.x = px + dx / d * 36; s.y = py + dy / d * 36; } }
    if (s.y < 12 || s.y > 408) { const goal = Math.abs(s.x - 160) < 60; if (!goal) { s.vy *= -1; s.y = Math.max(12, Math.min(408, s.y)); return; } const mine = s.y < 12; if (mine) s.score++; else s.cpu++; serve(s, mine ? -1 : 1); if (s.score >= 5 || s.cpu >= 5) s.over = true; }
  }, (g, s) => { clear(g, ['#0b4f8a', '#5a1846', '#14532d'][bg]); g.fillStyle = '#eee'; g.fillRect(100, 0, 120, 8); g.fillRect(100, 412, 120, 8); g.fillRect(0, 208, 320, 2); disc(g, s.x, s.y, 12, '#111'); disc(g, s.mx, s.my, 24, '#e63946'); disc(g, s.bx, 40, 24, '#ffb703'); em(g, `${s.cpu}`, 24, 180); });
}
function tictactoe(root) {
  let b; const L = ['012', '345', '678', '036', '147', '258', '048', '246'];
  const win = (m) => L.some((l) => [...l].every((i) => b[i] === m));
  const paint = () => { root.innerHTML = `<b>${win('X') ? 'كسبت 💖' : win('O') ? 'الجهاز كسب' : b.every(Boolean) ? 'تعادل' : 'دورك'}</b><div class="ttt" style="margin:auto">${b.map((c, i) => `<button class="ttt-cell ${c}" data-i="${i}">${c}</button>`).join('')}</div>${bar(btn('new', '🔄 من جديد'))}`; };
  const find = (m) => [...b.keys()].find((i) => { if (b[i]) return false; b[i] = m; const w = win(m); b[i] = ''; return w; });
  const click = (e) => {
    if (e.target.closest('[data-k]')) b = Array(9).fill('');
    else { const c = e.target.closest('[data-i]'); if (!c || b[c.dataset.i] || win('X') || win('O')) return; b[c.dataset.i] = 'X'; if (!win('X')) { const free = [...b.keys()].filter((i) => !b[i]); if (free.length) b[find('O') ?? find('X') ?? free[Math.random() * free.length | 0]] = 'O'; } }
    paint();
  };
  b = Array(9).fill(''); paint(); root.addEventListener('click', click);
  return () => root.removeEventListener('click', click);
}
function rps(root) {
  const H = ['✊', '✋', '✌️'];
  const paint = (t) => { root.innerHTML = `<b style="font-size:1.4rem">${t}</b>${bar(H.map((h, i) => btn(i, `<span style="font-size:2.5rem">${h}</span>`)).join(''))}`; };
  const click = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k === undefined) return; const c = Math.random() * 3 | 0; paint(`${H[k]} ضد ${H[c]}<br>${+k === c ? 'تعادل' : (+k - c + 3) % 3 === 1 ? 'كسبت 💖' : 'خسرت'}`); };
  paint('اختار'); root.addEventListener('click', click);
  return () => root.removeEventListener('click', click);
}
export const EXTRA = {
  snake: ['الثعبان', 'سرعة وخلفيات.', snake], obstacleRace: ['سباق العوائق', 'نط فوق الصبار.', dino], carRace: ['سباق العربيات', 'اهرب من العربيات.', cars],
  hockey: ['الهوكي', 'أول 5 أهداف.', hockey], tictactoe: ['إكس أو', 'ضد الجهاز.', tictactoe], rps: ['حجر ورقة مقص', 'ضد الجهاز.', rps],
};
