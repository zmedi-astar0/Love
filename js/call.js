// مكالمة صوتية بين الطرفين (WebRTC)، والسيرفر ينقل إشارات الاتصال فقط
import { S } from './state.js';
import { emitAck } from './socket.js';
import { toast, modal, html } from './lib/dom.js';
import { beep } from './fx.js';
let pc; let stream; let box; let ring; let queue = [];
const audio = new Audio(); audio.autoplay = true;
const send = (d) => emitAck('rtc', d).catch((e) => toast(e.message, 'bad'));
function end(tell) {
  if (tell) send({ type: 'end' });
  stream?.getTracks().forEach((t) => t.stop()); pc?.close(); box?.close(); ring?.close();
  pc = stream = box = ring = null; queue = [];
}
async function setup() {
  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => { if (e.candidate) send({ type: 'ice', c: e.candidate }); };
  pc.ontrack = (e) => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); };
  pc.onconnectionstatechange = () => { if (pc?.connectionState === 'failed') { toast('تعذّر توصيل المكالمة على هذه الشبكة', 'bad'); end(true); } };
  box = modal(html`<div class="center"><h3>📞 مكالمة صوتية</h3><button class="btn btn-danger" data-hang>إنهاء المكالمة</button></div>`, { onClose: () => { if (box) { box = null; end(true); } } });
  box.el.querySelector('[data-hang]').onclick = () => end(true);
}
const fail = () => { toast('اسمح باستخدام الميكروفون (ويلزم رابط https)', 'bad'); end(true); };
export async function startCall() {
  if (pc) return;
  try { await setup(); await pc.setLocalDescription(await pc.createOffer()); send({ type: 'offer', sdp: pc.localDescription }); } catch { fail(); }
}
export async function onSignal(d) {
  if (d.type === 'end') return end(false);
  if (d.type === 'ice') { if (pc?.remoteDescription) await pc.addIceCandidate(d.c); else queue.push(d.c); return; }
  if (d.type === 'answer' && pc) await pc.setRemoteDescription(d.sdp);
  if (d.type === 'offer' && !pc) {
    ring = modal(html`<div class="center"><h3 class="ringing">📞 ${S.session?.partner?.displayName || ''} بيرن عليك</h3><button class="btn btn-primary" data-y>رد</button> <button class="btn btn-danger" data-n>رفض</button></div>`);
    const bell = setInterval(() => { if (!ring) return clearInterval(bell); beep(880); navigator.vibrate?.(300); }, 1200);
    ring.el.querySelector('[data-n]').onclick = () => end(true);
    ring.el.querySelector('[data-y]').onclick = async () => {
      ring.close(); ring = null;
      try {
        await setup(); await pc.setRemoteDescription(d.sdp);
        await pc.setLocalDescription(await pc.createAnswer()); send({ type: 'answer', sdp: pc.localDescription });
        for (const c of queue.splice(0)) await pc.addIceCandidate(c);
      } catch { fail(); }
    };
    return;
  }
  if (pc?.remoteDescription) for (const c of queue.splice(0)) await pc.addIceCandidate(c);
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-call]')) startCall(); });
