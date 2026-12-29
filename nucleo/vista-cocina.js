// Pantalla de cocina como texto HTML. La usan igual la demo y el servidor.
import { pesos, PROBLEMAS, DOMICILIO, mapa } from "./pedidos.js";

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
  domicilio: (r, x, cambios) => { r.configurarDomicilio(cambios ?? {}); },
  agotar: (r, x, si) => { r.agotar(x, Boolean(si)); },
};

// Un recuadro de la franja de arriba. `ficha`: qué abre su botón. `todo`: lo que se ve al abrirlo.
export const aviso = (titulo, cuerpo) => `<div class="o av"><h3>${esc(titulo)}</h3>${cuerpo}</div>`;
const tarjeta = (id, corto, botones, todo, clase = "") => `<div class="o ${clase}" data-ficha="${esc(id)}"><div>${corto}</div><div class="bot">${botones}<button data-ver="${esc(id)}">Ver</button></div><template>${todo}</template></div>`;

// `avisos`: HTML que va antes de todo. `foto`: convierte un mensaje con foto en HTML.
// Cada pedido se ve resumido para que quepan muchos; el botón Ver abre el resto (lo hace nucleo/tableta.js).
export function htmlCocina(r, { avisos = "", foto = () => "" } = {}) {
  const P = (e) => r.estado.pedidos.filter((p) => p.estado === e);
  const personas = Object.entries(r.estado.chats).filter(([, c]) => c.humano), reclamos = r.estado.reclamos.filter((x) => x.estado === "abierto");
  const nuevos = P("por_aceptar"), depositos = P("por_verificar"), cocina = P("cocina"), listos = P("listo");

  const hace = (p) => (p.confirmado ? `<span class="hace" data-t="${Number(p.confirmado)}"></span>` : "");
  const lineas = (p, precios) => p.tipo === "devolucion" ? `<p>${esc(r.detalle(p))}</p>` : `<ul class="lineas">${p.lineas.map((l) =>
    `<li><b>${l.cantidad}</b><span>${esc(l.nombre)}${l.opciones.length ? ` <small>${esc(l.opciones.join(", "))}</small>` : ""}${l.notas ? `<em>${esc(l.notas)}</em>` : ""}</span>${precios && !p.tipo ? `<i>${pesos(l.precio * l.cantidad)}</i>` : ""}</li>`).join("")}</ul>`;
  const cobro = (p) => {
    const t = r.total(p);
    if (p.tipo) return `<p>${p.tipo === "devolucion" ? "Se le regresa el dinero, no se cobra." : "Reposición sin costo."} Viene del pedido ${esc(p.de)}.</p>`;
    return `${p.envio ? `<p>Envío ${pesos(p.envio)}</p>` : ""}<p class="total">Total ${pesos(t)}</p><p>${p.pago === "efectivo" ? `Efectivo. Paga con ${pesos(p.pagaCon)}, cambio ${pesos(p.pagaCon - t)}.` : "Transferencia."}</p>`;
  };
  // `extra` y `marcas` se ven en los dos lados. `mas`: botones que solo salen al abrir el pedido.
  const ficha = (p, { botones = "", mas = "", extra = "", marcas = "", corto = true } = {}) => {
    if (p.punto === DOMICILIO) marcas = `<span>${et("A domicilio")}</span>` + marcas;
    const donde = p.punto === DOMICILIO && p.ubicacion ? `${r.estado.domicilio.centro ? `A ${r.km(p.ubicacion)} km. ` : ""}<a href="${esc(mapa(p.ubicacion))}" target="_blank" rel="noopener">Ver en el mapa</a>` : "";
    const de = `${esc(p.nombre)}${p.tipo ? ` · ${TIPO[p.tipo]}` : ""}`;
    return tarjeta(p.folio,
      `<div class="tit"><b>${esc(p.folio)}</b>${marcas}${hace(p)}</div><div class="quien"><b>${de}</b><span>${esc(r.lugar(p))}</span></div>${corto ? lineas(p) : ""}${extra}`, botones,
      `<div class="tit"><h2>${esc(p.folio)}</h2>${marcas}${hace(p)}</div><p class="grande"><b>${de}</b>\n${esc(r.lugar(p))}${donde && `\n${donde}`}</p>${lineas(p, true)}${cobro(p)}${extra}<p class="dim">${p.confirmado ? `Lo confirmó a las ${r.hora(p.confirmado)}. ` : ""}Tel. ${esc(verTel(p.tel))}</p>${botones || mas ? `<div class="bot">${botones}${mas}</div>` : ""}`, corto ? "" : "mini");
  };

  const persona = ([t, c]) => {
    const id = "h" + esc(t.replace(/\W/g, "")), { nombre, bloqueado, faltas } = r.cliente(t), m = c.mensajes.findLast((x) => x.de === "cliente");
    const quien = `<b>${nombre ? esc(nombre) + " · " : ""}${esc(verTel(t))}</b>`;
    return tarjeta("h" + t, `<h3>Necesita a una persona</h3>${quien}<p class="dos">${esc(c.humano)}</p>`, "",
      `<h2>Necesita a una persona</h2><p class="grande">${quien}</p><p>${esc(c.humano)}</p>${bloqueado ? `<p><b>No puede pedir:</b> tiene ${faltas} pedidos marcados como broma o no recogidos. Si confías en este cliente, toca “Permitirle pedir” y el agente le toma su pedido.</p>` : ""}<p class="dim">Último mensaje: ${esc(m?.texto)}</p>${m ? foto(m) : ""}<input id="${id}" style="width:100%" aria-label="Respuesta para ${esc(nombre ?? verTel(t))}" placeholder="Responder"><div class="bot chips">${RAPIDAS.map((x) => `<button data-a="rapida" data-i="${id}" data-x="${x}">${x}</button>`).join("")}</div><div class="bot"><button class="p" data-a="humano" data-i="${id}" data-x="${esc(t)}">Responder</button>${bloqueado ? boton("perdonar", "Permitirle pedir", t) : boton("devolver", "Devolver al agente", t)}${boton("olvidar", "Borrar sus datos", t)}</div>`, "av");
  };
  const deposito = (p) => ficha(p, { botones: boton("deposito", "Ya vi el depósito", p.folio, "p"), extra: `<p class="dim">${pesos(r.total(p))} · ${p.comprobante ? "Mandó comprobante" : "Aún sin comprobante"}</p>` });
  const reclamo = (x) => {
    const que = `${esc(PROBLEMAS[x.problema])}: ${esc(x.detalle)}`, quien = `<b>${esc(x.folio)} · ${esc(r.cliente(x.tel).nombre)}</b>`;
    return tarjeta("q" + x.folio, `<h3>Problema con una entrega</h3>${quien}<p class="dos">${que}</p>`, "",
      `<h2>Problema con una entrega</h2><p class="grande">${quien}</p><p>${que}</p><p class="dim">${x.lineas.map((l) => `${l.cantidad} × ${esc(l.nombre)}`).join(", ")} · ${pesos(x.importe)}. ${x.prefiere ? `Prefiere ${TIPO[x.prefiere].toLowerCase()}.` : ""}</p><div class="bot">${boton("reponer", "Reponer sin costo", x.folio, "p")}${boton("reembolsar", `Devolver ${pesos(x.importe)}`, x.folio, "p")}${boton("noprocede", "No procede", x.folio)}</div>`, "av");
  };
  const nuevo = (p) => {
    const v = r.respuestaVerificacion(p);
    return ficha(p, { botones: boton("aceptar", "Aceptar", p.folio, "p"),
      mas: (v === null ? boton("sigue", "Preguntar si sigue en pie", p.folio) : "") + boton("sinproducto", "Falta producto", p.folio) + boton("saturado", "Cocina llena", p.folio) + boton("broma", "Es broma", p.folio),
      marcas: `<span>${r.alertas(p).map(et).join("")}</span>`, extra: (v === null ? "" : `<p>${v ? `Respondió: “${esc(v)}”` : "Esperando su respuesta…"}</p>`) });
  };
  const columna = (titulo, lista, fn, nada) => `<div class="col"><h3>${titulo} <span>${lista.length}</span></h3><div class="lista" data-rollo="${titulo}">${lista.map(fn).join("") || vacio(nada)}</div></div>`;

  const modo = { abierto: "Abierto a toda hora", cerrado: "Cerrado: no se toman pedidos" }[r.estado.apertura];
  const urge = avisos + personas.map(persona).join("") + reclamos.map(reclamo).join("") + depositos.map(deposito).join("");
  return {
    conteo: `${nuevos.length} por aceptar, ${cocina.length} preparando`,
    // Cada cosa que espera a cocina. Si aparece una nueva, la tableta suena.
    pendientes: [...nuevos.map((p) => p.folio), ...personas.map(([t]) => "h" + t), ...reclamos.map((x) => "q" + x.folio)],
    html: (modo ? `<div class="modo"><b>${modo}</b>${boton("horario", "Volver al horario normal")}</div>` : "") +
      (urge ? `<div class="urge" data-rollo="urge">${urge}</div>` : "") +
      `<div class="cols">` + columna("Por aceptar", nuevos, nuevo, "No hay pedidos nuevos.") +
      columna("Preparando", cocina, (p) => ficha(p, { botones: boton("listo", "Listo", p.folio, "p"), mas: boton("cancelar", "Cancelar pedido", p.folio) }), "Nada en preparación.") +
      columna("Listos", listos, (p) => ficha(p, { corto: false }), "Ninguno por ahora.") + "</div>",
  };
}
