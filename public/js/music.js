// أغنية من جهاز المستخدم، تشتغل عنده فقط حتى يقفل الصفحة
const box = document.createElement('div');
box.className = 'music';
box.innerHTML = '<button class="btn" type="button" aria-label="أغنية حب">🎵</button><input type="file" accept="audio/*" hidden>';
const [btn, input] = box.children;
const audio = new Audio(); audio.loop = true;
btn.onclick = () => { if (!audio.src) input.click(); else if (audio.paused) audio.play(); else audio.pause(); };
btn.ondblclick = () => input.click();
input.onchange = () => {
  const f = input.files[0]; if (!f) return;
  URL.revokeObjectURL(audio.src); audio.src = URL.createObjectURL(f); audio.play();
};
audio.onplay = () => btn.classList.add('playing');
audio.onpause = () => btn.classList.remove('playing');
document.body.appendChild(box);
