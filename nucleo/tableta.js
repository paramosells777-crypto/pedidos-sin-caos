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
    e.textContent = n < 1 ? "ahora" : `${n} min`;
    e.classList.toggle("tarde", n >= minutosAlerta);
  }
  acomodar(); // el tiempo puede cambiar el alto de una tarjeta
}
// Cambia el contenido sin borrar lo que alguien esté escribiendo ni mover las listas de donde iban.
export function repintar(caja, html) {
  const rollos = [...caja.querySelectorAll("[data-rollo]")].map((e) => [e.dataset.rollo, e.scrollTop]);
  const foco = document.activeElement?.id, previos = [...caja.querySelectorAll("input")].map((e) => [e.id, e.value]);
  caja.innerHTML = html;
  for (const [id, v] of previos) { const e = document.getElementById(id); if (e) e.value = v; }
  acomodar(caja);
  for (const e of caja.querySelectorAll("[data-rollo]")) e.scrollTop = rollos.find(([k]) => k === e.dataset.rollo)?.[1] ?? 0;
  if (foco && document.activeElement?.id !== foco) document.getElementById(foco)?.focus();
}
// Sube cada tarjeta hasta la de arriba, para que no queden huecos. El orden sigue siendo el de llegada.
function acomodar(caja = document) {
  for (const l of caja.querySelectorAll(".lista")) {
    l.classList.remove("junta");
    const altos = [...l.children].map((e) => Math.ceil(e.getBoundingClientRect().height) + 10);
    l.classList.add("junta");
    altos.forEach((n, i) => { l.children[i].style.gridRowEnd = `span ${n}`; });
  }
}
addEventListener("resize", () => acomodar()); document.fonts?.ready.then(() => acomodar()); document.fonts?.addEventListener("loadingdone", () => acomodar());

// Ventana con todo lo de un pedido o aviso. Sale del <template> de su tarjeta, y se cierra sola si la tarjeta ya no está.
let ventana, abierta;
export function verFicha(id) {
  ventana ??= document.body.appendChild(Object.assign(document.createElement("dialog"), { id: "ficha", innerHTML: `<div></div><p class="falla" role="alert"></p><form method="dialog"><button>Cerrar</button></form>`, onclose: () => { abierta = null; } }));
  abierta = id; ventana.firstElementChild.replaceChildren(); falla("");
  if (!ventana.open) ventana.showModal();
  actualizarFicha();
}
export function actualizarFicha() {
  if (!abierta) return;
  const html = [...document.querySelectorAll("[data-ficha]")].find((e) => e.dataset.ficha === abierta)?.querySelector("template").innerHTML;
  if (html === undefined) return cerrarFicha();
  repintar(ventana.firstElementChild, html);
}
export function cerrarFicha() { ventana?.close(); }
export function falla(texto) { for (const e of document.querySelectorAll(".falla")) e.textContent = texto; }
document.addEventListener("click", (e) => { const v = e.target.closest?.("[data-ver]"); if (v) verFicha(v.dataset.ver); else if (e.target === ventana) cerrarFicha(); });
