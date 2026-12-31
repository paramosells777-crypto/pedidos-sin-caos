// El repartidor trabaja solo con botones de WhatsApp; aquí no hay IA.
// Los botones llevan los folios del viaje: "salir|Puerta 48|P-101,P-102".
import { pesos, mapa, DOMICILIO } from "../nucleo/pedidos.js";

const VENTANA = 23.5 * 3600e3; // WhatsApp deja escribirle hasta 24 horas después de su último mensaje
const activo = (x) => x && Date.now() - x.ultimo < VENTANA;
const enviar = (r, tel, texto, botones) => { r.estado.reparto[tel].mensajes.push({ de: "sistema", texto, hora: Date.now(), ...(botones && { botones }) }); };
const cobro = (r, p) => p.tipo === "devolucion" ? `Entregar ${pesos(p.monto)} al cliente` : p.tipo ? "Reposición, no se cobra" : p.pago !== "efectivo" ? "Ya pagado" : p.pagaCon === r.total(p) ? `Cobrar ${pesos(r.total(p))} exactos` : `Cobrar ${pesos(r.total(p))}, cambio ${pesos(p.pagaCon - r.total(p))}`;
const quien = (p) => `${p.folio} · ${p.nombre}${p.referencia ? ` (${p.referencia})` : ""}`;
// A domicilio, el repartidor necesita la dirección y el mapa.
const adonde = (r, p) => p.punto === DOMICILIO ? `${p.direccion}\n${mapa(p.ubicacion)}\n` : "";
const destino = (r, punto, ps) => ps[0].punto === DOMICILIO ? r.lugar(ps[0]) : punto;
// Un botón admite 256 letras: caben hasta 20 pedidos por viaje.
const viaje = (accion, punto, ps) => `${accion}|${punto}|${ps.map((p) => p.folio).join(",")}`;

export const hayRepartidor = (r, tels) => tels.some((t) => activo(r.estado.reparto[t]));

function ofrecer(r, tel, punto, todos) {
  const ps = todos.slice(0, 20);
  const llevar = ps.reduce((s, p) => s + (p.monto ?? 0) + (p.pago === "efectivo" ? p.pagaCon - r.total(p) : 0), 0);
  enviar(r, tel, `${punto}: ${ps.length} ${ps.length === 1 ? "pedido listo" : "pedidos listos"}\n\n${ps.map((p) => `${quien(p)}\n${adonde(r, p)}${r.detalle(p).replace(/: \$[\d,]+/g, "")}\n${cobro(r, p)}`).join("\n\n")}${llevar ? `\n\nLleva ${pesos(llevar)} para cambio y devoluciones.` : ""}`, [[viaje("salir", punto, ps), "Ya salí"]]);
}
function enPuerta(r, tel, p) {
  enviar(r, tel, `${quien(p)}\n${cobro(r, p)}`, [[`entregado|${p.folio}`, "Entregado"], p.buscado ? [`norecogido|${p.folio}`, "No se presentó"] : [`nosale|${p.folio}`, "No sale, avisarle"]]);
  r.estado.reparto[tel].mensajes.at(-1).folio = p.folio; // para saber de quién habla si responde citando este mensaje
}

// Avisa de pedidos listos que todavía no se han ofrecido a nadie.
export function avisarListos(r, tels) {
  const activos = tels.filter((t) => activo(r.estado.reparto[t]));
  if (!activos.length) return;
  for (const { punto, pedidos } of r.porPunto("listo")) {
    if (!pedidos.some((p) => !p.ofrecido)) continue;
    for (const t of activos) ofrecer(r, t, punto, pedidos);
    for (const p of pedidos) p.ofrecido = true;
  }
}
function panorama(r, tel) {
  let algo = false;
  for (const { punto, pedidos } of r.porPunto("en_camino")) {
    const mios = pedidos.filter((p) => p.repartidor === tel), faltan = mios.filter((p) => !p.avisado);
    if (faltan.length) { algo = true; enviar(r, tel, `Vas en camino a ${destino(r, punto, faltan)} con ${faltan.map((p) => p.folio).join(", ")}.`, [[viaje("yacasi", punto, faltan), "Ya casi llego"]]); }
    for (const p of mios.filter((x) => x.avisado)) { algo = true; enPuerta(r, tel, p); }
  }
  for (const { punto, pedidos } of r.porPunto("listo")) if (pedidos.length) {
    algo = true; ofrecer(r, tel, punto, pedidos);
    for (const p of pedidos) p.ofrecido = true;
  }
  if (!algo) enviar(r, tel, "Turno iniciado. No hay pedidos listos; te aviso aquí en cuanto haya. Escribe “pendientes” para ver tus pendientes.");
}

// Lo que escribe el repartidor se le pasa al cliente con quien está hablando. Regresa false si no hay a quién pasárselo.
const CHARLA = 15 * 60e3;
const dicho = ({ texto, ubicacion: u }) => u ? `El repartidor está aquí: ${mapa({ lat: u.latitude, lng: u.longitude })}` : `El repartidor dice: “${texto.slice(0, 600)}”`;
function pasarAlCliente(r, tel, { texto, ubicacion, cita, tipo }) {
  const yo = r.estado.reparto[tel], mios = r.estado.pedidos.filter((p) => p.estado === "en_camino" && p.repartidor === tel);
  const abiertas = mios.filter((p) => p.charla && (p.charla.espera || Date.now() - p.charla.hora < CHARLA)).sort((a, b) => b.charla.hora - a.charla.hora);
  const folio = cita && yo.mensajes.find((m) => m.wa === cita)?.folio, citado = folio && mios.find((p) => p.folio === folio);
  if (!citado && !abiertas.length) return false;
  if (!ubicacion && !texto) {
    if (!["audio", "image", "video"].includes(tipo)) return false;
    enviar(r, tel, "Eso no se lo puedo pasar al cliente. Escríbelo o manda tu ubicación.");
    return true;
  }
  if (!citado && /^\W*(hola|pendientes?)\W*$/i.test(texto ?? "")) return false;
  const p = citado || (abiertas.length === 1 && abiertas[0]), mensaje = dicho({ texto, ubicacion });
  if (p) { r.contestarAlCliente(p, mensaje); enviar(r, tel, `Ya se lo pasé a ${p.nombre}.`); }
  else { yo.porDecir = mensaje; enviar(r, tel, "¿Para quién es?", abiertas.slice(0, 3).map((q) => [`para|${q.folio}`, `${q.folio} ${q.nombre}`])); }
  return true;
}

export function recibirDeRepartidor(r, tel, { boton, ...mensaje }) {
  const yo = (r.estado.reparto[tel] ??= { mensajes: [] });
  yo.ultimo = Date.now();
  if (!boton) return pasarAlCliente(r, tel, mensaje) || panorama(r, tel);
  const [accion, x, lista = ""] = boton.split("|"), folios = lista.split(",");
  const mio = (folio) => { const p = r.estado.pedidos.find((q) => q.folio === folio); if (p?.repartidor !== tel) throw new Error("Ese pedido no va contigo."); return p; };
  try {
    if (accion === "salir") {
      const van = r.salir(x, folios, tel);
      if (!van.length) throw new Error("Esos pedidos ya salieron.");
      enviar(r, tel, `Vas a ${destino(r, x, van)} con ${van.map((p) => p.folio).join(", ")}. Toca el botón cuando estés por llegar y les aviso que salgan.`, [[viaje("yacasi", x, van), "Ya casi llego"]]);
    } else if (accion === "yacasi") {
      folios.forEach(mio);
      const van = r.yaCasi(x, folios);
      if (!van.length) throw new Error("Ya les había avisado.");
      for (const p of van) enPuerta(r, tel, p);
    } else if (accion === "nosale") {
      const p = mio(x); r.noSale(x);
      enviar(r, tel, `Ya le avisé a ${p.nombre} que estás en la puerta.`);
      enPuerta(r, tel, p);
    } else if (accion === "entregado" || accion === "norecogido") {
      const p = mio(x);
      if (accion === "entregado") r.entregado(x); else r.noRecogido(x);
      const quedan = r.estado.pedidos.filter((q) => q.estado === "en_camino" && q.repartidor === tel);
      enviar(r, tel, `${p.folio} ${accion === "entregado" ? "entregado" : "regresa al restaurante"}. ${quedan.length ? `Te falta: ${quedan.map((q) => q.folio).join(", ")}.` : "Terminaste este viaje."}`);
    } else if (accion === "aqui" || accion === "llegando" || accion === "para") {
      const p = mio(x);
      if (p.estado !== "en_camino") throw new Error("Ese pedido ya no va en camino.");
      if (accion === "para" && !yo.porDecir) throw new Error("Ese mensaje ya se lo pasé.");
      r.contestarAlCliente(p, accion === "para" ? yo.porDecir : accion === "aqui" ? `El repartidor dice que ya está en ${r.lugar(p)}.` : `El repartidor dice que ya va llegando a ${r.lugar(p)}.`);
      if (accion === "para") delete yo.porDecir;
      enviar(r, tel, `Ya le avisé a ${p.nombre}.`);
      if (accion === "aqui" && p.avisado) enPuerta(r, tel, p);
    } else throw new Error("Botón desconocido.");
  } catch (e) { enviar(r, tel, e.message + " Escribe “pendientes” para ver tus pendientes."); }
}
