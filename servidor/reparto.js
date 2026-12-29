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
  if (!algo) enviar(r, tel, "Turno iniciado. No hay pedidos listos; te aviso aquí en cuanto haya. Escribe cualquier cosa para ver tus pendientes.");
}

export function recibirDeRepartidor(r, tel, { boton }) {
  const yo = (r.estado.reparto[tel] ??= { mensajes: [] });
  yo.ultimo = Date.now();
  if (!boton) return panorama(r, tel);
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
    } else throw new Error("Botón desconocido.");
  } catch (e) { enviar(r, tel, e.message + " Escribe cualquier cosa para ver tus pendientes."); }
}
