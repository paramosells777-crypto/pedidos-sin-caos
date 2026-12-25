// Utilidades del navegador para la pantalla de cocina.
let audio;
// El navegador solo deja sonar después de que alguien toca la pantalla.
export function activarAudio() {
  audio ??= new (window.AudioContext ?? window.webkitAudioContext)();
  return audio.resume();
}
export function sonar() {
  if (!audio) return;
  for (const [i, f] of [660, 880, 660, 880].entries()) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.22;
    o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  }
}
export function tiempos(minutosAlerta) {
  for (const e of document.querySelectorAll("[data-t]")) {
    const n = Math.max(0, Math.floor((Date.now() - e.dataset.t) / 60000));
    e.textContent = n < 1 ? "ahora" : `hace ${n} min`;
    e.classList.toggle("tarde", n >= minutosAlerta);
  }
}
// Cambia el contenido sin borrar lo que alguien esté escribiendo.
export function repintar(caja, html) {
  const foco = document.activeElement?.id, previos = [...caja.querySelectorAll("input")].map((e) => [e.id, e.value]);
  caja.innerHTML = html;
  for (const [id, v] of previos) { const e = document.getElementById(id); if (e) e.value = v; }
  if (foco && document.activeElement?.id !== foco) document.getElementById(foco)?.focus();
}
