// Arranque: node servidor/iniciar.js (lee las claves de .env o del panel del hosting).
import { Almacen } from "./almacen.js";
import { WhatsApp } from "./whatsapp.js";
import { crearAgente } from "./claude.js";
import { Local } from "./local.js";
import { crearWeb } from "./web.js";

const e = process.env, faltan = ["RESTAURANTE", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_API_VERSION", "ANTHROPIC_API_KEY", "COCINA_CLAVE", "REPARTIDORES"].filter((k) => !e[k]);
const alto = (t) => { console.error(t); process.exit(1); };
if (faltan.length) alto("Faltan datos en .env: " + faltan.join(", "));
if (e.COCINA_CLAVE.length < 8) alto("COCINA_CLAVE debe tener al menos 8 caracteres.");
if (!/^[a-z0-9-]+$/.test(e.RESTAURANTE)) alto("RESTAURANTE debe ser el nombre del archivo en la carpeta restaurantes, sin .js");

const { default: config } = await import(`../restaurantes/${e.RESTAURANTE}.js`);
const local = new Local({
  config,
  almacen: new Almacen(e.CARPETA_DATOS || "datos", config.id),
  whatsapp: new WhatsApp({ token: e.WHATSAPP_TOKEN, telefonoId: e.WHATSAPP_PHONE_ID, version: e.WHATSAPP_API_VERSION }),
  responder: crearAgente(),
  repartidores: e.REPARTIDORES.split(",").map((x) => x.trim()).filter(Boolean),
});
const web = crearWeb({ locales: new Map([[e.WHATSAPP_PHONE_ID, local]]), local, secreto: e.WHATSAPP_APP_SECRET, verificacion: e.WHATSAPP_VERIFY_TOKEN, clave: e.COCINA_CLAVE, segura: e.SIN_HTTPS !== "1" });
local.arrancar();
web.listen(Number(e.PORT) || 3000, () => console.log(`${config.nombre} listo en el puerto ${Number(e.PORT) || 3000}`));
