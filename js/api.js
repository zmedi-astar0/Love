// عميل REST: يعيد البيانات أو يرمي Error برسالة عربية جاهزة للعرض
export class ApiError extends Error { constructor(msg, code, status) { super(msg); this.code = code; this.status = status; } }

async function request(method, url, body, isForm = false) {
  let res;
  try {
    res = await fetch(url, { method, credentials: 'same-origin', signal: isForm ? undefined : AbortSignal.timeout?.(15000), headers: body && !isForm ? { 'Content-Type': 'application/json' } : {}, body: body ? (isForm ? body : JSON.stringify(body)) : undefined });
  } catch { throw new ApiError('تعذّر الاتصال بالخادم. تحقق من الإنترنت', 'network', 0); }
  let data = null;
  try { data = await res.json(); } catch { /* لا محتوى */ }
  if (!res.ok) throw new ApiError(data?.error?.message || 'حدث خطأ غير متوقع', data?.error?.code, res.status);
  return data;
}
// تصغير صور الموبيل الكبيرة قبل الرفع (GIF والصوت كما هي)
async function shrink(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  if (file.size < 1024 * 1024 && /jpeg|png|webp/.test(file.type)) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))) || file;
  } catch { return file; }
}
export const api = {
  get: (u) => request('GET', u),
  post: (u, b = {}) => request('POST', u, b),
  patch: (u, b) => request('PATCH', u, b),
  async upload(u, file, extra = {}) {
    file = await shrink(file);
    const fd = new FormData();
    fd.append('file', file);
    Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
    return request('POST', u, fd, true);
  },
};
