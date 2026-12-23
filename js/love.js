// أسئلة ومعلومات من الطرفين + بطاقات لعبة الحب (لا تُحفظ)
import { emitAck } from './socket.js';
import { toast, modal, html } from './lib/dom.js';
const CARDS = ['احكي أول حاجة لفتت نظرك فيا', 'قول 3 حاجات بتحبها فيا', 'ابعتلي رسالة صوتية فيها كلمة حلوة', 'إيه أحلى ذكرى لينا؟', 'لو هنسافر بكرة، تختار فين؟', 'غنّيلي سطر من أغنية بتفكرك بيا', 'إيه الحاجة اللي نفسك نعملها سوا؟'];
const send = (type, text) => emitAck('love', { type, text }).then(() => true).catch((e) => { toast(e.message, 'bad'); return false; });
const card = (text) => modal(html`<div class="love-flip"><span>💞</span><p>${text}</p></div>`);
function ask(title, type) {
  const m = modal(html`<div class="center"><h3>${title}</h3><textarea class="input" maxlength="300"></textarea><button class="btn btn-primary btn-block" data-send>إرسال</button></div>`);
  m.el.querySelector('[data-send]').onclick = async () => { const t = m.el.querySelector('textarea').value.trim(); if (t && await send(type, t)) { m.close(); toast('اتبعت', 'good'); } };
}
export function onLove({ type, text }) {
  if (type === 'card') return card(text);
  if (type === 'a') return card(`الإجابة: ${text}`);
  const m = modal(html`<div class="love-flip"><span>❓</span><p>${text}</p><button class="btn btn-primary" data-r>رد</button></div>`);
  m.el.querySelector('[data-r]').onclick = () => { m.close(); ask(text, 'a'); };
}
const btn = document.createElement('button');
btn.className = 'btn love-btn'; btn.textContent = '💌'; btn.setAttribute('aria-label', 'أسئلة ولعبة الحب');
btn.onclick = () => {
  const m = modal(html`<div class="center"><h3>لعبة الحب</h3><button class="btn btn-primary btn-block" data-card>اسحب بطاقة</button><button class="btn btn-block" data-q>اكتب سؤال أو معلومة</button></div>`);
  m.el.querySelector('[data-card]').onclick = async () => { const t = CARDS[Math.floor(Math.random() * CARDS.length)]; m.close(); if (await send('card', t)) card(t); };
  m.el.querySelector('[data-q]').onclick = () => { m.close(); ask('سؤالك أو معلومتك', 'q'); };
};
document.body.appendChild(btn);
