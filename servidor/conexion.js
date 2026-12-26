// Conecta el servidor con la app de Meta sin pasar por su panel y dice, en palabras sencillas, qué falta.
import { createHash } from "node:crypto";
import { statSync } from "node:fs";

const OBJETO = "whatsapp_business_account", DIA = 864e5;
const PERMISOS = ["whatsapp_business_messaging", "whatsapp_business_management"];
const huella = (t) => createHash("sha256").update(t).digest("hex");
const fecha = (ms) => new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "long" }).format(ms);
const OTRO_TOKEN = "Genera otro token en Meta, donde sacaste el primero, y cámbialo en Railway > Variables, en WHATSAPP_TOKEN.";
const falla = (texto) => { throw new Error(texto); };
// Agrega una explicación a lo que contestó Meta. Los cortes de red pasan tal cual.
const explicar = (texto) => (e) => { throw e.codigo ? new Error(`${texto} (Meta respondió: ${e.message})`) : e; };

export class Conexion {
  // cuenta: id de la cuenta de WhatsApp Business; si no se da, se busca. almacen: archivo aparte para el permiso renovado.
  // probarIA: una conversación de prueba con Claude.
  constructor({ whatsapp, secreto, verificacion, cuenta, carpeta, almacen, probarIA }) {
    Object.assign(this, { whatsapp, secreto, verificacion, cuenta, carpeta, almacen, probarIA, original: whatsapp.token, iaBien: false });
    const g = almacen.leer();
    if (g?.de === huella(this.original)) whatsapp.token = g.token; // si en el hosting pusieron otro permiso, vale el nuevo
  }

  // Regresa [{ titulo, bien, texto }]. `origen`: dirección pública del servidor, cuando ya se conoce.
  async revisar(origen) {
    const paso = async (titulo, hacer) => {
      try { return { titulo, bien: true, texto: (await hacer()) ?? "" }; }
      catch (e) { console.error(`Conexión, ${titulo}: ${e.message}`); return { titulo, bien: false, texto: e.reintentar && !e.codigo ? "Meta no contestó. Prueba otra vez en un minuto." : e.message }; }
    };
    const aparte = [paso("Asistente de Claude", () => this.#claude()), paso("Disco para guardar los pedidos", async () => this.#disco())];
    const meta = [await paso("Permiso de WhatsApp", () => this.#permiso())];
    if (meta[0].bien) {
      const clave = await paso("Clave secreta de la app", () => this.#clave());
      meta.push(await paso("Número de WhatsApp", () => this.#numero()), clave);
      if (clave.bien) {
        meta.push(await paso("Vigencia del permiso", () => this.#vigencia()));
        if (origen) meta.push(await paso("Entrada de mensajes", () => this.#entrada(origen + "/webhook")));
      }
    }
    if (meta[0].bien) this.detalle = await this.#detalle();
    return [...(await Promise.all(aparte)), ...meta];
  }

  // Cómo tiene Meta configurado el número, para diagnosticar desde /salud. Sin claves ni identificadores.
  async #detalle() {
    const w = this.whatsapp, ver = (hacer) => hacer().catch((e) => "no se pudo ver: " + String(e.message).slice(0, 160));
    const campo = (f) => ver(async () => (await w.pedir(`${w.telefonoId}?fields=${f}`))[f] ?? null);
    const [estado, modo, salud, avisos, app, enlaces] = await Promise.all([campo("status"), campo("account_mode"), campo("health_status"), campo("webhook_configuration"),
      ver(async () => (await w.pedir(`${this.app}/subscriptions`, { token: `${this.app}|${this.secreto}` })).data.map((x) => ({ objeto: x.object, activo: x.active, direccion: x.callback_url, campos: x.fields?.map((f) => `${f.name} ${f.version ?? ""}`.trim()) }))),
      ver(async () => (await w.pedir(`${await this.#cuenta()}/subscribed_apps`)).data.map((x) => ({ nuestra: String(x.whatsapp_business_api_data?.id) === this.app, desvio: x.override_callback_uri ?? null })))]);
    return { estado, modo, avisos, app, enlaces, salud: salud?.entities ? { general: salud.can_send_message, partes: salud.entities.map((x) => ({ parte: x.entity_type, puede: x.can_send_message, errores: x.errors?.map((y) => `${y.error_code}: ${y.error_description}`), nota: x.additional_info })) } : salud };
  }

  async #claude() {
    if (this.iaBien) return;
    await this.probarIA().catch((e) => falla(e.status === 401 ? "La clave no es válida. Crea otra en Claude y cámbiala en Railway > Variables, en ANTHROPIC_API_KEY."
      : /credit balance/i.test(e.message) ? "No hay saldo en tu cuenta de Claude." : `No pudo contestar: ${e.message}`));
    this.iaBien = true;
  }
  #disco() {
    if (statSync(this.carpeta).dev === statSync("/").dev) falla(`Sin él, los pedidos se borran cada vez que el servidor se actualiza. En Railway agrega un Volume a este servicio con la ruta ${this.carpeta}`);
  }
  async #permiso() {
    const w = this.whatsapp;
    this.datos = null;
    for (const token of new Set([w.token, this.original])) {
      const x = await w.pedir(`debug_token?${new URLSearchParams({ input_token: token })}`, { token }).catch((e) => { if (e.codigo !== 190) throw e; });
      if (x?.data?.is_valid) { w.token = token; this.datos = x.data; break; }
    }
    if (!this.datos) falla("Venció o no es válido. " + OTRO_TOKEN);
    const sin = PERMISOS.filter((p) => !this.datos.scopes?.includes(p));
    if (sin.length) falla(`Al token le falta ${sin.join(" y ")}. ${OTRO_TOKEN}`);
    this.app = String(this.datos.app_id);
  }
  async #numero() {
    const x = await this.whatsapp.pedir(`${this.whatsapp.telefonoId}?fields=display_phone_number`)
      .catch(explicar("WHATSAPP_PHONE_ID no es correcto. Es el “Identificador de número de teléfono” que muestra Meta, no el número."));
    return (this.numero = x.display_phone_number);
  }
  // Con la clave secreta se puede ver a dónde manda Meta los mensajes de la app.
  async #clave() {
    const { data } = await this.whatsapp.pedir(`${this.app}/subscriptions`, { token: `${this.app}|${this.secreto}` })
      .catch(explicar("No corresponde a tu app. Cópiala otra vez de Meta (Configuración de la app > Básica) y cámbiala en Railway > Variables, en WHATSAPP_APP_SECRET."));
    this.general = data.find((x) => x.object === OBJETO && x.active && x.fields?.some((f) => f.name === "messages"))?.callback_url;
  }
  // El token de prueba dura 24 horas. Mientras siga vigente, Meta lo cambia por uno de unos 60 días.
  async #vigencia() {
    const w = this.whatsapp;
    let vence = this.datos.expires_at * 1000;
    if (!vence) return "no vence";
    if (vence - Date.now() < 10 * DIA) {
      const { access_token: token, expires_in: segundos } = await w.pedir(`oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: this.app, client_secret: this.secreto, fb_exchange_token: w.token })}`, { token: null })
        .catch(explicar(`Vence el ${fecha(vence)} y no se pudo renovar solo. ${OTRO_TOKEN}`));
      w.token = token;
      this.almacen.guardar({ de: huella(this.original), token });
      if (!segundos) return "renovado";
      vence = Date.now() + segundos * 1000;
      if (segundos * 1000 < 3 * DIA) falla(`Vence el ${fecha(vence)} y Meta ya no lo alarga. ${OTRO_TOKEN}`);
    }
    return `vence el ${fecha(vence)}`;
  }
  // Le dice a Meta a dónde mandar los mensajes. Si la app ya le avisa a otro servidor (otro restaurante), solo desvía los de esta cuenta.
  async #entrada(url) {
    const w = this.whatsapp, verify_token = this.verificacion;
    const mandar = (ruta, datos, token) => w.pedir(ruta, { method: "POST", body: new URLSearchParams(datos), ...(token && { token }) })
      .catch(explicar(`Meta no aceptó la dirección ${url}`));
    if (!this.general) {
      await mandar(`${this.app}/subscriptions`, { object: OBJETO, callback_url: url, verify_token, fields: "messages", include_values: "true" }, `${this.app}|${this.secreto}`);
      this.general = url;
    }
    const ruta = `${await this.#cuenta()}/subscribed_apps`;
    const enlace = (await w.pedir(ruta)).data.find((x) => String(x.whatsapp_business_api_data?.id) === this.app);
    if (!enlace) await mandar(ruta, {});
    if ((enlace?.override_callback_uri ?? this.general) !== url) await mandar(ruta, { override_callback_uri: url, verify_token });
  }
  // Cuenta de WhatsApp Business de nuestro número. Si el número no está en ella, los mensajes no llegarían: se dice cuáles hay.
  async #cuenta() {
    const dada = this.cuenta, ids = dada ? [dada] : new Set((this.datos.granular_scopes ?? []).filter((x) => PERMISOS.includes(x.scope)).flatMap((x) => x.target_ids ?? []));
    const hay = [];
    for (const id of ids) {
      const { data } = await this.whatsapp.pedir(`${id}/phone_numbers?fields=id,display_phone_number`).catch((e) => { if (!e.codigo) throw e; return { data: [] }; });
      const nuestro = data.find((n) => n.id === this.whatsapp.telefonoId);
      if (nuestro) { this.numero ||= nuestro.display_phone_number; return (this.cuenta = id); }
      hay.push(...data);
    }
    if (hay.length) falla(`WHATSAPP_PHONE_ID no es de tu cuenta de WhatsApp. En Railway > Variables cámbialo por ${hay.map((n) => `${n.id}${n.display_phone_number ? ` (el del ${n.display_phone_number})` : ""}`).join(" o por ")}.`);
    if (dada) return dada; // Meta no enseñó sus números, pero la cuenta la puso una persona
    falla("No encontré la cuenta de WhatsApp Business de este número. En Railway > Variables agrega WHATSAPP_WABA_ID con el “Identificador de la cuenta de WhatsApp Business” que muestra Meta junto al del número.");
  }
}
