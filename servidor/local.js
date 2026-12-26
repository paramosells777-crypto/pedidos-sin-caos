// Un restaurante funcionando: junta las reglas, el agente, WhatsApp y el archivo donde se guarda todo.
// Los mensajes que escriben las reglas quedan pendientes en el estado y de ahí se mandan: si el servidor se reinicia, no se pierden.
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Restaurante } from "../nucleo/pedidos.js";
import { htmlCocina, ACCIONES_COCINA, boton, esc, verTel } from "../nucleo/vista-cocina.js";
import { recibirDeRepartidor, avisarListos, hayRepartidor } from "./reparto.js";

const RAIZ = new URL("../", import.meta.url);
const MAX_MENSAJES = 60, MAX_VISTOS = 3000, LIMITE_10_MIN = 40;
// 521 477…, 52 477… y 477… son el mismo celular mexicano.
// Lo que cocina puede arreglar, según el código de error de Meta.
const MOTIVOS = {
  131030: "Es un número de prueba y este celular no está en la lista. En Meta, en la pantalla donde mandaste el mensaje de ejemplo, agrégalo en el campo “Para” y pídele que escriba otra vez.",
  131047: "Pasaron más de 24 horas desde su último mensaje. Tiene que escribir primero.",
  190: "Venció el permiso de WhatsApp. Mira el recuadro Conexión.",
};
const mismo = (t) => String(t).replace(/\D/g, "").replace(/^(?:521?)?(\d{10})$/, "52$1");

export class Local {
  constructor({ config, almacen, whatsapp, responder, repartidores, conexion, espera = 2500, ahora }) {
    Object.assign(this, { config, almacen, whatsapp, responder, conexion, espera, revisado: 0 });
    this.r = new Restaurante(config, almacen.leer(), ahora);
    const e = this.r.estado;
    e.reparto ??= {}; e.vistos ??= []; e.ids ??= {};
    this.repartidores = repartidores.map(mismo);
    this.pensando = new Set(); this.relojes = new Map(); this.enviando = new Set(); this.pantallas = new Set();
  }
  arrancar() {
    for (const [tel, c] of Object.entries(this.r.estado.chats))
      if (c.debe && Date.now() - (c.mensajes.at(-1)?.hora ?? 0) < 3600e3) this.#programar(tel); else c.debe = false;
    this.cambio();
    this.revisar();
    if (this.conexion) setInterval(() => this.revisar(), 3600e3).unref();
  }

  // Después de cualquier cambio: guardar primero, luego avisar.
  cambio() {
    avisarListos(this.r, this.repartidores);
    this.#guardar();
    for (const tel of [...Object.keys(this.r.estado.chats), ...Object.keys(this.r.estado.reparto)]) this.#despachar(tel);
    this.#pintar();
  }
  #guardar() {
    const e = this.r.estado;
    for (const c of [...Object.values(e.chats), ...Object.values(e.reparto)])
      if (c.mensajes.length > MAX_MENSAJES) c.mensajes = c.mensajes.filter((m, i, l) => i >= l.length - MAX_MENSAJES || pendiente(m));
    e.vistos = e.vistos.slice(-MAX_VISTOS);
    this.almacen.guardar(e);
  }

  // ---------- Salida: en orden y uno por uno para cada teléfono ----------
  #buzon(tel) { return this.r.estado.reparto[tel] ?? this.r.estado.chats[tel]; }
  async #despachar(tel) {
    if (this.enviando.has(tel)) return;
    this.enviando.add(tel);
    try {
      for (let m; (m = this.#buzon(tel)?.mensajes.find(pendiente)); ) {
        try {
          m.wa = await this.whatsapp.enviar(tel, {
            texto: m.texto,
            botones: m.botones?.map(([id, t]) => [m.version === undefined ? id : `${id}|${m.version}`, t]),
            imagenes: m.imagenes?.map((x) => fileURLToPath(new URL(x, RAIZ))),
          }) ?? true;
        } catch (e) { this.#fallo(m, e.message, e.codigo); }
        this.#guardar();
      }
    } catch (e) { console.error("No se pudo guardar un envío:", e.message); }
    finally { this.enviando.delete(tel); }
    this.#pintar();
  }
  #fallo(m, motivo, codigo) {
    m.fallo = true; if (codigo) m.codigo = codigo;
    console.error(`WhatsApp no entregó un mensaje${codigo ? ` (código ${codigo})` : ""}: ${motivo}`);
    if (codigo === 190) this.revisar(); // el permiso venció: la tableta dice qué hacer
  }

  // ---------- Entrada ----------
  // Recibe el contenido de un aviso de Meta. Guarda antes de regresar, para que Meta pueda dar por entregado el mensaje.
  entrar({ messages = [], statuses = [] }) {
    const vistos = this.r.estado.vistos;
    let hay = false;
    for (const s of statuses) if (s.status === "failed") {
      const m = this.#buzon(s.recipient_id)?.mensajes.find((x) => x.wa === s.id) ?? this.#buscarEnviado(s.id);
      if (m && !m.fallo) { this.#fallo(m, s.errors?.[0]?.title ?? "sin detalle", s.errors?.[0]?.code); hay = true; }
    }
    for (const m of messages) {
      const tel = this.#quien(m);
      if (!m.id || !tel) continue;
      const visto = createHash("sha256").update(m.id).digest("base64url").slice(0, 22); // el id original lleva escondido el teléfono
      if (vistos.includes(visto)) continue; // Meta a veces repite avisos
      vistos.push(visto); hay = true;
      // El repartidor se guarda con el mismo formato que la configuración, mande como mande su número.
      if (this.repartidores.includes(mismo(tel))) recibirDeRepartidor(this.r, mismo(tel), { boton: m.interactive?.button_reply?.id });
      else this.#deCliente(tel, m);
    }
    if (hay) this.cambio();
  }
  #buscarEnviado(id) {
    for (const c of [...Object.values(this.r.estado.chats), ...Object.values(this.r.estado.reparto)]) { const m = c.mensajes.find((x) => x.wa === id); if (m) return m; }
  }
  // WhatsApp deja ocultar el número: entonces solo llega una clave de la persona, como "MX.1349…".
  // Se conserva lo primero que llegó, para no partir su conversación en dos.
  #quien({ from, from_user_id: id }) { return id ? (this.r.estado.ids[id] ??= from ?? id) : from; }
  #deCliente(tel, m) {
    const { r } = this, c = r.chat(tel);
    c.ultimoId = m.id;
    const b = m.interactive?.button_reply;
    if (b) {
      const [id, version] = b.id.split("|");
      if (id !== "confirmar" && id !== "cambiar") return;
      if (r.tocarBoton(tel, id, Number(version))) this.#programar(tel);
      return;
    }
    if (["reaction", "sticker", "unsupported", "system"].includes(m.type)) return;
    const archivo = m.image ?? (m.document?.mime_type?.startsWith("image/") ? m.document : null);
    const texto = m.text?.body ?? m.button?.text ?? (archivo ? `[Mandó una foto]${archivo.caption ? " " + archivo.caption : ""}` : null);
    if (!texto) {
      r.recibir(tel, m.type === "audio" ? "[Mandó una nota de voz]" : "[Mandó algo que no es texto]");
      if (!c.humano) r.enviar(tel, m.type === "audio" ? "Todavía no puedo escuchar notas de voz. ¿Me lo escribes, por favor?" : "Solo puedo leer mensajes escritos. ¿Me lo escribes, por favor?");
      return;
    }
    r.recibir(tel, texto.slice(0, 2000));
    if (archivo) c.mensajes.at(-1).foto = archivo.id;
    if (c.humano) return;
    // Freno contra abuso: nadie hace 40 mensajes en 10 minutos para pedir de comer.
    const recientes = c.mensajes.filter((x) => x.de === "cliente" && Date.now() - x.hora < 600e3).length;
    if (recientes > LIMITE_10_MIN) { r.pasarAHumano(tel, "Está mandando demasiados mensajes seguidos"); return; }
    this.#programar(tel);
  }

  // ---------- Agente ----------
  // Espera un momento: la gente manda su pedido en varios mensajes cortos.
  #programar(tel) {
    const c = this.r.chat(tel);
    c.debe = c.turno; // hasta qué mensaje falta contestar
    clearTimeout(this.relojes.get(tel));
    this.relojes.set(tel, setTimeout(() => { this.relojes.delete(tel); this.#atender(tel); }, this.espera));
  }
  async #atender(tel) {
    const { r } = this, c = r.chat(tel);
    if (this.pensando.has(tel)) return; // al terminar vuelve a revisar
    if (c.humano) { c.debe = false; return; }
    this.pensando.add(tel);
    const hasta = c.debe;
    if (c.ultimoId) this.whatsapp.leyendo(c.ultimoId);
    try {
      const texto = await this.responder(r, tel, () => this.cambio());
      // Si mientras tanto escribió más o entró una persona, esa respuesta ya no sirve.
      if (texto && c.debe === hasta && !c.humano) r.enviar(tel, texto);
    } catch (e) {
      console.error("El agente falló:", e.status ?? "", e.message);
      if (this.conexion) { this.conexion.iaBien = false; this.revisar(); }
      if (!c.humano) r.pasarAHumano(tel, "El asistente no pudo contestar. Sigue tú la conversación.");
    } finally { this.pensando.delete(tel); }
    if (c.debe === hasta || c.humano) c.debe = false;
    else if (!this.relojes.has(tel)) this.#programar(tel);
    this.cambio();
  }

  // ---------- Conexión con Meta y Claude ----------
  // Se revisa al arrancar, cada hora, al abrir la pantalla y cuando lo piden desde ella.
  async revisar(origen = this.origen) {
    const cambia = origen !== this.origen;
    this.origen = origen;
    if (!this.conexion) return;
    if (this.revisando) { this.otraVez ||= cambia; return; }
    this.revisando = true; this.#pintar();
    try { do { this.otraVez = false; this.pasos = await this.conexion.revisar(this.origen); } while (this.otraVez); }
    catch (e) { console.error("No se pudo revisar la conexión:", e.message); } // revisar nunca debe tumbar el servidor
    finally { this.revisando = false; this.revisado = Date.now(); this.#pintar(); }
  }
  alAbrir(origen) { if (origen !== this.origen || Date.now() - this.revisado > 600e3) this.revisar(origen); }
  // Llegó un mensaje para un número que no es el configurado. 123456123 es el de los ejemplos de Meta.
  mensajeAjeno(id) { console.error("Mensaje para otro número:", id); if (id !== "123456123") { this.ajeno = id; this.#pintar(); } }
  #tarjetaConexion() {
    if (!this.conexion) return "";
    const { r: { estado }, origen, pasos = [] } = this, faltan = pasos.filter((p) => !p.bien), listos = pasos.filter((p) => p.bien);
    const estreno = !estado.vistos.length; // todavía nadie ha escrito
    if (!faltan.length && !estreno) return "";
    const liga = (ruta) => `<a href="${ruta}" target="_blank">${esc(origen + ruta)}</a>`;
    return `<h3>Conexión</h3><div class="o av">${faltan.map((p) => `<p><b>Falta: ${esc(p.titulo)}</b>\n${esc(p.texto)}</p>`).join("")}` +
      (estreno && this.ajeno ? `<p><b>Falta: corregir el número</b>\nLlegó un mensaje, pero para el número con identificador ${esc(this.ajeno)}. Ponlo en Railway > Variables, en WHATSAPP_PHONE_ID.</p>` : "") +
      (estreno && origen ? `<p><b>Falta: el primer mensaje</b>\nEscribe “hola” por WhatsApp ${this.conexion.numero ? `al ${esc(this.conexion.numero)}` : "en el chat donde te llegó el mensaje de ejemplo de Meta"}. Si no te contesta en un minuto, falta publicar la app en Meta. Ahí te pide estas dos direcciones:</p><p>Política de privacidad:\n${liga("/privacidad")}</p><p>Eliminación de datos:\n${liga("/borrar-datos")}</p>` : "") +
      (listos.length ? `<p class="dim">Ya quedó: ${esc(listos.map((p) => p.titulo + (p.texto ? ` (${p.texto})` : "")).join(", "))}.</p>` : "") +
      `<div class="bot">${this.revisando ? `<p class="dim">Revisando…</p>` : boton("revisar", "Revisar otra vez")}</div></div>`;
  }

  // ---------- Pantalla de cocina ----------
  vista() {
    const { r } = this, noLlegaron = [];
    for (const [tel, c] of [...Object.entries(r.estado.chats), ...Object.entries(r.estado.reparto)]) if (c.mensajes.some((m) => m.fallo && !m.enterado)) noLlegaron.push(tel);
    const motivo = (t) => MOTIVOS[this.#buzon(t).mensajes.findLast((m) => m.fallo && !m.enterado).codigo] ?? "No le llegó nuestro último mensaje. Llámale si tiene un pedido.";
    const sinReparto = !hayRepartidor(r, this.repartidores);
    const avisos = this.#tarjetaConexion() + (sinReparto ? `<h3>Falta el repartidor</h3><div class="o av"><p>Todavía no inicia turno. Pídele que mande “hola” por WhatsApp al número del restaurante; si no, no le llegan los pedidos.</p></div>` : "") +
      (noLlegaron.length ? "<h3>Mensajes sin entregar</h3>" + noLlegaron.map((t) => `<div class="o av"><b>${esc(r.estado.reparto[t] ? "Repartidor" : r.cliente(t).nombre ?? "")} ${esc(verTel(t))}</b><p>${esc(motivo(t))}</p><div class="bot">${boton("enterado", "Enterado", t)}</div></div>`).join("") : "");
    const v = htmlCocina(r, { avisos, foto: (m) => (m.foto ? `<img src="/cocina/foto/${encodeURIComponent(m.foto)}" alt="Foto que mandó el cliente" style="max-width:100%;border-radius:8px">` : "") });
    return { ...v, pendientes: [...v.pendientes, ...noLlegaron.map((t) => "n" + t)], agotados: r.estado.agotados, apertura: r.estado.apertura ?? "" };
  }
  #pintar() {
    if (!this.pantallas.size) return;
    const v = JSON.stringify(this.vista());
    for (const f of this.pantallas) f(v);
  }
  tieneFoto(id) { return Object.values(this.r.estado.chats).some((c) => c.mensajes.some((m) => m.foto === id)); }
  accion(a, x, texto) {
    if (a === "enterado") { for (const m of this.#buzon(x)?.mensajes ?? []) if (m.fallo) m.enterado = true; }
    else {
      if (!Object.hasOwn(ACCIONES_COCINA, a)) throw new Error("Acción desconocida.");
      if (["humano", "devolver", "perdonar", "olvidar"].includes(a) && !Object.hasOwn(this.r.estado.chats, x)) throw new Error("Esa conversación no existe.");
      if (a === "humano" && !(typeof texto === "string" && texto.trim())) throw new Error("Escribe la respuesta.");
      if (ACCIONES_COCINA[a](this.r, x, a === "humano" ? texto.trim().slice(0, 2000) : texto)) this.#programar(x);
    }
    this.cambio();
  }
}
const pendiente = (m) => m.de !== "cliente" && !m.wa && !m.fallo;
