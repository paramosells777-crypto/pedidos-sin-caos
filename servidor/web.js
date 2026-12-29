// Puertas de entrada: avisos de Meta y pantalla de cocina.
import { createServer } from "node:http";
import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { firmaValida } from "./whatsapp.js";
import { privacidad } from "./privacidad.js";
import { esc } from "../nucleo/vista-cocina.js";

const RAIZ = new URL("../", import.meta.url);
const PUBLICOS = { "/estilos.css": "text/css", "/nucleo/tableta.js": "text/javascript", "/servidor/cocina.js": "text/javascript", ...Object.fromEntries(["caladea", "caladea-negrita", "crimson-text", "gleis"].map((f) => [`/letras/${f}.woff2`, "font/woff2"])) };
const iguales = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const DIAS = 30;

async function leer(q, max = 1_000_000) {
  const partes = []; let n = 0;
  for await (const p of q) { n += p.length; if (n > max) throw Object.assign(new Error("Demasiado grande"), { estado: 413 }); partes.push(p); }
  return Buffer.concat(partes);
}

// `locales`: Map de id de teléfono de WhatsApp → Local. La pantalla atiende a `local`.
export function crearWeb({ locales, local, secreto, verificacion, clave, segura = true }) {
  const firmar = (v) => `${v}.${createHmac("sha256", secreto).update(`cocina:${clave}:${v}`).digest("base64url")}`;
  const dentro = (q) => {
    const c = /(?:^|;\s*)cocina=([^;]+)/.exec(q.headers.cookie ?? "")?.[1] ?? "", v = c.split(".")[0];
    return Number(v) > Date.now() && iguales(c, firmar(v));
  };
  // Dirección pública, tomada de quien ya entró con la clave.
  const origen = (q) => (/^[a-z0-9.-]+(:\d+)?$/i.test(q.headers.host ?? "") ? "https://" + q.headers.host : undefined);
  let fallos = [];

  async function atender(q, s) {
    const url = new URL(q.url, "http://x"), ruta = url.pathname;
    const responder = (estado, cuerpo = "", tipo = "text/plain; charset=utf-8", extra = {}) => { s.writeHead(estado, { "content-type": tipo, "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra }); s.end(cuerpo); };
    const html = (estado, cuerpo) => responder(estado, cuerpo, "text/html; charset=utf-8", { "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'", "referrer-policy": "no-referrer" });
    const pagina = async (archivo, estado = 200) => html(estado, (await readFile(new URL(archivo, RAIZ), "utf8")).replaceAll("{{nombre}}", esc(local.config.nombre)));

    if (ruta === "/salud") return responder(200, JSON.stringify(local.salud()), "application/json");
    if (ruta === "/webhook" && q.method === "GET") {
      const p = url.searchParams, ok = p.get("hub.mode") === "subscribe" && iguales(p.get("hub.verify_token"), verificacion);
      return ok ? responder(200, p.get("hub.challenge") ?? "") : responder(403);
    }
    if (ruta === "/webhook" && q.method === "POST") {
      const cuerpo = await leer(q, 5_000_000);
      local.cuentas["avisos de Meta"] = (local.cuentas["avisos de Meta"] ?? 0) + 1;
      if (!firmaValida(cuerpo, q.headers["x-hub-signature-256"], secreto)) { local.anotar("firma mala", "Llegó un aviso con firma incorrecta: revisa WHATSAPP_APP_SECRET"); return responder(401); }
      for (const e of JSON.parse(cuerpo).entry ?? []) for (const c of e.changes ?? [])
        if (c.field !== "messages") local.anotar(`aviso ${c.field}`, `Meta mandó un aviso de tipo “${c.field}”`);
        else {
          const id = c.value?.metadata?.phone_number_id, suyo = locales.get(id);
          if (suyo) suyo.entrar(c.value); else if (c.value?.messages) local.mensajeAjeno(id);
        }
      return responder(200);
    }
    if (ruta === "/privacidad" || ruta === "/borrar-datos") return html(200, privacidad(local.config));
    if (ruta === "/logo.svg") return responder(200, await readFile(new URL(local.config.logo, RAIZ)), "image/svg+xml", { "cache-control": "public, max-age=86400" });
    if (PUBLICOS[ruta] && q.method === "GET") return responder(200, await readFile(new URL("." + ruta, RAIZ)), PUBLICOS[ruta] + (ruta.endsWith(".woff2") ? "" : "; charset=utf-8"), ruta.startsWith("/letras/") ? { "cache-control": "public, max-age=86400" } : {});

    if (ruta === "/entrar" && q.method === "POST") {
      fallos = fallos.filter((t) => Date.now() - t < 600e3);
      if (fallos.length >= 10) return responder(429, "Demasiados intentos. Espera 10 minutos.");
      if (!iguales(new URLSearchParams(String(await leer(q, 2000))).get("clave")?.trim() ?? "", clave)) { fallos.push(Date.now()); return pagina("servidor/entrar.html", 401); }
      return responder(303, "", undefined, { location: "/cocina", "set-cookie": `cocina=${firmar(Date.now() + DIAS * 864e5)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${DIAS * 86400}${segura ? "; Secure" : ""}` });
    }
    if (ruta === "/") return responder(302, "", undefined, { location: "/cocina" });
    if (ruta !== "/cocina" && !ruta.startsWith("/cocina/")) return responder(404);
    if (!dentro(q)) return ruta === "/cocina" ? pagina("servidor/entrar.html") : responder(401, "Vuelve a entrar.");

    if (ruta === "/cocina") return pagina("servidor/cocina.html");
    if (ruta === "/cocina/datos") return responder(200, JSON.stringify({ nombre: local.config.nombre, minutosAlerta: local.config.minutosAlerta, productos: [...local.r.productos.values()].map((p) => [p.id, p.nombre]) }), "application/json");
    if (ruta === "/cocina/vivo") {
      s.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" });
      const mandar = (v) => s.write(`data: ${v}\n\n`);
      mandar(JSON.stringify(local.vista()));
      local.pantallas.add(mandar);
      local.alAbrir(origen(q));
      const latido = setInterval(() => s.write("event: latido\ndata: 1\n\n"), 15000);
      s.on("close", () => { clearInterval(latido); local.pantallas.delete(mandar); });
      return;
    }
    if (ruta === "/cocina/accion" && q.method === "POST") {
      if (!q.headers["content-type"]?.startsWith("application/json")) return responder(415);
      const { a, x, texto } = JSON.parse(await leer(q, 20000));
      if (a === "revisar") { local.revisar(origen(q)); return responder(200, "ok"); }
      try { local.accion(String(a), String(x), texto); return responder(200, "ok"); }
      catch (e) { return responder(409, e.message); }
    }
    const foto = /^\/cocina\/foto\/([\w.-]+)$/.exec(ruta)?.[1];
    if (foto && local.tieneFoto(foto)) {
      const f = await local.whatsapp.foto(foto);
      if (!/^image\/(jpeg|png|webp)$/.test(f.tipo)) return responder(415);
      return responder(200, f.datos, f.tipo, { "cache-control": "private, max-age=3600" });
    }
    return responder(404);
  }
  return createServer((q, s) => atender(q, s).catch((e) => {
    if (!e.estado) local.cuentas["errores internos"] = (local.cuentas["errores internos"] ?? 0) + 1;
    if (!e.estado) console.error("Error atendiendo", q.method, q.url?.split("?")[0], e.message);
    if (!s.headersSent) { s.writeHead(e.estado ?? 500); s.end(); } else s.destroy();
  }));
}
