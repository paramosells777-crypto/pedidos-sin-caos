// Lo único que habla con WhatsApp (Cloud API de Meta).
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

export function firmaValida(cuerpo, firma, secreto) {
  const buena = Buffer.from("sha256=" + createHmac("sha256", secreto).update(cuerpo).digest("hex"));
  const dada = Buffer.from(String(firma ?? ""));
  return buena.length === dada.length && timingSafeEqual(buena, dada);
}

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LIMITE_BOTONES = 1024, LIMITE_PIE = 1024, LIMITE_TEXTO = 4096;

export class WhatsApp {
  constructor({ token, telefonoId, base = "https://graph.facebook.com", version, pausa = 1000 }) {
    Object.assign(this, { token, telefonoId, raiz: `${base}/${version}`, pausa });
    this.subidas = new Map(); // archivo → id de la imagen en Meta
  }
  // Cualquier consulta a Meta. `token`: otro permiso en lugar del normal, o null para no mandar ninguno.
  async pedir(ruta, { token = this.token, headers, ...opciones } = {}) {
    for (let intento = 1; ; intento++) {
      let error;
      try {
        const x = await fetch(`${this.raiz}/${ruta}`, { ...opciones, headers: { ...headers, ...(token && { authorization: `Bearer ${token}` }) }, signal: AbortSignal.timeout(20000) });
        const datos = await x.json().catch(() => ({}));
        if (x.ok) return datos;
        error = Object.assign(new Error(datos.error?.message ?? `WhatsApp respondió ${x.status}`), { codigo: datos.error?.code, reintentar: x.status === 429 || x.status >= 500 });
      } catch (e) { error = Object.assign(e, { reintentar: true }); }
      if (!error.reintentar || intento === 3) throw error;
      await dormir(this.pausa * 4 ** (intento - 1));
    }
  }
  #json(cuerpo) {
    return this.pedir(`${this.telefonoId}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", ...cuerpo }) });
  }
  async #mandar(tel, cuerpo) {
    // Quien oculta su número no tiene teléfono sino una clave de WhatsApp, como "MX.1349…".
    const a = (to) => this.#json({ recipient_type: "individual", [/^\d+$/.test(to) ? "to" : "recipient"]: to, ...cuerpo });
    let x;
    try { x = await a(tel); }
    catch (e) {
      // México: los mensajes llegan de 521…, pero la lista de números de prueba suele tenerlo como 52….
      if (e.codigo !== 131030 || !/^521\d{10}$/.test(tel)) throw e;
      x = await a("52" + tel.slice(3));
    }
    return x.messages?.[0]?.id;
  }
  async #imagen(ruta) {
    const previa = this.subidas.get(ruta);
    if (previa && Date.now() - previa.hora < 20 * 864e5) return previa.id; // Meta las borra a los 30 días
    const f = new FormData();
    const type = ruta.endsWith(".png") ? "image/png" : "image/jpeg";
    f.set("messaging_product", "whatsapp"); f.set("type", type);
    f.set("file", new Blob([await readFile(ruta)], { type }), basename(ruta));
    const { id } = await this.pedir(`${this.telefonoId}/media`, { method: "POST", body: f });
    this.subidas.set(ruta, { id, hora: Date.now() });
    return id;
  }
  // mensaje: { texto, botones?: [[id, título]], imagenes?: [ruta], ubicacion?: true para pedir la suya }. Regresa el id del último envío.
  async enviar(tel, { texto, botones = [], imagenes = [], ubicacion }) {
    if (ubicacion) return this.#mandar(tel, { type: "interactive", interactive: { type: "location_request_message", body: { text: texto.slice(0, 1024) }, action: { name: "send_location" } } });
    if (imagenes.length) {
      const ids = await Promise.all(imagenes.map((x) => this.#imagen(x)));
      const pie = texto.length <= LIMITE_PIE;
      let ultimo;
      for (const [i, id] of ids.entries()) ultimo = await this.#mandar(tel, { type: "image", image: { id, ...(pie && i === ids.length - 1 && { caption: texto }) } });
      return pie ? ultimo : this.enviar(tel, { texto });
    }
    if (botones.length) {
      let cuerpo = texto;
      if (cuerpo.length > LIMITE_BOTONES) { await this.enviar(tel, { texto }); cuerpo = "¿Qué hacemos?"; }
      return this.#mandar(tel, { type: "interactive", interactive: { type: "button", body: { text: cuerpo }, action: { buttons: botones.slice(0, 3).map(([id, title]) => ({ type: "reply", reply: { id, title: title.slice(0, 20) } })) } } });
    }
    let ultimo;
    for (let i = 0; i < texto.length; i += LIMITE_TEXTO) ultimo = await this.#mandar(tel, { type: "text", text: { body: texto.slice(i, i + LIMITE_TEXTO), preview_url: false } });
    return ultimo;
  }
  // Marca como leído y muestra "escribiendo…". Es un detalle: si falla, no pasa nada.
  async leyendo(mensajeId) {
    await this.#json({ status: "read", message_id: mensajeId, typing_indicator: { type: "text" } }).catch(() => {});
  }
  async foto(id) {
    const { url, mime_type } = await this.pedir(encodeURIComponent(id));
    const x = await fetch(url, { headers: { authorization: `Bearer ${this.token}` }, signal: AbortSignal.timeout(20000) });
    if (!x.ok) throw new Error("No se pudo bajar la foto.");
    return { tipo: mime_type, datos: Buffer.from(await x.arrayBuffer()) };
  }
}
