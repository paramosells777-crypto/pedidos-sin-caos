// Arranque: node servidor/iniciar.js (lee las claves de .env o del panel del hosting).
import { resolve } from "node:path";
import { Almacen } from "./almacen.js";
import { WhatsApp } from "./whatsapp.js";
import { crearAgente } from "./claude.js";
import { Conexion } from "./conexion.js";
import { Restaurante } from "../nucleo/pedidos.js";
import { Local } from "./local.js";
import { crearWeb } from "./web.js";

// Al pegar claves se cuelan espacios, saltos de línea o comillas.
const e = Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, v.trim().replace(/^(["'])(.*)\1$/, "$2")])), faltan = ["RESTAURANTE", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_API_VERSION", "ANTHROPIC_API_KEY", "COCINA_CLAVE", "REPARTIDORES"].filter((k) => !e[k]);
const alto = (t) => { console.error(t); process.exit(1); };
if (faltan.length) alto("Faltan datos en .env: " + faltan.join(", "));
if (e.COCINA_CLAVE.length < 8) alto("COCINA_CLAVE debe tener al menos 8 caracteres.");
if (!/^[a-z0-9-]+$/.test(e.RESTAURANTE)) alto("RESTAURANTE debe ser el nombre del archivo en la carpeta restaurantes, sin .js");

const { default: config } = await import(`../restaurantes/${e.RESTAURANTE}.js`);
const carpeta = resolve(e.CARPETA_DATOS || "datos");
const whatsapp = new WhatsApp({ token: e.WHATSAPP_TOKEN, telefonoId: e.WHATSAPP_PHONE_ID, version: "v" + e.WHATSAPP_API_VERSION.replace(/[^\d.]/g, "") });
const responder = crearAgente({ clave: e.ANTHROPIC_API_KEY });
const probarIA = async () => { const r = new Restaurante(config); r.recibir("prueba", "hola"); await responder(r, "prueba"); };
const local = new Local({
  config, whatsapp, responder,
  almacen: new Almacen(carpeta, config.id),
  // Sin https no hay dirección pública que darle a Meta.
  conexion: e.SIN_HTTPS === "1" ? undefined : new Conexion({ whatsapp, secreto: e.WHATSAPP_APP_SECRET, verificacion: e.WHATSAPP_VERIFY_TOKEN, cuenta: e.WHATSAPP_WABA_ID, carpeta, almacen: new Almacen(carpeta, config.id + ".permiso"), probarIA }),
  repartidores: e.REPARTIDORES.split(",").map((x) => x.trim()).filter(Boolean),
});
const web = crearWeb({ locales: new Map([[e.WHATSAPP_PHONE_ID, local]]), local, secreto: e.WHATSAPP_APP_SECRET, verificacion: e.WHATSAPP_VERIFY_TOKEN, clave: e.COCINA_CLAVE, segura: e.SIN_HTTPS !== "1" });
local.arrancar();
web.listen(Number(e.PORT) || 3000, () => console.log(`${config.nombre} listo en el puerto ${Number(e.PORT) || 3000}`));
