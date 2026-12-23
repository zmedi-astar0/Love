import { html, icon, raw } from '../lib/dom.js';
import { t } from '../i18n.js';

export function mount(el) {
  const letters = [...'LOVE'].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('') + '<span class="gap"></span>' + [...'SPACE'].map((c, i) => `<span style="--i:${i + 4}">${c}</span>`).join('');
  el.innerHTML = html`
    <section class="landing">
      <div class="hero-stage" id="stage"><div class="hero-heart"><img src="assets/site-image.jpg" alt="LOVE SPACE" style="width:100%;height:100%;object-fit:cover;border-radius:50%"></div></div>
      <h1 class="brand-word" aria-label="LOVE SPACE">${raw(letters)}</h1>
      <p class="tagline">${t('الألعاب الفردية والواجهة تعمل مباشرة. الحسابات والدردشة والجلسات والألعاب المشتركة تحتاج إلى Backend خارجي غير متصل بـ GitHub Pages.')}</p>
      <div class="row wrap" style="justify-content:center">
        <a class="btn btn-primary" href="#/register">${t('إنشاء حساب')}</a>
        <a class="btn" href="#/login">${t('تسجيل الدخول')}</a>
        <a class="btn" href="#/solo">اللعب الفردي</a>
      </div>
      <div class="features">
        <div class="card feature">${icon('lock')}<b>خاصة بالكامل</b><span class="muted">جلسة لشخصين فقط بكود دعوة فريد، ولا أحد يدخل غيركما.</span></div>
        <div class="card feature">${icon('chat')}<b>شات حي</b><span class="muted">ميزة تتطلب Backend خارجيًا: رسائل وصور وتسجيلات صوتية وملصقات وردود.</span></div>
        <div class="card feature">${icon('gamepad')}<b>17 لعبة لاثنين</b><span class="muted">تتطلب Backend خارجيًا؛ الألعاب الفردية متاحة دون حساب.</span></div>
        <div class="card feature">${icon('clock')}<b>تنتهي في وقتها</b><span class="muted">تختاران مدة الجلسة، وبعدها تُحذف رسائلها وملفاتها المؤقتة.</span></div>
      </div>
    </section>`.s;
  const stage = el.querySelector('#stage');
  const heart = el.querySelector('.hero-heart');
  const move = (e) => {
    const r = stage.getBoundingClientRect();
    heart.style.setProperty('--rx', (((e.clientX - r.left) / r.width - 0.5) * 40).toFixed(1));
    heart.style.setProperty('--ry', (((e.clientY - r.top) / r.height - 0.5) * -40).toFixed(1));
  };
  addEventListener('pointermove', move);
  return { destroy: () => removeEventListener('pointermove', move) };
}
