/** Small, queued, auto-hiding toast for unlocks and streak savers. Lives above every screen and the result card. */
const queue: { icon: string; title: string; body: string }[] = [];
let busy = false;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function showToast(icon: string, title: string, body: string): void {
  queue.push({ icon, title, body });
  if (!busy) next();
}

function next(): void {
  const el = document.getElementById('ach-toast');
  const t = queue.shift();
  if (!el || !t) {
    busy = false;
    return;
  }
  busy = true;
  el.innerHTML = `<span class="ach-toast-icon" aria-hidden="true">${t.icon}</span><span><strong>${esc(t.title)}</strong><span>${esc(t.body)}</span></span>`;
  el.classList.add('show');
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(next, 350);
  }, 2800);
}
