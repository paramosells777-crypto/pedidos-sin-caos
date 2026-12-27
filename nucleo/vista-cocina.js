// Pantalla de cocina como texto HTML. La usan igual la demo y el servidor.
import { pesos, PROBLEMAS } from "./pedidos.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const boton = (a, t, x = "", c = "") => `<button data-a="${a}" data-x="${esc(x)}" class="${c}">${esc(t)}</button>`;
export const verTel = (t) => (/^[A-Z]{2}\./.test(t) ? "(número oculto)" : t);
export const vacio = (t) => `<p class="dim">${t}</p>`;
export const TIPO = { reposicion: "Reposición", devolucion: "Devolución" };
const et = (t) => `<span class="et">${esc(t)}</span>`;
const RAPIDAS = ["Hola, soy del restaurante. ¿Me cuentas qué pasó?", "¿Me mandas una foto de lo que recibiste?", "Dame unos minutos, lo reviso con cocina."];

// Lo que puede hacer cocina. Regresan true cuando el agente debe contestarle al cliente.
export const ACCIONES_COCINA = {
  aceptar: (r, x) => { r.aceptar(x); },
  sigue: (r, x) => { r.preguntarSiSigue(x); },
  sinproducto: (r, x) => { r.rechazar(x, "producto"); },
  saturado: (r, x) => { r.rechazar(x, "saturado"); },
  broma: (r, x) => { r.rechazar(x, "broma"); },
  listo: (r, x) => { r.listo(x); },
  cancelar: (r, x) => { r.cancelarEnCocina(x); },
  deposito: (r, x) => { r.depositoRecibido(x); },
  reponer: (r, x) => { r.resolver(x, "reposicion"); },
  reembolsar: (r, x) => { r.resolver(x, "devolucion"); },
  noprocede: (r, x) => { r.resolver(x, "rechazado"); },
  perdonar: (r, x) => r.perdonar(x),
  devolver: (r, x) => r.devolverAlAgente(x),
  olvidar: (r, x) => { r.olvidar(x); },
  humano: (r, x, texto) => { r.responderHumano(x, texto); },
  horario: (r, x) => { r.cambiarHorario(x); },
  agotar: (r, x, si) => { r.agotar(x, Boolean(si)); },
};

// `avisos`: HTML que va antes de todo. `foto`: convierte un mensaje con foto en HTML.
export function htmlCocina(r, { avisos = "", foto = () => "" } = {}) {
  const P = (e) => r.estado.pedidos.filter((p) => p.estado === e);
  const personas = Object.entries(r.estado.chats).filter(([, c]) => c.humano), reclamos = r.estado.reclamos.filter((x) => x.estado === "abierto");
  const nuevos = P("por_aceptar"), depositos = P("por_verificar"), cocina = P("cocina"), listos = P("listo");
  const ficha = (p, botones, extra = "") => `<div class="o"><div class="fila"><b>${esc(p.folio)} · ${esc(p.nombre)}${p.tipo ? " · " + TIPO[p.tipo] : ""}</b><span>${esc(r.lugar(p))}</span></div>${p.confirmado ? `<span class="hace" data-t="${Number(p.confirmado)}"></span>` : ""}<p>${esc(r.detalle(p))}</p>${extra}<div class="bot">${botones}</div></div>`;

  const persona = ([t, c]) => {
    const id = "h" + esc(t.replace(/\W/g, "")), nombre = r.cliente(t).nombre, m = c.mensajes.findLast((x) => x.de === "cliente");
    return `<div class="o av"><b>${nombre ? esc(nombre) + " · " : ""}${esc(verTel(t))}</b><p>${esc(c.humano)}</p>${r.cliente(t).bloqueado ? `<p><b>No puede pedir:</b> tiene ${r.cliente(t).faltas} pedidos marcados como broma o no recogidos. Si confías en este cliente, toca “Permitirle pedir” y el agente le toma su pedido.</p>` : ""}<p class="dim">Último mensaje: ${esc(m?.texto)}</p>${m ? foto(m) : ""}<input id="${id}" style="width:100%" aria-label="Respuesta para ${esc(nombre ?? verTel(t))}" placeholder="Responder"><div class="bot chips">${RAPIDAS.map((x) => `<button data-a="rapida" data-i="${id}" data-x="${x}">${x}</button>`).join("")}</div><div class="bot"><button class="p" data-a="humano" data-i="${id}" data-x="${esc(t)}">Responder</button>${r.cliente(t).bloqueado ? boton("perdonar", "Permitirle pedir", t, "t") : boton("devolver", "Devolver al agente", t)}${boton("olvidar", "Borrar sus datos", t)}</div></div>`;
  };
  const deposito = (p) => ficha(p, boton("deposito", "Ya vi el depósito", p.folio, "t"), `<p class="dim">${pesos(r.total(p))} · ${p.comprobante ? "Mandó comprobante" : "Aún sin comprobante"}</p>`);
  const reclamo = (x) => `<div class="o av"><b>${esc(x.folio)} · ${esc(r.cliente(x.tel).nombre)}</b><p>${esc(PROBLEMAS[x.problema])}: ${esc(x.detalle)}</p><p class="dim">${x.lineas.map((l) => `${l.cantidad} × ${esc(l.nombre)}`).join(", ")} · ${pesos(x.importe)}. ${x.prefiere ? `Prefiere ${TIPO[x.prefiere].toLowerCase()}.` : ""}</p><div class="bot">${boton("reponer", "Reponer sin costo", x.folio, "p")}${boton("reembolsar", `Devolver ${pesos(x.importe)}`, x.folio, "t")}${boton("noprocede", "No procede", x.folio)}</div></div>`;
  const nuevo = (p) => {
    const v = r.respuestaVerificacion(p);
    return ficha(p,
      boton("aceptar", "Aceptar", p.folio, "p") + (v === null ? boton("sigue", "Preguntar si sigue en pie", p.folio) : "") + boton("sinproducto", "Falta producto", p.folio) + boton("saturado", "Cocina llena", p.folio) + boton("broma", "Es broma", p.folio),
      `<div>${r.alertas(p).map(et).join("")}</div><p class="dim">Total ${pesos(r.total(p))}, paga con ${pesos(p.pagaCon ?? r.total(p))}</p>` + (v === null ? "" : `<p>${v ? `Respondió: “${esc(v)}”` : "Esperando su respuesta…"}</p>`));
  };
  const grupo = (titulo, lista, fn) => (lista.length ? `<h3>${titulo}</h3>` + lista.map(fn).join("") : "");
  const columna = (titulo, lista, fn, nada) => `<div><h3>${titulo}</h3>${lista.map(fn).join("") || vacio(nada)}</div>`;

  const modo = { abierto: "Abierto a toda hora", cerrado: "Cerrado: no se toman pedidos" }[r.estado.apertura];
  const urge = avisos + (modo ? `<h3>Horario</h3><div class="o av"><p><b>${modo}</b></p><div class="bot">${boton("horario", "Volver al horario normal")}</div></div>` : "") + grupo("Necesitan a una persona", personas, persona) + grupo("Revisar transferencia", depositos, deposito) + grupo("Problemas con entregas", reclamos, reclamo);
  return {
    conteo: `${nuevos.length} por aceptar, ${cocina.length} preparando`,
    // Cada cosa que espera a cocina. Si aparece una nueva, la tableta suena.
    pendientes: [...nuevos.map((p) => p.folio), ...personas.map(([t]) => "h" + t), ...reclamos.map((x) => "q" + x.folio)],
    html: (urge ? `<div class="urge">${urge}</div>` : "") +
      columna("Por aceptar", nuevos, nuevo, "No hay pedidos nuevos.") +
      columna("Preparando", cocina, (p) => ficha(p, boton("listo", "Listo", p.folio, "p") + boton("cancelar", "Cancelar", p.folio)), "Nada en preparación.") +
      columna("Listos para reparto", listos, (p) => ficha(p, ""), "Ninguno por ahora."),
  };
}
