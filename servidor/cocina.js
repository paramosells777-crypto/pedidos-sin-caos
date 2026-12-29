// Pantalla de cocina en la tableta. El servidor manda la vista ya armada; aquí solo se pinta, suena y se avisa lo que tocan.
import { activarAudio, sonar, tiempos, repintar, actualizarFicha, cerrarFicha, falla } from "/nucleo/tableta.js";
const $ = (id) => document.getElementById(id);
let conocidos = null, pendientes = [], datos = { minutosAlerta: 15 }, ultimo = Date.now(), turno = false;

function pintar(v) {
  repintar($("cocina"), v.html); actualizarFicha();
  pendientes = v.pendientes;
  if (conocidos && pendientes.some((x) => !conocidos.has(x))) { sonar(); $("cocina").scrollTop = 0; }
  conocidos = new Set(pendientes);
  for (const c of $("agot").querySelectorAll("input")) c.checked = v.agotados.includes(c.value);
  for (const b of $("horario").children) b.disabled = b.dataset.x === v.apertura; // el que está puesto
  $("registro").replaceChildren(...(v.registro.length ? v.registro.map((x) => `${new Date(x.hora).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}  ${x.texto}${x.veces > 1 ? ` × ${x.veces}` : ""}`) : ["Todavía no llega ningún mensaje desde que se encendió el servidor."]).map((t) => Object.assign(document.createElement("p"), { textContent: t })));
  pintarDomicilio(v.domicilio);
  tiempos(datos.minutosAlerta);
}
function pintarDomicilio({ centro, radio, costo }) {
  if (![$("dom-radio"), $("dom-costo")].includes(document.activeElement)) { $("dom-radio").value = radio; $("dom-costo").value = costo; }
  $("dom-radio").disabled = $("dom-costo").disabled = !centro;
  // En la calle se recorre cerca de 30% más que en línea recta; en moto por la ciudad, unos 20 km/h.
  $("dom-estado").textContent = !centro ? "Primero marca dónde está el restaurante. Hazlo parado ahí, con esta tableta o con un celular."
    : radio ? `Se lleva hasta ${radio} km a la redonda. En moto son unos ${Math.round(radio * 3.9)} minutos de ida al punto más lejano. ` : "Por ahora solo se entrega en las puertas del hospital. ";
  if (centro) $("dom-estado").append(Object.assign(document.createElement("a"), { href: `https://www.google.com/maps/search/?api=1&query=${centro.lat},${centro.lng}`, target: "_blank", rel: "noopener", textContent: "Ver en el mapa el punto marcado" }));
}
const error = (t) => { $("err").textContent = t; falla(t); }; // también dentro de las ventanas, que tapan la pantalla
async function mandar(a, x, texto) {
  error("");
  try {
    const q = await fetch("/cocina/accion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a, x, texto }), signal: AbortSignal.timeout(15000) });
    if (q.status === 401) return location.reload();
    if (!q.ok) throw new Error(q.status === 409 ? await q.text() : "El servidor no pudo hacerlo. Inténtalo otra vez.");
    return true;
  } catch (e) { error(e.name === "TypeError" || e.name === "TimeoutError" ? "No hay conexión: no se guardó. Inténtalo otra vez." : e.message); }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a]"); if (!b) return;
  const { a, x, i } = b.dataset;
  if (a === "rapida") { $(i).value = x; return $(i).focus(); }
  if (a === "olvidar" && !confirm("¿Borrar todos los datos de este cliente? Contéstale antes: después ya no verás esta conversación.")) return;
  const texto = i ? $(i).value.trim() : undefined;
  if (a === "humano" && !texto) return $(i).focus();
  b.disabled = true; // un doble toque no manda dos veces
  if (i) $(i).value = "";
  if (await mandar(a, x, texto)) cerrarFicha();
  else { b.disabled = false; if (i && $(i)) $(i).value = texto; }
});
$("agot").onchange = async (e) => { if (!(await mandar("agotar", e.target.value, e.target.checked))) e.target.checked = !e.target.checked; };

const domicilio = (cambios) => mandar("domicilio", "", cambios);
$("dom-radio").onchange = (e) => { e.target.blur(); domicilio({ radio: Number(e.target.value) }); };
$("dom-costo").onchange = (e) => { e.target.blur(); domicilio({ costo: Number(e.target.value) }); };
$("dom-aqui").onclick = (e) => {
  if (!confirm("¿Estás ahorita en el restaurante? Desde este punto se van a medir las distancias.")) return;
  const b = e.target; b.disabled = true; error("");
  navigator.geolocation.getCurrentPosition(async ({ coords: c }) => {
    if (c.accuracy > 200) error("La ubicación salió muy imprecisa. Inténtalo con un celular, cerca de la puerta.");
    else await domicilio({ centro: { lat: c.latitude, lng: c.longitude } });
    b.disabled = false;
  }, (x) => { b.disabled = false; error(x.code === 1 ? "Falta el permiso de ubicación. Acéptalo cuando Chrome lo pregunte e inténtalo otra vez." : "No se pudo saber dónde estás. Prende la ubicación e inténtalo otra vez."); }, { enableHighAccuracy: true, timeout: 20000 });
};

// Iniciar turno: activa el sonido y evita que la tableta se apague.
const despierta = () => navigator.wakeLock?.request("screen").catch(() => {});
$("abrir-opciones").onclick = () => $("opciones").showModal();
$("turno").onclick = async () => { await activarAudio(); sonar(); despierta(); turno = true; $("turno").hidden = true; };
document.addEventListener("visibilitychange", () => { if (turno && !document.hidden) despierta(); });
setInterval(() => { if (pendientes.length) sonar(); }, 30000); // insiste mientras haya algo sin atender

function conectar() {
  const v = new EventSource("/cocina/vivo");
  const vivo = () => { ultimo = Date.now(); $("corte").hidden = true; };
  v.onmessage = (e) => { vivo(); pintar(JSON.parse(e.data)); };
  v.addEventListener("latido", vivo);
  v.onerror = async () => { if (v.readyState === EventSource.CLOSED) { if ((await fetch("/cocina/datos").catch(() => null))?.status === 401) return location.reload(); setTimeout(conectar, 3000); } };
  const guardia = setInterval(() => {
    if (Date.now() - ultimo < 40000) return;
    $("corte").hidden = false;
    if (Date.now() - ultimo > 60000 && v.readyState !== EventSource.CLOSED) { clearInterval(guardia); v.close(); ultimo = Date.now() - 41000; conectar(); }
  }, 5000);
  v.addEventListener("error", () => { ultimo = Math.min(ultimo, Date.now() - 32000); if (v.readyState === EventSource.CLOSED) clearInterval(guardia); });
}
setInterval(() => tiempos(datos.minutosAlerta), 20000);
try {
  datos = await (await fetch("/cocina/datos")).json();
  for (const [id, nombre] of datos.productos) { const l = document.createElement("label"), c = document.createElement("input"); l.className = "k"; c.type = "checkbox"; c.value = id; l.append(c, nombre); $("agot").append(l); }
} catch { setTimeout(() => location.reload(), 5000); }
conectar();
