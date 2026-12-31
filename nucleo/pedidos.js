// Reglas del pedido. Aquí NO hay IA: precios, totales, cambio y avisos los decide este código.
// `estado` es JSON puro, para poder guardarlo en cualquier base de datos.
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const minutos = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const MARGEN = 15; // minutos para terminar un pedido que se empezó antes de que cambiara el servicio
// Fuera del hospital: el pedido lleva dirección y ubicación, y cada uno es su propio viaje.
export const DOMICILIO = "Domicilio";
const UBICACION_VALE = 6 * 3600e3; // después de esto se le vuelve a pedir: puede estar en otro lado
// Kilómetros en línea recta entre dos puntos del mapa.
export function distancia(a, b) {
  const rad = (g) => (g * Math.PI) / 180, h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const punto = ({ lat, lng }) => { if (![lat, lng].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error("Ubicación no válida."); return { lat, lng }; };
export const mapa = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const pesos = (n) => "$" + Number(n).toLocaleString("es-MX");
// Camino de un pedido. Ningún paso se puede saltar:
// borrador → (por_verificar, si es transferencia) → por_aceptar → cocina → listo → en_camino → entregado
// Salidas: rechazado, cancelado, no_recogido.
const ACTIVOS = ["por_verificar", "por_aceptar", "cocina", "listo", "en_camino"];
const RECHAZOS = {
  producto: "ya no tenemos uno de los productos. Si quieres, dime qué te gustaría en su lugar.",
  saturado: "cocina está llena en este momento. Intenta de nuevo más tarde, por favor.",
  broma: "no pudimos validarlo. Si tu pedido es en serio, escríbeme y te paso con una persona.",
};
export const PROBLEMAS = { falto_producto: "Faltó un producto", producto_equivocado: "Producto equivocado", mal_estado: "Llegó en mal estado", no_llego: "Dice que no lo recibió", otro: "Otro problema" };

export class Restaurante {
  constructor(config, estado, ahora = () => new Date()) {
    this.config = config;
    this.ahora = ahora;
    this.productos = new Map();
    for (const [categoria, lista] of Object.entries(config.menu))
      for (const [id, nombre, precio, descripcion = "", opciones = []] of lista)
        this.productos.set(id, { id, nombre, precio, descripcion, opciones, categoria });
    this.estado = estado ?? { folio: 100, linea: 0, pedidos: [], chats: {}, agotados: [] };
    this.estado.reclamos ??= [];
    this.estado.perdones ??= {};
    this.estado.domicilio ??= { centro: null, radio: 0, costo: 0 }; // lo pone el restaurante desde la tableta
    // Si cambió el menú, un carrito a medias no se queda con productos que ya no existen.
    for (const p of this.estado.pedidos) if (p.estado === "borrador" && p.lineas.some((l) => !this.productos.has(l.producto))) { p.lineas = p.lineas.filter((l) => this.productos.has(l.producto)); p.version++; }
  }

  hora(cuando = this.ahora()) {
    const h = this.config.horario;
    return new Intl.DateTimeFormat("es-MX", { timeZone: h.zonaHoraria, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(cuando);
  }
  // Cocina puede abrir a toda hora o cerrar, sin importar el horario, hasta que lo regrese al normal.
  cambiarHorario(modo) {
    if (!["", "abierto", "cerrado"].includes(modo)) throw new Error("Horario no válido.");
    this.estado.apertura = modo;
  }
  abierto() {
    if (this.estado.apertura) return this.estado.apertura === "abierto";
    const ahora = minutos(this.hora());
    const dia = new Intl.DateTimeFormat("en-US", { timeZone: this.config.horario.zonaHoraria, weekday: "short" }).format(this.ahora());
    return this.config.horario.dias.includes(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(dia)) && ahora >= minutos(this.config.horario.abre) && ahora < minutos(this.config.horario.cierra);
  }
  horarioTexto() { return `de ${this.config.horario.diasTexto}, de ${this.config.horario.abre} a ${this.config.horario.cierra}`; }
  // Horas en que se sirve una categoría, o null si es todo el día. Con “Abierto a toda hora” se sirve todo.
  servicio(categoria) { return this.estado.apertura === "abierto" ? null : this.config.servicio?.[categoria] ?? null; }
  seSirve(categoria, margen = 0) {
    const s = this.servicio(categoria), ahora = minutos(this.hora());
    return !s || (ahora >= minutos(s[0]) && ahora < minutos(s[1]) + margen);
  }
  // Lo que ahora no se sirve, por ejemplo: "Desayunos de 8:30 a 12:30".
  fueraDeServicio() { return Object.entries(this.config.servicio ?? {}).filter(([k]) => !this.seSirve(k)).map(([k, [a, b]]) => `${k} de ${a} a ${b}`); }

  // ---------- Entregas a domicilio ----------
  get aDomicilio() { const { centro, radio } = this.estado.domicilio; return Boolean(centro && radio); }
  configurarDomicilio({ centro, radio, costo } = {}) {
    const d = { ...this.estado.domicilio };
    if (centro !== undefined) d.centro = punto(centro ?? {});
    if (radio !== undefined) { if (!(Number.isFinite(radio) && radio >= 0 && radio <= 20)) throw new Error("Distancia no válida."); d.radio = radio; }
    if (costo !== undefined) { if (!(Number.isInteger(costo) && costo >= 0 && costo <= 500)) throw new Error("Costo no válido."); d.costo = costo; }
    if (d.radio && !d.centro) throw new Error("Primero marca dónde está el restaurante.");
    this.estado.domicilio = d;
  }
  // Distancia al restaurante, con un decimal.
  km(u) { return Math.round(distancia(this.estado.domicilio.centro, u) * 10) / 10; }
  llega(u) { return this.aDomicilio && distancia(this.estado.domicilio.centro, u) <= this.estado.domicilio.radio; }
  pedirUbicacion(tel, nota) {
    if (!this.aDomicilio) throw new Error("Por ahora solo se entrega en las puertas del hospital.");
    this.enviar(tel, `${nota ? String(nota).trim().slice(0, 500) + "\n\n" : ""}Para ver si llegamos hasta allá, toca el botón y comparte la ubicación donde vas a recibir.`, { ubicacion: true });
    return "Se le pidió su ubicación.";
  }
  recibirUbicacion(tel, { latitude, longitude, address }) {
    const u = punto({ lat: Number(latitude), lng: Number(longitude) }), c = this.chat(tel), p = this.borrador(tel);
    c.ubicacion = { ...u, hora: Date.now() };
    if (p?.punto === DOMICILIO) { p.ubicacion = u; p.version++; }
    this.recibir(tel, `[Compartió su ubicación${this.aDomicilio ? `: está a ${this.km(u)} km, ${this.llega(u) ? "sí llegamos" : `no llegamos, el límite es ${this.estado.domicilio.radio} km`}` : ""}${address ? `. Dirección según el mapa: ${String(address).slice(0, 150)}` : ""}]`);
  }
  ubicacionDe(tel) { const u = this.chat(tel).ubicacion; return u && Date.now() - u.hora < UBICACION_VALE ? { lat: u.lat, lng: u.lng } : null; }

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
  enviarMenu(tel, nota) {
    const texto = "Escríbeme qué se te antoja, con cantidades y cualquier detalle, y yo lo anoto." + (this.abierto() && this.fueraDeServicio().length ? ` A esta hora no hay ${this.fueraDeServicio().map((x) => x.toLowerCase()).join(" ni ")}.` : "");
    this.enviar(tel, nota ? `${String(nota).trim()}\n\n${texto}` : `¡Hola! Este es el menú de ${this.config.nombre}. ${texto}`, { imagenes: this.config.menuImagenes });
    return "Menú enviado en imagen.";
  }
  pasarAHumano(tel, motivo) {
    this.chat(tel).humano = String(motivo || "El cliente pidió hablar con una persona");
    this.enviar(tel, "Claro, le paso tu mensaje a una persona del restaurante. Te contesta por aquí mismo.");
  }
  responderHumano(tel, texto) {
    this.chat(tel).mensajes.push({ de: "persona", texto, hora: Date.now() });
  }
  // Regresa true si el cliente se quedó esperando respuesta y el agente debe contestarle.
  devolverAlAgente(tel) {
    const c = this.chat(tel);
    if (!c.humano) return false;
    c.atendido = c.humano;
    c.humano = null;
    if (c.mensajes.at(-1)?.de === "cliente") return true;
    this.enviar(tel, "Ya estás de nuevo con el asistente. ¿Te ayudo con algo más?");
    return false;
  }

  // ---------- Clientes (se reconocen por su teléfono) ----------
  cliente(tel) {
    const suyos = this.estado.pedidos.filter((p) => p.tel === tel && !p.tipo);
    const entregados = suyos.filter((p) => p.estado === "entregado");
    const total = suyos.filter((p) => p.estado === "no_recogido" || p.motivo === "broma").length;
    const faltas = Math.max(0, total - (this.estado.perdones[tel] ?? 0));
    return { nombre: suyos.findLast((p) => p.nombre)?.nombre ?? null, entregados, faltas, bloqueado: faltas >= this.config.maxFaltas };
  }
  // Una persona lo autoriza a pedir. Si la conversación estaba con ella, regresa al agente: devolverla sin permiso solo la haría rebotar.
  perdonar(tel) {
    this.estado.perdones[tel] = (this.estado.perdones[tel] ?? 0) + this.cliente(tel).faltas;
    const c = this.chat(tel);
    if (!c.humano) return false;
    c.atendido = "Tenía pedidos fallidos y ya lo autorizaron a pedir. Retoma lo que pidió en sus últimos mensajes y tómale el pedido.";
    c.humano = null;
    return true; // el agente contesta aunque lo último haya sido el aviso de que lo atendería una persona
  }
  // Borra lo que identifica a un cliente. De sus pedidos queda lo necesario para las cuentas. El aviso de privacidad promete esto mismo.
  olvidar(tel) {
    const e = this.estado;
    if (this.activos(tel).length || e.reclamos.some((x) => x.tel === tel && x.estado === "abierto")) throw new Error("Tiene un pedido o un reporte sin terminar. Termínalo y después borra sus datos.");
    e.pedidos = e.pedidos.filter((p) => p.tel !== tel || p.estado !== "borrador");
    // También lo que se le mandó de él al repartidor, que ya le llegó.
    const suyos = new Set(e.pedidos.filter((p) => p.tel === tel).map((p) => p.folio));
    for (const c of Object.values(e.reparto ?? {})) c.mensajes = c.mensajes.filter((m) => !m.wa || !(m.texto.match(/[\w]+-\d+/g) ?? []).some((f) => suyos.has(f)));
    for (const x of [...e.pedidos, ...e.reclamos]) if (x.tel === tel) {
      x.tel = null;
      for (const k of ["nombre", "referencia", "detalle", "direccion", "ubicacion"]) if (k in x) x[k] = null;
      for (const l of x.lineas) l.notas = "";
    }
    e.ids = Object.fromEntries(Object.entries(e.ids ?? {}).filter(([, t]) => t !== tel));
    delete e.perdones[tel]; delete e.chats[tel];
  }
  alertas(p) {
    const c = this.cliente(p.tel), a = [], lim = this.config.alertaPedido;
    if (!c.entregados.length) a.push("Cliente nuevo");
    if (c.faltas) a.push(c.faltas === 1 ? "1 pedido fallido antes" : `${c.faltas} pedidos fallidos antes`);
    if (this.total(p) >= lim.total || p.lineas.reduce((s, l) => s + l.cantidad, 0) >= lim.piezas) a.push("Pedido grande");
    return a;
  }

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
  // Pago exacto o un solo billete. Arriba de $1,000: billetes de $1,000 más uno para completar.
  pagosPosibles(total) {
    const mayor = Math.max(...this.config.billetes), base = total - (total % mayor);
    if (total === base) return [total];
    const conBillete = this.config.billetes.map((b) => base + b).filter((x) => x > total && x - total <= this.config.cambioMaximo);
    return [total, ...conBillete];
  }
  total(p) {
    if (p.tipo) return 0; // reposiciones y devoluciones no se cobran
    return p.lineas.reduce((s, l) => s + l.precio * l.cantidad, 0) + (p.envio ?? this.config.envio ?? 0);
  }
  agotar(id, si) {
    if (!this.productos.has(id)) throw new Error("Ese producto no existe.");
    this.estado.agotados = this.estado.agotados.filter((x) => x !== id).concat(si ? id : []);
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
      let hay = lista.filter((o) => dadas.includes(norm(o)));
      if (grupo.cuantas) { // se vale repetir: doble arroz
        hay = dadas.map((d) => lista.find((o) => norm(o) === d)).filter(Boolean);
        if (hay.length !== grupo.cuantas) throw new Error(`En "${prod.nombre}" se eligen ${grupo.cuantas}: ${lista.join(" / ")}. Pregúntale al cliente.`);
      }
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
      if (!this.seSirve(prod.categoria)) throw new Error(`"${prod.nombre}" solo se sirve de ${this.servicio(prod.categoria).join(" a ")}. Dile al cliente y ofrécele lo que sí hay ahora.`);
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
  datos(tel, { nombre, punto, direccion, referencia, pago, paga_con }) {
    let e, forma, billete;
    direccion = String(direccion ?? "").trim().slice(0, 160);
    if (direccion && punto === undefined) punto = DOMICILIO;
    if (punto !== undefined) {
      const puntos = [...this.config.puntos, ...(this.aDomicilio ? [DOMICILIO] : [])];
      e = puntos.find((x) => norm(x) === norm(punto));
      if (!e) throw new Error(`Punto de entrega no válido. Opciones: ${puntos.join(" / ")}.`);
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
    if (e && e !== p.punto) {
      p.punto = e; p.referencia = null; p.direccion = null; p.ubicacion = null;
      p.envio = e === DOMICILIO ? this.estado.domicilio.costo : this.config.envio || 0;
    }
    if (p.punto === DOMICILIO) { if (direccion) p.direccion = direccion; p.ubicacion ??= this.ubicacionDe(tel); }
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
    if (!p?.punto) f.push(this.aDomicilio ? "dónde se entrega (puerta del hospital o a domicilio)" : "en qué puerta se entrega");
    if (p?.punto === DOMICILIO) {
      if (!this.aDomicilio) f.push("otra entrega: ahora solo se lleva a las puertas del hospital");
      else if (!p.ubicacion) f.push("su ubicación (usa pedir_ubicacion)");
      else if (!this.llega(p.ubicacion)) f.push(`otra entrega: está a ${this.km(p.ubicacion)} km y solo se llega a ${this.estado.domicilio.radio} km; puede recibir en una puerta del hospital`);
      if (!p.direccion) f.push("calle, número y colonia");
    }
    if (p && !p.pago) f.push("forma de pago");
    if (p?.pago === "efectivo" && p.lineas.length) {
      const [exacto, ...billetes] = this.pagosPosibles(this.total(p));
      const formas = `exacto ${pesos(exacto)}${billetes.length ? " o con " + billetes.map(pesos).join(", ") : ""}`;
      if (!p.pagaCon) f.push(`con qué billete paga (puede ser ${formas})`);
      else if (p.pagaCon !== exacto && !billetes.includes(p.pagaCon)) f.push(`otra forma de pago: ${pesos(p.pagaCon)} no se acepta para un total de ${pesos(exacto)}; puede ser ${formas}`);
    } else if (p?.pago === "efectivo" && !p.pagaCon) f.push("con qué billete paga");
    return f;
  }
  ver(tel) {
    const p = this.borrador(tel);
    if (!p) return { carrito: "vacío", falta: this.faltantes(null) };
    return {
      lineas: p.lineas.map(({ linea, nombre, cantidad, opciones, notas, precio }) => ({ linea, nombre, cantidad, opciones, notas, importe: precio * cantidad })),
      total: this.total(p), nombre: p.nombre, punto: p.punto, ...(p.punto === DOMICILIO && { direccion: p.direccion, envio: p.envio, ubicacion: p.ubicacion ? "recibida" : null }), referencia: p.referencia, pago: p.pago, paga_con: p.pagaCon, falta: this.faltantes(p),
      resumen_vigente: p.resumen?.version === p.version,
    };
  }
  detalle(p) {
    if (p.tipo === "devolucion") return `Entregar ${pesos(p.monto)} de devolución`;
    return p.lineas.map((l) => `${l.cantidad} × ${l.nombre}${l.opciones.length ? ` (${l.opciones.join(", ")})` : ""}${p.tipo ? "" : `: ${pesos(l.precio * l.cantidad)}`}${l.notas ? `\n   ↳ ${l.notas}` : ""}`).join("\n");
  }
  lugar(p) { return (p.punto === DOMICILIO ? p.direccion ?? "tu domicilio" : p.punto) + (p.referencia ? `, ${p.referencia}` : ""); }
  #revisar(p) {
    if (p && this.cliente(p.tel).bloqueado) throw new Error("Este número tiene pedidos fallidos anteriores: una persona debe autorizarlo. Usa pasar_a_humano.");
    if (!this.abierto()) throw new Error(`El restaurante está cerrado. Atiende ${this.horarioTexto()}. No se pueden levantar pedidos ahora.`);
    const falta = this.faltantes(p);
    if (falta.length) throw new Error("Todavía falta: " + falta.join(", "));
    const sin = p.lineas.find((l) => this.agotado(l.producto));
    if (sin) throw new Error(`"${sin.nombre}" se acaba de agotar. Hay que cambiarlo o quitarlo.`);
    const tarde = p.lineas.find((l) => !this.seSirve(this.productos.get(l.producto).categoria, MARGEN));
    if (tarde) throw new Error(`"${tarde.nombre}" ya no se sirve a esta hora. Hay que cambiarlo o quitarlo.`);
  }
  enviarResumen(tel, nota) {
    const p = this.borrador(tel);
    this.#revisar(p);
    const t = this.total(p);
    p.resumen = { version: p.version, turno: this.chat(tel).turno };
    const pago = p.pago === "efectivo" ? `Efectivo, pagas con ${pesos(p.pagaCon)} (cambio ${pesos(p.pagaCon - t)})` : "Transferencia";
    this.enviar(tel, `${nota ? String(nota).trim() + "\n\n" : ""}Este es tu pedido, ${p.nombre}:\n\n${this.detalle(p)}${p.envio ? `\nEnvío: ${pesos(p.envio)}` : ""}\n\nTotal: ${pesos(t)}\nEntrega: ${this.lugar(p)}\nPago: ${pago}\n\n¿Lo confirmas?`,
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
      this.enviar(tel, `Pedido ${p.folio} registrado. Transfiere ${pesos(this.total(p))} y manda aquí tu comprobante.\n\n${this.config.datosTransferencia ?? "(Demo: aquí van los datos bancarios del restaurante)"}\n\nEn cuanto el restaurante vea el depósito, pasa a cocina.`, { botones: [["comprobante", "Simular envío de comprobante"]] });
    } else {
      p.estado = "por_aceptar";
      this.enviar(tel, `Recibí tu pedido ${p.folio}, ${p.nombre}. Te aviso en cuanto cocina lo acepte.`);
    }
    return "Pedido confirmado: " + p.folio;
  }
  // Botones del resumen. Regresa true si el sistema no pudo resolverlo solo y le toca contestar al agente.
  tocarBoton(tel, id, version) {
    if (id === "cambiar") {
      this.recibir(tel, "Cambiar algo");
      this.enviar(tel, "Claro, ¿qué cambiamos?");
      return false;
    }
    if (id !== "confirmar") throw new Error("Botón desconocido.");
    const vigente = this.borrador(tel)?.version === version;
    this.recibir(tel, vigente ? "Confirmar" : "Confirmar [tocó el botón de un resumen anterior, que ya no vale]");
    try { this.confirmar(tel, version); return false; } catch { return true; }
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
    p.estado = "por_aceptar";
    this.enviar(p.tel, `Depósito recibido. Te aviso en cuanto cocina acepte tu pedido ${p.folio}.`);
  }
  preguntarSiSigue(folio) {
    const p = this.#pedido(folio, "por_aceptar");
    p.verificado = this.chat(p.tel).turno;
    this.enviar(p.tel, `Antes de preparar tu pedido ${p.folio} por ${pesos(this.total(p))}, el restaurante quiere confirmar que sigue en pie. ¿Lo vas a recibir en ${this.lugar(p)}?`);
  }
  respuestaVerificacion(p) {
    if (p.verificado === undefined) return null;
    const c = this.chat(p.tel);
    return c.turno > p.verificado ? c.mensajes.findLast((m) => m.de === "cliente").texto : "";
  }
  aceptar(folio) {
    const p = this.#pedido(folio, "por_aceptar");
    p.estado = "cocina";
    this.enviar(p.tel, `Cocina aceptó tu pedido ${p.folio} y ya lo está preparando. Te aviso cuándo salir (${this.lugar(p)}).`);
  }
  rechazar(folio, motivo) {
    const p = this.#pedido(folio, "por_aceptar");
    if (!RECHAZOS[motivo]) throw new Error("Falta el motivo.");
    p.estado = "rechazado"; p.motivo = motivo;
    this.enviar(p.tel, `No pudimos tomar tu pedido ${p.folio}: ${RECHAZOS[motivo]}`);
  }
  // El cliente solo puede cancelar antes de que cocina acepte.
  cancelar(tel, folio) {
    const p = this.estado.pedidos.find((x) => x.tel === tel && x.folio === folio);
    if (!p) throw new Error("Ese folio no es de este cliente.");
    if (!["por_aceptar", "por_verificar"].includes(p.estado)) throw new Error("Cocina ya lo aceptó: lo tiene que ver una persona. Usa pasar_a_humano.");
    p.estado = "cancelado";
    this.enviar(tel, `Tu pedido ${folio} quedó cancelado. No hay nada que pagar.`);
    return "Cancelado.";
  }
  cancelarEnCocina(folio) {
    const p = this.#pedido(folio, "cocina");
    p.estado = "cancelado";
    this.enviar(p.tel, `El restaurante canceló tu pedido ${folio}. No hay nada que pagar.`);
  }
  listo(folio) { this.#pedido(folio, "cocina").estado = "listo"; }
  porPunto(estado) {
    const van = this.estado.pedidos.filter((p) => p.estado === estado);
    return [...new Set([...this.config.puntos, ...van.map((p) => this.viaje(p))])].map((punto) => ({ punto, pedidos: van.filter((p) => this.viaje(p) === punto) }));
  }
  // Los de una puerta van juntos; cada domicilio va por su cuenta.
  viaje(p) { return p.punto === DOMICILIO ? `${DOMICILIO} ${p.folio}` : p.punto; }
  // Con `folios`, solo esos pedidos: uno que quedó listo después no se marca por error.
  salir(punto, folios, repartidor = null) {
    const van = this.estado.pedidos.filter((x) => this.viaje(x) === punto && x.estado === "listo" && (!folios || folios.includes(x.folio)));
    for (const p of van) {
      p.estado = "en_camino"; p.avisado = false; p.repartidor = repartidor;
      this.enviar(p.tel, `Tu pedido ${p.folio} ya salió del restaurante. ${p.punto === DOMICILIO ? `Va hacia ${this.lugar(p)} y te aviso cuando esté por llegar` : `Espera mi aviso para salir a ${this.lugar(p)}`}.`);
    }
    return van;
  }
  yaCasi(punto, folios) {
    const van = this.estado.pedidos.filter((x) => this.viaje(x) === punto && x.estado === "en_camino" && !x.avisado && (!folios || folios.includes(x.folio)));
    for (const p of van) {
      p.avisado = true;
      this.enviar(p.tel, `¡Ve saliendo! El repartidor está por llegar a ${this.lugar(p)}.${p.tipo === "devolucion" ? ` Te lleva ${pesos(p.monto)}.` : p.tipo ? " Es tu reposición, sin costo." : p.pago === "efectivo" ? ` Son ${pesos(this.total(p))}.` : " Ya está pagado."}`, this.#botonesEntrega(p));
    }
    return van;
  }
  #botonesEntrega(p) { return p.repartidor ? { botones: [[`voy|${p.folio}`, "Ya voy"], [`nolove|${p.folio}`, "No lo veo"]] } : {}; }
  #enPuerta(folio) {
    const p = this.#pedido(folio, "en_camino");
    if (!p.avisado) throw new Error("Primero avisa que ya casi llegas.");
    return p;
  }
  noSale(folio) {
    const p = this.#enPuerta(folio);
    p.buscado = true;
    this.enviar(p.tel, `El repartidor ya está en ${this.lugar(p)} con tu pedido ${p.folio} y no te encuentra. ¿Vienes en camino?`, this.#botonesEntrega(p));
  }
  noRecogido(folio) {
    const p = this.#enPuerta(folio);
    if (!p.buscado) throw new Error("Primero avísale al cliente que ya estás en la puerta.");
    p.estado = "no_recogido";
    this.enviar(p.tel, `No te encontramos y tu pedido ${p.folio} regresó al restaurante. Si todavía lo quieres, escríbeme.`);
  }
  entregado(folio) {
    const p = this.#enPuerta(folio);
    p.estado = "entregado"; p.entregadoEn = Date.now();
    if (p.tipo === "devolucion") return this.enviar(p.tel, `Listo, ya tienes tu devolución de ${pesos(p.monto)}. Una disculpa de nuevo.`);
    this.enviar(p.tel, `Pedido ${p.folio} entregado. ¡Buen provecho!`);
  }

  // ---------- El cliente y el repartidor se hablan por medio del número del restaurante ----------
  // `charla.espera`: desde cuándo el repartidor debe una respuesta.
  enCamino(tel, folio) {
    const ps = this.estado.pedidos.filter((p) => p.tel === tel && p.estado === "en_camino" && p.repartidor);
    return folio ? ps.find((p) => p.folio === folio) : ps.at(-1);
  }
  #alRepartidor(p, texto, botones) {
    this.estado.reparto[p.repartidor].mensajes.push({ de: "sistema", texto, hora: Date.now(), folio: p.folio, ...(botones && { botones }) });
  }
  // Sin mensaje es el botón "No lo veo".
  preguntarAlRepartidor(tel, mensaje, folio) {
    const p = this.enCamino(tel, folio) ?? this.enCamino(tel), ahora = Date.now();
    if (!p) throw new Error("No tiene un pedido en camino con el repartidor. Mira sus pedidos en curso.");
    const dice = String(mensaje ?? "").trim().slice(0, 500), insiste = !dice && p.charla?.espera && ahora - p.charla.hora < 60e3;
    if (!insiste) {
      p.charla = { hora: ahora, espera: p.charla?.espera ?? ahora };
      this.#alRepartidor(p, `${p.folio} · ${p.nombre} ${dice ? `te escribe: “${dice}”` : `no te ve en ${this.lugar(p)}. ¿Dónde estás?`}\n\nContéstale aquí con un mensaje o con tu ubicación y se lo paso.`, [[`aqui|${p.folio}`, "Ya estoy ahí"], [`llegando|${p.folio}`, "Voy llegando"]]);
    }
    this.enviar(tel, insiste ? "Ya le pregunté al repartidor. En cuanto me conteste, te digo." : "Ya le avisé al repartidor. En cuanto me conteste, te paso su respuesta.");
    return "El mensaje ya le llegó al repartidor.";
  }
  contestarAlCliente(p, texto) {
    p.charla = { hora: Date.now(), espera: null };
    this.enviar(p.tel, `${texto}\n\n¿Ya lo ves?`, { botones: [[`loveo|${p.folio}`, "Ya lo vi"], [`nolove|${p.folio}`, "No lo veo"]] });
  }
  // Regresa true si el botón ya no aplica y debe contestar el agente.
  botonDeEntrega(tel, id, folio) {
    const texto = { voy: "Ya voy", loveo: "Ya lo vi", nolove: "No lo veo" }[id], p = this.enCamino(tel, folio);
    this.recibir(tel, texto);
    if (!p) return true;
    if (id === "nolove") { this.preguntarAlRepartidor(tel, "", folio); return false; }
    if (id === "loveo") p.charla = null;
    this.#alRepartidor(p, `${p.folio} · ${p.nombre} ${id === "loveo" ? "ya te vio." : "ya va para allá."}`);
    this.enviar(tel, id === "loveo" ? "¡Qué bueno! Ya le avisé." : "Perfecto, ya le avisé al repartidor. Si no lo ves, dímelo.");
    return false;
  }

  // ---------- Reclamos: el agente los registra, una persona decide ----------
  reportar(tel, { folio, problema, detalle, prefiere, lineas }) {
    const p = this.estado.pedidos.find((x) => x.tel === tel && x.folio === folio && !x.tipo);
    if (!p) throw new Error("Ese folio no es de este cliente.");
    if (p.estado !== "entregado") throw new Error("Ese pedido no está entregado. Si hay una queja, usa pasar_a_humano.");
    if (!PROBLEMAS[problema]) throw new Error("Tipo de problema no válido.");
    if (!String(detalle ?? "").trim()) throw new Error("Falta que el cliente cuente qué pasó.");
    const previo = this.estado.reclamos.find((x) => x.folio === folio);
    if (previo) throw new Error(previo.estado === "abierto" ? "Ya hay un reporte de este pedido en revisión: díselo al cliente." : "Este pedido ya tuvo un reporte resuelto: usa pasar_a_humano.");
    if (Date.now() - p.entregadoEn > this.config.reclamoHoras * 3600e3) throw new Error(`Pasaron más de ${this.config.reclamoHoras} horas desde la entrega: usa pasar_a_humano.`);
    const pedidas = (Array.isArray(lineas) ? lineas : []).map(Number);
    let l = p.lineas.filter((x) => pedidas.includes(x.linea));
    if (pedidas.length && l.length !== new Set(pedidas).size) throw new Error("Alguna línea no es de ese pedido.");
    if (!l.length) l = p.lineas;
    this.estado.reclamos.push({ folio, tel, problema, detalle: String(detalle).slice(0, 300), prefiere: prefiere === "devolucion" ? "devolucion" : prefiere === "reposicion" ? "reposicion" : null,
      lineas: l.map((x) => ({ ...x })), importe: l.reduce((s, x) => s + x.precio * x.cantidad, 0), estado: "abierto" });
    this.enviar(tel, `Lamento lo que pasó con tu pedido ${folio}. Ya le pasé el reporte al restaurante. Lo revisa una persona y te aviso por aquí si te lo reponemos o te devolvemos el dinero.`);
    return "Reporte registrado.";
  }
  resolver(folio, decision) {
    const q = this.estado.reclamos.find((x) => x.folio === folio && x.estado === "abierto");
    if (!q) throw new Error("Ese reporte ya se resolvió.");
    if (!["reposicion", "devolucion", "rechazado"].includes(decision)) throw new Error("Decisión no válida.");
    q.estado = decision;
    if (decision === "rechazado") return this.enviar(q.tel, `El restaurante revisó tu reporte del pedido ${folio} y esta vez no procede. Si no estás de acuerdo, dímelo y te paso con una persona.`);
    const o = this.estado.pedidos.find((x) => x.folio === folio);
    const n = { folio: `${this.config.prefijo}-${++this.estado.folio}`, tel: q.tel, tipo: decision, de: folio, confirmado: Date.now(), nombre: o.nombre, punto: o.punto, referencia: o.referencia, direccion: o.direccion, ubicacion: o.ubicacion,
      pago: null, pagaCon: null, version: 1, resumen: null, lineas: [] };
    if (decision === "reposicion") {
      Object.assign(n, { estado: "cocina", lineas: q.lineas });
      this.enviar(q.tel, `Te lo reponemos sin costo. Ya está en cocina con el folio ${n.folio} y te aviso cuándo salir (${this.lugar(n)}).`);
    } else {
      Object.assign(n, { estado: "listo", monto: q.importe });
      this.enviar(q.tel, `Te devolvemos ${pesos(q.importe)} en efectivo. El repartidor te los lleva y te aviso cuándo salir (${this.lugar(n)}).`);
    }
    this.estado.pedidos.push(n);
  }
  activos(tel) { return this.estado.pedidos.filter((p) => p.tel === tel && ACTIVOS.includes(p.estado)); }
}
