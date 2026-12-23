// اتصال Socket.IO وربط الأحداث العامة (إشعارات، جلسة، حضور، هدايا، دعوات ألعاب)
import { S, bus } from './state.js';
import { api } from './api.js';
import { toast, modal, html } from './lib/dom.js';
import { go } from './router.js';
import { giftPop, beep, partnerPop } from './fx.js';

export function emitAck(event, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!S.socket?.connected) return reject(new Error('الاتصال مقطوع، جارٍ إعادة المحاولة...'));
    S.socket.timeout(8000).emit(event, payload, (err, res) => {
      if (err) return reject(new Error('انتهت مهلة الاتصال'));
      if (!res?.ok) return reject(new Error(res?.error || 'تعذّر تنفيذ الطلب'));
      resolve(res);
    });
  });
}

export async function refreshSession() {
  const { session } = await api.get('/api/sessions/current');
  S.session = session;
  bus.emit('session', session);
  return session;
}

export function connectSocket() {
  if (S.socket) return;
  const s = io({ transports: ['websocket', 'polling'] });
  S.socket = s;
  s.on('connect', () => { S.online = true; bus.emit('socket:connect'); });
  s.on('disconnect', () => { S.online = false; bus.emit('socket:disconnect'); });
  s.on('notify', (n) => { S.unread++; bus.emit('unread'); bus.emit('notify', n); if (!['achievement', 'game'].includes(n.type)) toast(n.title); beep(660); });
  s.on('achievement', (a) => { toast(`إنجاز: ${a.title}`, 'good'); import('./fx.js').then((m) => m.playEffect('stars', 24)); });
  s.on('session:started', async () => { await refreshSession(); toast('انضم الطرف الآخر. الجلسة بدأت', 'good'); bus.emit('session:started'); if (S.session?.partner) partnerPop({ ...S.session.partner, online: undefined }, true); });
  s.on('session:ended', ({ reason }) => {
    const wasIn = !!S.session;
    S.session = null; bus.emit('session', null); bus.emit('session:ended', reason);
    if (wasIn && reason !== 'invite_expired') {
      modal(html`<h3>انتهت الجلسة</h3><p class="muted">${reason === 'expired' ? 'انتهت المدة المحددة للجلسة.' : 'تم إنهاء الجلسة.'} حُذفت الرسائل والملفات المؤقتة، وبقيت حساباتك وإنجازاتك.</p><button class="btn btn-primary btn-block" style="margin-top:16px" data-x>حسنًا</button>`).el.querySelector('[data-x]').onclick = (e) => e.target.closest('.modal-backdrop').remove();
    }
    go('/home');
  });
  s.on('presence', ({ userId, online }) => {
    const p = S.session?.partner;
    if (p && p.id === userId) { if (!!p.online !== online) partnerPop({ ...p, online: undefined }, online); p.online = online; bus.emit('presence', online); }
  });
  s.on('love', (d) => import('./love.js').then((m) => m.onLove(d)));
  s.on('rtc', (d) => import('./call.js').then((m) => m.onSignal(d)));
  s.on('gift:received', (g) => { giftPop(g); bus.emit('gift', g); });
  s.on('card:received', (c) => { bus.emit('card:received', c); });
  s.on('card:opened', (c) => bus.emit('card:opened', c));
  s.on('game:invite', (inv) => {
    if (location.hash.startsWith('#/space/play')) return;
    const m = modal(html`<h3>دعوة للعب</h3><p>${inv.from} يدعوك للعب <b>${inv.name}</b></p><div class="row" style="margin-top:16px"><button class="btn btn-primary spacer" data-y>انضم الآن</button><button class="btn spacer" data-n>لاحقًا</button></div>`);
    m.el.classList.add('invite');
    import('./fx.js').then((f) => f.playEffect('hearts', 16));
    m.el.querySelector('[data-y]').onclick = () => { m.close(); go('/space/play'); };
    m.el.querySelector('[data-n]').onclick = () => m.close();
  });
  for (const ev of ['game:state', 'game:event', 'game:closed', 'game:error', 'chat:message', 'chat:read', 'chat:deleted', 'chat:typing']) s.on(ev, (d) => bus.emit(ev, d));
}
export function disconnectSocket() { S.socket?.disconnect(); S.socket = null; }
