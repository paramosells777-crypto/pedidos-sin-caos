// Reglas del pedido. Aquí NO hay IA: precios, totales, cambio y avisos los decide este código.
// `estado` es JSON puro, para poder guardarlo en cualquier base de datos.
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const pesos = (n) => "$" + Number(n).toLocaleString("es-MX");
const ACTIVOS = ["por_verificar", "cocina", "listo", "en_camino"];

export class Restaurante {
  constructor(config, estado, ahora = () => new Date()) {
    this.config = config;
    this.ahora = ahora;
    this.productos = new Map();
    for (const [categoria, lista] of Object.entries(config.menu))
      for (const [id, nombre, precio, descripcion = "", opciones = []] of lista)
        this.productos.set(id, { id, nombre, precio, descripcion, opciones, categoria });
    this.estado = estado ?? { folio: 100, linea: 0, pedidos: [], chats: {}, agotados: [] };
  }

  hora() {
    const h = this.config.horario;
    return new Intl.DateTimeFormat("es-MX", { timeZone: h.zonaHoraria, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(this.ahora());
  }
  abierto() {
    const h = parseInt(this.hora(), 10);
    const dia = new Intl.DateTimeFormat("en-US", { timeZone: this.config.horario.zonaHoraria, weekday: "short" }).format(this.ahora());
    return this.config.horario.dias.includes(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(dia)) && h >= this.config.horario.abre && h < this.config.horario.cierra;
  }
  horarioTexto() { return `de ${this.config.horario.diasTexto}, de ${this.config.horario.abre}:00 a ${this.config.horario.cierra}:00`; }

  // ---------- Conversaciones ----------
  chat(tel) {
    return (this.estado.chats[tel] ??= { mensajes: [], turno: 0, humano: null });
  }
  recibir(tel, texto) {
    const c = this.chat(tel);
    c.turno++;
    c.mensajes.push({ de: "cliente", texto, hora: Date.now() });
  }
  enviar(tel, texto, extra = {}) {
    this.chat(tel).mensajes.push({ de: "agente", texto, hora: Date.now(), ...extra });
  }
  pasarAHumano(tel, motivo) {
    this.chat(tel).humano = String(motivo || "El cliente pidió hablar con una persona");
    this.enviar(tel, "Claro, le paso tu mensaje a una persona del restaurante. Te contesta por aquí mismo.");
  }
  responderHumano(tel, texto) {
    this.chat(tel).mensajes.push({ de: "persona", texto, hora: Date.now() });
  }
  devolverAlAgente(tel) { this.chat(tel).humano = null; }

  // ---------- Carrito ----------
  borrador(tel) {
    return this.estado.pedidos.find((p) => p.tel === tel && p.estado === "borrador");
  }
  #borradorONuevo(tel) {
    let p = this.borrador(tel);
    if (!p) {
      const previo = this.estado.pedidos.findLast((x) => x.tel === tel);
      p = { folio: null, tel, estado: "borrador", lineas: [], nombre: previo?.nombre ?? null, punto: null, referencia: null,
            pago: this.config.pagos.length === 1 ? this.config.pagos[0] : null, pagaCon: null, version: 1, resumen: null, comprobante: false };
      this.estado.pedidos.push(p);
    }
    return p;
  }
  total(p) {
    return p.lineas.reduce((s, l) => s + l.precio * l.cantidad, 0) + (this.config.envio || 0);
  }
  agotado(id) { return this.estado.agotados.includes(id); }

  #cantidad(n) {
    n = Number(n);
    if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error("La cantidad debe ser un entero de 1 a 30. Si son más, pasa el caso a una persona.");
    return n;
  }
  #opciones(prod, elegidas) {
    const dadas = (Array.isArray(elegidas) ? elegidas : []).map(norm).filter(Boolean);
    const usadas = new Set(), resultado = [];
    for (const grupo of prod.opciones) {
      const lista = grupo.varias ?? grupo;
      const hay = lista.filter((o) => dadas.includes(norm(o)));
      hay.forEach((o) => usadas.add(norm(o)));
      if (!hay.length) throw new Error(`Falta elegir en "${prod.nombre}": ${lista.join(" / ")}. Pregúntale al cliente.`);
      if (hay.length > 1 && !grupo.varias) throw new Error(`En "${prod.nombre}" solo se elige una: ${lista.join(" / ")}. Si quiere de las dos, agrégalas como productos separados.`);
      resultado.push(...hay);
    }
    const sobran = dadas.filter((d) => !usadas.has(d));
    if (sobran.length) throw new Error(`Opción no válida para "${prod.nombre}": ${sobran.join(", ")}. Las indicaciones especiales van en notas.`);
    return resultado;
  }

  agregar(tel, items) {
    if (!Array.isArray(items) || !items.length) throw new Error("No hay productos que agregar.");
    // Se valida todo antes de tocar el carrito: entra completo o no entra nada.
    const nuevas = items.map((it) => {
      const prod = this.productos.get(it.id);
      if (!prod) throw new Error(`No existe el producto "${it.id}" en el menú.`);
      if (this.agotado(prod.id)) throw new Error(`"${prod.nombre}" está agotado hoy.`);
      return { producto: prod.id, nombre: prod.nombre, precio: prod.precio, cantidad: this.#cantidad(it.cantidad ?? 1),
               opciones: this.#opciones(prod, it.opciones), notas: String(it.notas ?? "").slice(0, 200) };
    });
    const p = this.#borradorONuevo(tel);
    for (const l of nuevas) p.lineas.push({ linea: ++this.estado.linea, ...l });
    p.version++;
    return this.ver(tel);
  }
  modificar(tel, { linea, cantidad, opciones, notas }) {
    const p = this.borrador(tel);
    const l = p?.lineas.find((x) => x.linea === Number(linea));
    if (!l) throw new Error("Esa línea no está en el carrito.");
    if (Number(cantidad) === 0) p.lineas = p.lineas.filter((x) => x !== l);
    else {
      const c = cantidad === undefined ? l.cantidad : this.#cantidad(cantidad);
      const o = opciones === undefined ? l.opciones : this.#opciones(this.productos.get(l.producto), opciones);
      l.cantidad = c; l.opciones = o;
      if (notas !== undefined) l.notas = String(notas).slice(0, 200);
    }
    p.version++;
    return this.ver(tel);
  }
  datos(tel, { nombre, punto, referencia, pago, paga_con }) {
    let e, forma, billete;
    if (punto !== undefined) {
      e = this.config.puntos.find((x) => norm(x) === norm(punto));
      if (!e) throw new Error(`Punto de entrega no válido. Opciones: ${this.config.puntos.join(" / ")}.`);
    }
    if (pago !== undefined) {
      forma = norm(pago);
      if (!this.config.pagos.includes(forma)) throw new Error(`Por ahora solo se acepta: ${this.config.pagos.join(" o ")}.`);
    }
    if (paga_con !== undefined) {
      billete = Number(paga_con);
      if (!(billete > 0)) throw new Error("paga_con debe ser la cantidad en pesos.");
    }
    const p = this.#borradorONuevo(tel);
    if (nombre !== undefined) p.nombre = String(nombre).trim().slice(0, 60) || null;
    if (e && e !== p.punto) { p.punto = e; p.referencia = null; }
    if (referencia !== undefined) p.referencia = String(referencia).trim().slice(0, 80) || null;
    if (forma) { p.pago = forma; if (forma === "transferencia") p.pagaCon = null; }
    if (billete && p.pago !== "transferencia") p.pagaCon = billete;
    p.version++;
    return this.ver(tel);
  }
  faltantes(p) {
    const f = [];
    if (!p?.lineas.length) f.push("productos");
    if (!p?.nombre) f.push("nombre");
    if (!p?.punto) f.push("en qué puerta se entrega");
    if (p && !p.pago) f.push("forma de pago");
    if (p?.pago === "efectivo" && !p.pagaCon) f.push("con cuánto paga (para llevar cambio)");
    return f;
  }
  ver(tel) {
    const p = this.borrador(tel);
    if (!p) return { carrito: "vacío", falta: this.faltantes(null) };
    return {
      lineas: p.lineas.map(({ linea, nombre, cantidad, opciones, notas, precio }) => ({ linea, nombre, cantidad, opciones, notas, importe: precio * cantidad })),
      total: this.total(p), nombre: p.nombre, punto: p.punto, referencia: p.referencia, pago: p.pago, paga_con: p.pagaCon, falta: this.faltantes(p),
      resumen_vigente: p.resumen?.version === p.version,
    };
  }
  detalle(p) {
    return p.lineas.map((l) => `${l.cantidad} × ${l.nombre}${l.opciones.length ? ` (${l.opciones.join(", ")})` : ""}: ${pesos(l.precio * l.cantidad)}${l.notas ? `\n   ↳ ${l.notas}` : ""}`).join("\n");
  }
  lugar(p) { return p.punto + (p.referencia ? `, ${p.referencia}` : ""); }
  #revisar(p) {
    if (!this.abierto()) throw new Error(`El restaurante está cerrado. Atiende ${this.horarioTexto()}. No se pueden levantar pedidos ahora.`);
    const falta = this.faltantes(p);
    if (falta.length) throw new Error("Todavía falta: " + falta.join(", "));
    const sin = p.lineas.find((l) => this.agotado(l.producto));
    if (sin) throw new Error(`"${sin.nombre}" se acaba de agotar. Hay que cambiarlo o quitarlo.`);
    if (p.pago === "efectivo" && p.pagaCon < this.total(p)) throw new Error(`Paga con ${pesos(p.pagaCon)} pero el total es ${pesos(this.total(p))}. Pregunta de nuevo con cuánto paga.`);
  }
  enviarResumen(tel, nota) {
    const p = this.borrador(tel);
    this.#revisar(p);
    const t = this.total(p);
    p.resumen = { version: p.version, turno: this.chat(tel).turno };
    const pago = p.pago === "efectivo" ? `Efectivo, pagas con ${pesos(p.pagaCon)} (cambio ${pesos(p.pagaCon - t)})` : "Transferencia";
    this.enviar(tel, `${nota ? String(nota).trim() + "\n\n" : ""}Este es tu pedido, ${p.nombre}:\n\n${this.detalle(p)}${this.config.envio ? `\nEnvío: ${pesos(this.config.envio)}` : ""}\n\nTotal: ${pesos(t)}\nEntrega: ${this.lugar(p)}\nPago: ${pago}\n\n¿Lo confirmas?`,
      { botones: [["confirmar", "Confirmar"], ["cambiar", "Cambiar algo"]], version: p.version });
    return "Resumen enviado.";
  }
  // porBoton: versión del resumen cuyo botón tocó el cliente. Sin botón, exige un mensaje posterior al resumen.
  confirmar(tel, porBoton) {
    const p = this.borrador(tel);
    if (!p) throw new Error("No hay un pedido por confirmar.");
    this.#revisar(p);
    if (p.resumen?.version !== p.version || (porBoton !== undefined && porBoton !== p.version))
      throw new Error("El pedido cambió. Primero envía el resumen actualizado.");
    if (porBoton === undefined && this.chat(tel).turno <= p.resumen.turno)
      throw new Error("El cliente todavía no responde al resumen.");
    p.folio = `${this.config.prefijo}-${++this.estado.folio}`;
    p.confirmado = Date.now();
    if (p.pago === "transferencia") {
      p.estado = "por_verificar";
      this.enviar(tel, `Pedido ${p.folio} registrado. Transfiere ${pesos(this.total(p))} y manda aquí tu comprobante.\n\n${this.config.datosTransferencia ?? "(Demo: aquí van los datos bancarios del restaurante)"}\n\nEn cuanto el restaurante vea el depósito, empieza a prepararlo.`, { botones: [["comprobante", "Simular envío de comprobante"]] });
    } else {
      p.estado = "cocina";
      this.enviar(tel, `¡Listo, ${p.nombre}! Tu pedido ${p.folio} ya está en cocina. Te aviso cuando tengas que salir a recogerlo en ${this.lugar(p)}.`);
    }
    return "Pedido confirmado: " + p.folio;
  }
  comprobante(tel) {
    const p = this.estado.pedidos.findLast((x) => x.tel === tel && x.estado === "por_verificar");
    if (!p || p.comprobante) return;
    p.comprobante = true;
    this.enviar(tel, "Recibí tu comprobante. El restaurante revisa el depósito y te aviso.");
  }

  // ---------- Cocina y reparto ----------
  #pedido(folio, estado) {
    const p = this.estado.pedidos.find((x) => x.folio === folio);
    if (p?.estado !== estado) throw new Error("Ese pedido ya cambió de estado.");
    return p;
  }
  depositoRecibido(folio) {
    const p = this.#pedido(folio, "por_verificar");
    p.estado = "cocina";
    this.enviar(p.tel, `Depósito recibido. Tu pedido ${p.folio} ya está en cocina.`);
  }
  listo(folio) { this.#pedido(folio, "cocina").estado = "listo"; }
  porPunto(estado) {
    return this.config.puntos.map((punto) => ({ punto, pedidos: this.estado.pedidos.filter((p) => p.punto === punto && p.estado === estado) }));
  }
  salir(punto) {
    for (const p of this.estado.pedidos.filter((x) => x.punto === punto && x.estado === "listo")) {
      p.estado = "en_camino"; p.avisado = false;
      this.enviar(p.tel, `Tu pedido ${p.folio} ya salió del restaurante. Espera mi aviso para salir a ${this.lugar(p)}.`);
    }
  }
  yaCasi(punto) {
    for (const p of this.estado.pedidos.filter((x) => x.punto === punto && x.estado === "en_camino" && !x.avisado)) {
      p.avisado = true;
      this.enviar(p.tel, `¡Ve saliendo! El repartidor está por llegar a ${this.lugar(p)}.${p.pago === "efectivo" ? ` Son ${pesos(this.total(p))}.` : " Ya está pagado."}`);
    }
  }
  noSale(folio) {
    const p = this.#pedido(folio, "en_camino");
    this.enviar(p.tel, `El repartidor ya está en ${this.lugar(p)} con tu pedido ${p.folio} y no te encuentra. ¿Vienes en camino?`);
  }
  entregado(folio) {
    const p = this.#pedido(folio, "en_camino");
    p.estado = "entregado";
    this.enviar(p.tel, `Pedido ${p.folio} entregado. ¡Buen provecho!`);
  }
  activos(tel) { return this.estado.pedidos.filter((p) => p.tel === tel && ACTIVOS.includes(p.estado)); }
}
