// صفحة استعادة كلمة المرور في وضع Supabase: تقرأ access_token من الرابط وترسله للخادم (لا مفاتيح في المتصفح).
const params = new URLSearchParams(location.hash.slice(1));
const token = params.get('access_token');
const err = document.getElementById('e');
if (!token) err.textContent = 'رابط الاستعادة غير صالح أو منتهي';
document.getElementById('f').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  err.textContent = '';
  const res = await fetch('/api/auth/reset-supabase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessToken: token, password: document.getElementById('p').value }) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) { location.href = '/#/login'; } else err.textContent = data?.error?.message || 'تعذّر تغيير كلمة المرور';
});
