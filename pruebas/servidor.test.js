// Servidor completo contra un Meta y un Claude simulados.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import config from "./menu-prueba.js";
import { Almacen } from "../servidor/almacen.js";
import { WhatsApp } from "../servidor/whatsapp.js";
import { crearAgente } from "../servidor/claude.js";
import { Local } from "../servidor/local.js";
import { crearWeb } from "../servidor/web.js";
import { Conexion } from "../servidor/conexion.js";

const SECRETO = "secreto", CLAVE = "cocina-123", ANA = "5214770000001", REPA = "5214779999999";
const limpiar = [];
after(() => limpiar.forEach((f) => f()));
const escuchar = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => { limpiar.push(() => { s.closeAllConnections(); s.close(); }); ok(`http://127.0.0.1:${s.address().port}`); }));
const cuerpo = async (q) => { const p = []; for await (const x of q) p.push(x); return Buffer.concat(p); };
const hasta = async (f, que = "condición") => { for (let i = 0; i < 300; i++) { const x = f(); if (x) return x; await new Promise((ok) => setTimeout(ok, 10)); } throw new Error("No pasó: " + que); };

// La parte de Meta que administra la app. `tokens`: cuánto le queda a cada permiso, en ms; 0 no vence.
function appDeMeta(inicio = {}) {
  const app = { tokens: { token: 864e5 }, secreto: SECRETO, general: null, desvio: null, enlazada: false, cuentas: { 70: ["222"], 71: ["111"] }, cambios: [], ...inicio };
  app.atender = async (q, c) => {
    const url = new URL(q.url, "http://x"), ruta = url.pathname.slice(4), p = url.searchParams, aut = q.headers.authorization?.slice(7), d = new URLSearchParams(String(c)), crear = q.method === "POST";
    const mal = (code, message) => [400, { error: { code, message } }], bien = (x) => [200, x];
    if (crear && !/^111\//.test(ruta)) app.cambios.push(ruta);
    if (ruta === "debug_token") {
      assert.equal(p.get("input_token"), aut);
      if (!(aut in app.tokens)) return mal(190, "Session has expired");
      return bien({ data: { app_id: "9", is_valid: true, expires_at: app.tokens[aut] && Math.floor((Date.now() + app.tokens[aut]) / 1000), scopes: ["whatsapp_business_management", "whatsapp_business_messaging"], granular_scopes: [{ scope: "whatsapp_business_management", target_ids: Object.keys(app.cuentas) }] } });
    }
    if (ruta === "oauth/access_token") {
      assert.equal(aut, undefined); assert.deepEqual([p.get("grant_type"), p.get("client_id"), p.get("client_secret")], ["fb_exchange_token", "9", app.secreto]); assert.ok(p.get("fb_exchange_token") in app.tokens);
      app.cambios.push(ruta); app.tokens.largo = 60 * 864e5; return bien({ access_token: "largo", token_type: "bearer", expires_in: 60 * 86400 });
    }
    if (ruta === "9/subscriptions") {
      if (aut !== "9|" + app.secreto) return mal(190, "Invalid OAuth access token signature.");
      if (!crear) return bien({ data: app.general ? [{ object: "whatsapp_business_account", callback_url: app.general, active: true, fields: [{ name: "messages", version: "v1" }] }] : [] });
      assert.equal(d.get("object"), "whatsapp_business_account"); assert.equal(d.get("fields"), "messages");
      // Meta abre la dirección antes de aceptarla.
      if (!d.get("callback_url").startsWith("https://127.0.0.1")) return mal(2200, "Callback verification failed");
      const eco = await fetch(`${d.get("callback_url").replace("https", "http")}?${new URLSearchParams({ "hub.mode": "subscribe", "hub.challenge": "55", "hub.verify_token": d.get("verify_token") })}`);
      if ((await eco.text()) !== "55") return mal(2200, "Callback verification failed");
      app.general = d.get("callback_url"); return bien({ success: true });
    }
    if (!(aut in app.tokens)) return mal(190, "Session has expired");
    if (ruta === "111") return bien({ id: "111", display_phone_number: "+1 555 010 0000" });
    const [cuenta, que] = ruta.split("/");
    if (que === "phone_numbers") return app.cuentas[cuenta] ? bien({ data: app.cuentas[cuenta].map((id) => ({ id })) }) : mal(100, "Unsupported get request");
    if (que === "subscribed_apps") {
      if (!crear) return bien({ data: app.enlazada ? [{ whatsapp_business_api_data: { id: "9", name: "Pedidos" }, ...(app.desvio && { override_callback_uri: app.desvio }) }] : [] });
      const otra = d.get("override_callback_uri");
      if (otra && !app.enlazada) return mal(100, "App must be subscribed first");
      app.enlazada = cuenta; app.desvio = otra; return bien({ success: true });
    }
  };
  return app;
}

async function montar({ guion = () => ({ texto: "Hola" }), carpeta, meta = () => null, app, disco = "/dev", probarIA = async () => {}, repartidores = ["52 477 999 9999"] } = {}) {
  const enviados = [], pedidosClaude = [];
  let n = 0;
  const graph = await escuchar(createServer(async (q, s) => {
    const c = await cuerpo(q), json = (e, x) => { s.writeHead(e, { "content-type": "application/json" }); s.end(JSON.stringify(x)); };
    const x = await app?.atender(q, c); if (x) return json(...x);
    if (!app) assert.equal(q.headers.authorization, "Bearer token");
    if (q.url.endsWith("/media")) return json(200, { id: "img" + ++n });
    const m = JSON.parse(c);
    if (m.status) return json(200, { success: true });
    const falla = meta(m, enviados); if (falla) return json(...falla);
    enviados.push(m); json(200, { messages: [{ id: "wamid." + ++n }] });
  }));
  const claude = await escuchar(createServer(async (q, s) => {
    const b = JSON.parse(await cuerpo(q)); pedidosClaude.push(b);
    const x = await guion(b, pedidosClaude.length);
    if (x.estado) { s.writeHead(x.estado, { "content-type": "application/json", "x-should-retry": "false" }); return s.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "falla" } })); }
    s.writeHead(200, { "content-type": "application/json" });
    s.end(JSON.stringify({ id: "msg" + ++n, type: "message", role: "assistant", model: b.model, usage: { input_tokens: 1, output_tokens: 1 },
      stop_reason: x.usar ? "tool_use" : "end_turn", content: x.usar ? x.usar.map(([name, input]) => ({ type: "tool_use", id: "toolu_" + ++n, name, input })) : [{ type: "text", text: x.texto }] }));
  }));
  if (!carpeta) { carpeta = mkdtempSync(join(tmpdir(), "pedidos-")); limpiar.push(() => rmSync(carpeta, { recursive: true, force: true })); }
  const whatsapp = new WhatsApp({ token: "token", telefonoId: "111", base: graph, version: "v1", pausa: 1 });
  const conexion = app && new Conexion({ whatsapp, secreto: SECRETO, verificacion: "verifica", carpeta: disco, almacen: new Almacen(carpeta, "permiso"), probarIA });
  const local = new Local({ config, almacen: new Almacen(carpeta, config.id), whatsapp, conexion,
    responder: crearAgente({ cliente: new Anthropic({ apiKey: "x", baseURL: claude, maxRetries: 0 }) }), repartidores, espera: 20, ahora: () => new Date("2026-01-05T10:00:00-06:00") });
  const web = await escuchar(crearWeb({ locales: new Map([["111", local]]), local, secreto: SECRETO, verificacion: "verifica", clave: CLAVE, segura: false }));
  local.arrancar();
  const avisar = (value, firma) => { const b = JSON.stringify({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "111" }, ...value } }] }] });
    return fetch(web + "/webhook", { method: "POST", body: b, headers: { "x-hub-signature-256": firma ?? "sha256=" + createHmac("sha256", SECRETO).update(b).digest("hex") } }).then((x) => x.status); };
  const texto = (from, body, id = "in" + ++n) => avisar({ messages: [{ id, from, type: "text", text: { body } }] });
  const tocar = (from, id, title = "x") => avisar({ messages: [{ id: "in" + ++n, from, type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } }] });
  const a = (tel) => enviados.filter((m) => (m.to ?? m.recipient) === tel);
  const textoDe = (m) => m.text?.body ?? m.interactive?.body.text ?? m.image?.caption ?? "";
  const botones = (tel) => a(tel).flatMap((m) => m.interactive?.action.buttons?.map((b) => b.reply) ?? []);
  const espera = (tel, re) => hasta(() => a(tel).find((m) => re.test(textoDe(m))), `${tel} recibe ${re}`);
  return { local, web, carpeta, enviados, pedidosClaude, avisar, texto, tocar, a, botones, espera, textoDe };
}
const PEDIDO = [["agregar_productos", { productos: [{ id: "chil-huevo", cantidad: 1, opciones: ["salsa verde", "huevo estrellado"] }, { id: "cafe", cantidad: 2, opciones: ["de olla"] }] }], ["guardar_datos", { nombre: "Ana", punto: "Puerta 48", paga_con: 200 }]];
const ordenar = (b) => { const u = b.messages.at(-1).content; if (Array.isArray(u)) return u.some((x) => /falta":\[\]/.test(JSON.stringify(x.content).replace(/\\/g, ""))) ? { usar: [["enviar_resumen", {}]] } : { texto: "OK" }; return { usar: PEDIDO }; };

test("Meta: verificación, firma y mensajes repetidos", async () => {
  const s = await montar();
  assert.equal(await (await fetch(s.web + "/webhook?hub.mode=subscribe&hub.verify_token=verifica&hub.challenge=77")).text(), "77");
  assert.equal((await fetch(s.web + "/webhook?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=77")).status, 403);
  assert.equal(await s.avisar({ messages: [] }, "sha256=00"), 401);
  assert.equal(await s.texto(ANA, "hola", "igual"), 200);
  assert.equal(await s.texto(ANA, "hola", "igual"), 200);
  await s.espera(ANA, /^Hola$/);
  assert.equal(s.local.r.chat(ANA).turno, 1); assert.equal(s.pedidosClaude.length, 1);
  const q = s.pedidosClaude[0];
  assert.equal(q.messages.at(-1).role, "system"); assert.equal(q.model, "claude-haiku-5-5"); assert.ok(q.tools.every((t) => t.input_schema && !t.execute));
});

test("pedido completo: cliente, cocina, repartidor", async () => {
  const s = await montar({ guion: ordenar });
  await s.texto(ANA, "unos chilakiles verdes con uevo estreyado"); await s.texto(ANA, "y 2 cafes de oya, soy Ana, en la 48, con 200");
  await s.espera(ANA, /Total: \$140/);
  assert.equal(s.pedidosClaude.filter((b) => !Array.isArray(b.messages.at(-1).content)).length, 1, "junta los mensajes seguidos");
  const [confirmar] = s.botones(ANA); assert.equal(confirmar.title, "Confirmar");
  await s.tocar(ANA, confirmar.id); await s.espera(ANA, /Recibí tu pedido P-101/);

  const entrar = (clave) => fetch(s.web + "/entrar", { method: "POST", body: new URLSearchParams({ clave }), redirect: "manual" });
  assert.equal((await entrar("mala")).status, 401);
  assert.equal((await fetch(s.web + "/cocina/vivo")).status, 401);
  const cookie = (await entrar(CLAVE)).headers.get("set-cookie").split(";")[0];
  const accion = (a, x, texto) => fetch(s.web + "/cocina/accion", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ a, x, texto }) }).then((q) => q.status);
  assert.equal(await accion("listo", "P-101"), 409, "no se salta pasos");
  assert.equal(await accion("constructor", "P-101"), 409);
  assert.match(s.local.vista().html, /Falta el repartidor/);
  assert.equal(await accion("aceptar", "P-101"), 200); await s.espera(ANA, /Cocina aceptó/);
  assert.equal(await accion("listo", "P-101"), 200);
  assert.equal(s.a("524779999999").length, 0, "sin turno iniciado no se le puede escribir");

  const R = "524779999999", boton = (re) => hasta(() => s.botones(R).findLast((b) => re.test(b.id)), String(re));
  await s.texto(REPA, "hola"); await s.espera(R, /Cobrar \$140, cambio \$60/);
  const salir = await boton(/^salir/); assert.equal(salir.id, "salir|Puerta 48|P-101");
  await s.tocar(REPA, salir.id); await s.espera(ANA, /ya salió/);
  await s.tocar(REPA, salir.id); await s.espera(R, /ya salieron/);
  await s.tocar(REPA, (await boton(/^yacasi/)).id); await s.espera(ANA, /Ve saliendo.*\$140/);
  await s.tocar(REPA, (await boton(/^nosale/)).id); await s.espera(ANA, /no te encuentra/); await boton(/^norecogido/);
  await s.tocar(REPA, (await boton(/^entregado/)).id); await s.espera(ANA, /Buen provecho/);
  assert.equal(s.local.r.estado.pedidos[0].estado, "entregado");
  for (const m of s.enviados) if (m.interactive) { assert.ok(m.interactive.body.text.length <= 1024); for (const b of m.interactive.action.buttons) assert.ok(b.reply.title.length <= 20 && b.reply.id.length <= 256); }
});

test("solo salen los pedidos que lleva el repartidor", async () => {
  const s = await montar({ guion: ordenar }), R = "524779999999";
  await s.texto(REPA, "hola");
  for (const t of [ANA, "5214770000002"]) { await s.texto(t, "x"); await s.espera(t, /Total/); await s.tocar(t, s.botones(t)[0].id); }
  await hasta(() => s.local.r.estado.folio === 102);
  for (const f of ["P-101", "P-102"]) s.local.accion("aceptar", f);
  s.local.accion("listo", "P-101"); const uno = await hasta(() => s.botones(R)[0]);
  s.local.accion("listo", "P-102"); await s.espera(R, /2 pedidos listos/);
  await s.tocar(REPA, uno.id);
  assert.deepEqual(s.local.r.estado.pedidos.map((p) => p.estado), ["en_camino", "listo"]);
});

test("pedido a domicilio: pide la ubicación, cocina lo ve y el repartidor recibe el mapa", async () => {
  const s = await montar({ guion: (b) => {
    const u = b.messages.at(-1).content, t = JSON.stringify(b.messages);
    if (Array.isArray(u)) return { usar: [[/falta\W+\[\]/.test(JSON.stringify(u)) ? "enviar_resumen" : "pedir_ubicacion", {}]] };
    return /Compartió su ubicación/.test(t) ? { usar: [["enviar_resumen", {}]] } : { usar: [PEDIDO[0], ["guardar_datos", { nombre: "Ana", direccion: "Roble 12, Los Paraísos", paga_con: 200 }]] };
  } }), R = "524779999999";
  s.local.accion("domicilio", "", { centro: { lat: 21.1, lng: -101.7 } }); s.local.accion("domicilio", "", { radio: 2 }); s.local.accion("domicilio", "", { costo: 20 });
  assert.deepEqual(s.local.vista().domicilio, { centro: { lat: 21.1, lng: -101.7 }, radio: 2, costo: 20 });
  assert.throws(() => s.local.accion("domicilio", "", { radio: 900 }), /no válida/);
  await s.texto(ANA, "unos chilaquiles a mi casa, Roble 12"); const m = await s.espera(ANA, /comparte la ubicación/);
  assert.equal(m.interactive.type, "location_request_message"); assert.equal(m.interactive.action.name, "send_location");
  await s.avisar({ messages: [{ id: "loc1", from: ANA, type: "location", location: { latitude: 21.11, longitude: -101.7 } }] });
  await s.espera(ANA, /Envío: \$20[\s\S]*Total: \$160/);
  await s.tocar(ANA, s.botones(ANA)[0].id); await s.espera(ANA, /Recibí tu pedido P-101/);
  assert.match(s.local.vista().html, /A domicilio[\s\S]*Roble 12/); assert.match(s.local.vista().html, /A 1\.1 km/);
  s.local.accion("aceptar", "P-101"); s.local.accion("listo", "P-101");
  await s.texto(REPA, "hola"); await s.espera(R, /Roble 12, Los Paraísos\nhttps:\/\/www\.google\.com\/maps\S+21\.11,-101\.7\n/);
  await s.tocar(REPA, s.botones(R).find((b) => /^salir/.test(b.id)).id); await s.espera(ANA, /Va hacia Roble 12/); await s.espera(R, /Vas a Roble 12/);
});

test("cliente y repartidor se hablan directo, sin pasar por cocina", async () => {
  const s = await montar({ guion: (b) => {
    const u = b.messages.at(-1).content;
    if (!Array.isArray(u) && /no lo veo/.test(JSON.stringify(b.messages))) return { usar: [["pasar_a_humano", { motivo: "No encuentra al repartidor" }]] };
    if (/usa avisar_al_repartidor/.test(JSON.stringify(u))) return { usar: [["avisar_al_repartidor", { mensaje: "no lo veo, estoy junto al puesto de flores" }]] };
    return ordenar(b);
  } }), R = "524779999999", BETO = "5214770000002", r = s.local.r;
  const boton = (tel, re) => hasta(() => s.botones(tel).findLast((b) => re.test(b.id)), String(re)), dice = (body, extra) => s.avisar({ messages: [{ id: "r" + Math.random(), from: REPA, type: "text", text: { body }, ...extra }] });
  await s.texto(REPA, "hola");
  for (const t of [ANA, BETO]) { await s.texto(t, "x"); await s.espera(t, /Total/); await s.tocar(t, s.botones(t)[0].id); }
  await hasta(() => r.estado.folio === 102);
  for (const f of ["P-101", "P-102"]) { s.local.accion("aceptar", f); s.local.accion("listo", f); }
  await s.tocar(REPA, (await boton(R, /^salir.*P-101,P-102/)).id); await s.tocar(REPA, (await boton(R, /^yacasi/)).id);
  assert.deepEqual((await s.espera(ANA, /Ve saliendo/)).interactive.action.buttons.map((b) => b.reply.title), ["Ya voy", "No lo veo"]);

  await s.tocar(ANA, "nolove|P-101"); await s.espera(R, /P-101 · Ana no te ve en Puerta 48\. ¿Dónde estás\?/); await s.espera(ANA, /Ya le avisé al repartidor/);
  await s.tocar(ANA, "nolove|P-101"); await s.espera(ANA, /Ya le pregunté/); assert.equal(s.a(R).filter((m) => /no te ve/.test(s.textoDe(m))).length, 1, "no lo bombardea");
  assert.equal(r.chat(ANA).humano, null); assert.doesNotMatch(s.local.vista().html, /Necesita a una persona|no contesta/);
  await dice("estoy en la moto roja"); await s.espera(ANA, /El repartidor dice: “estoy en la moto roja”[\s\S]*¿Ya lo ves\?/); await s.espera(R, /Ya se lo pasé a Ana/);
  assert.ok(!s.a(BETO).some((m) => /moto roja/.test(s.textoDe(m))));

  await s.texto(BETO, "no lo veo, estoy junto al puesto de flores"); await s.espera(R, /P-102 · Ana te escribe: “no lo veo, estoy junto al puesto/); assert.equal(r.chat(BETO).humano, null);
  await dice("ya te vi"); await s.espera(R, /¿Para quién es\?/); assert.ok(!s.a(ANA).some((m) => /ya te vi/.test(s.textoDe(m))));
  await s.tocar(REPA, "para|P-102"); await s.espera(BETO, /“ya te vi”/);
  const cita = r.estado.reparto[R].mensajes.find((m) => m.folio === "P-101").wa;
  await dice("", { type: "location", text: undefined, location: { latitude: 21.1, longitude: -101.7 }, context: { id: cita } }); await s.espera(ANA, /está aquí: https:\S+21\.1,-101\.7/);
  await dice("", { type: "audio", text: undefined }); await s.espera(R, /no se lo puedo pasar/);
  await s.tocar(REPA, "aqui|P-101"); await s.espera(ANA, /ya está en Puerta 48/);
  await s.tocar(ANA, "loveo|P-101"); await s.espera(R, /P-101 · Ana ya te vio/);

  await s.tocar(BETO, "nolove|P-102"); await s.espera(R, /P-102 · Ana no te ve/); r.estado.pedidos[1].charla.espera -= 4 * 60e3;
  assert.match(s.local.vista().html, /El repartidor no contesta[\s\S]*P-102/); assert.ok(s.local.vista().pendientes.includes("rP-102"));
  await s.tocar(REPA, "llegando|P-102"); await s.espera(BETO, /ya va llegando/); assert.doesNotMatch(s.local.vista().html, /no contesta/);
  await s.tocar(REPA, "entregado|P-101"); await s.espera(ANA, /Buen provecho/);
  const n = s.a(R).length; await dice("pendientes"); await hasta(() => s.a(R).length > n); assert.ok(!s.a(BETO).some((m) => /“pendientes”/.test(s.textoDe(m))));
  await s.tocar(REPA, "aqui|P-101"); await s.espera(R, /ya no va en camino/);
  await s.tocar(REPA, "entregado|P-102"); await s.espera(BETO, /Buen provecho/); await hasta(() => r.estado.reparto[R].mensajes.every((m) => m.wa));
  r.olvidar(BETO); assert.doesNotMatch(JSON.stringify(r.estado.reparto), /puesto de flores/); assert.ok(r.estado.reparto[R].mensajes.length);
  for (const m of s.enviados) for (const b of m.interactive?.action.buttons ?? []) assert.ok(b.reply.title.length <= 20);
});

test("el menú sale como imágenes y se sube una sola vez", async () => {
  const s = await montar({ guion: (b) => Array.isArray(b.messages.at(-1).content) ? { texto: "OK" } : { usar: [["enviar_menu", {}]] } });
  await s.texto(ANA, "hola"); await s.espera(ANA, /Este es el menú/);
  const ids = s.a(ANA).map((m) => m.image.id); assert.equal(ids.length, 2); assert.equal(s.a(ANA)[0].image.caption, undefined);
  await s.texto("5214770000002", "hola"); await s.espera("5214770000002", /Este es el menú/);
  assert.deepEqual(s.a("5214770000002").map((m) => m.image.id), ids);
});

test("si Claude falla, pasa a una persona; y una persona puede contestar y devolver", async () => {
  let roto = true;
  const s = await montar({ guion: () => (roto ? { estado: 500 } : { texto: "Aquí sigo" }) });
  await s.texto(ANA, "hola"); await s.espera(ANA, /una persona del restaurante/);
  assert.match(s.local.vista().html, /no pudo contestar/);
  s.local.accion("humano", ANA, "Soy Luis"); await s.espera(ANA, /Soy Luis/);
  await s.texto(ANA, "gracias, ¿sigues?"); roto = false;
  s.local.accion("devolver", ANA); await s.espera(ANA, /Aquí sigo/);
});

test("un mensaje que llega mientras el agente piensa también se contesta", async () => {
  let soltar; const freno = new Promise((ok) => { soltar = ok; });
  const s = await montar({ guion: async (b, i) => { if (i === 1) { await freno; return { texto: "vieja" }; } return { texto: "nueva" }; } });
  await s.texto(ANA, "uno"); await hasta(() => s.pedidosClaude.length === 1);
  await s.texto(ANA, "dos"); await new Promise((ok) => setTimeout(ok, 60)); soltar();
  await s.espera(ANA, /nueva/); assert.ok(!s.a(ANA).some((m) => /vieja/.test(s.textoDe(m))));
});

test("notas de voz, fotos y botones viejos", async () => {
  const s = await montar({ guion: ordenar });
  await s.avisar({ messages: [{ id: "a1", from: ANA, type: "audio", audio: { id: "9" } }] }); await s.espera(ANA, /notas de voz/);
  assert.equal(s.pedidosClaude.length, 0);
  await s.avisar({ messages: [{ id: "a2", from: ANA, type: "image", image: { id: "foto1", caption: "mira" } }] });
  assert.ok(s.local.tieneFoto("foto1")); assert.ok(!s.local.tieneFoto("otra"));
  await s.espera(ANA, /Total/); const n = s.pedidosClaude.length;
  await s.tocar(ANA, "confirmar|1"); await hasta(() => s.pedidosClaude.length > n);
  assert.equal(s.local.r.estado.folio, 100, "un botón viejo no confirma");
});

test("envíos: reintenta, corrige el 521 de México y avisa a cocina si no llegó", async () => {
  let n = 0;
  const s = await montar({ meta: (m) => (m.to === ANA ? [400, { error: { code: 131030, message: "no permitido" } }] : ++n === 1 ? [500, {}] : null) });
  await s.texto(ANA, "hola"); await s.espera("524770000001", /^Hola$/); assert.equal(n, 2);
  const t = await montar({ meta: () => [400, { error: { code: 131026, message: "no entregable" } }] });
  await t.texto(ANA, "hola"); await hasta(() => /Mensajes sin entregar/.test(t.local.vista().html));
  t.local.accion("enterado", ANA); assert.doesNotMatch(t.local.vista().html, /Mensajes sin entregar/);
});

test("al reiniciar no pierde pedidos ni mensajes pendientes", async () => {
  const uno = await montar({ guion: ordenar });
  await uno.texto(ANA, "x"); await uno.espera(ANA, /Total/); await uno.tocar(ANA, uno.botones(ANA)[0].id); await uno.espera(ANA, /Recibí tu pedido/);
  await hasta(() => !uno.local.enviando.size);
  uno.local.r.enviar(ANA, "mensaje pendiente"); uno.local.almacen.guardar(uno.local.r.estado);
  const dos = await montar({ carpeta: uno.carpeta });
  await dos.espera(ANA, /mensaje pendiente/);
  assert.equal(dos.enviados.length, 1, "no repite lo ya enviado");
  assert.equal(dos.local.r.estado.pedidos[0].estado, "por_aceptar");
});

// ---------- Conexión con Meta ----------
const abrirTableta = async (web) => {
  const cookie = (await fetch(web + "/entrar", { method: "POST", body: new URLSearchParams({ clave: CLAVE + " " }), redirect: "manual" })).headers.get("set-cookie").split(";")[0];
  const vivo = await fetch(web + "/cocina/vivo", { headers: { cookie } }); limpiar.push(() => vivo.body.cancel());
  return cookie;
};
const revisada = (s) => hasta(() => s.local.pasos && !s.local.revisando, "revisión terminada");
const falta = (s) => s.local.pasos.filter((p) => !p.bien).map((p) => p.titulo);

test("se conecta sola con Meta al abrir la tableta y dice qué falta", async () => {
  const app = appDeMeta(), s = await montar({ app, disco: "/" }), url = s.web.replace("http", "https");
  await revisada(s);
  assert.equal(s.local.whatsapp.token, "largo", "cambia el permiso de 24 horas en cuanto arranca");
  assert.equal(app.general, null, "sin saber su dirección no toca la app");
  const cookie = await abrirTableta(s.web);
  await hasta(() => app.enlazada && !s.local.revisando);
  assert.equal(app.general, url + "/webhook"); assert.equal(app.enlazada, "71", "la cuenta que tiene nuestro número"); assert.equal(app.desvio, null);
  assert.deepEqual(falta(s), ["Disco para guardar los pedidos"]);
  let { html } = s.local.vista();
  assert.match(html, /Falta: Disco/); assert.match(html, /Falta: el primer mensaje/); assert.match(html, /\+1 555 010 0000/);
  for (const ruta of ["/privacidad", "/borrar-datos"]) {
    assert.ok(html.includes(new URL(url).host + ruta) || html.includes(ruta));
    const x = await fetch(s.web + ruta); assert.equal(x.status, 200); assert.match(await x.text(), /Pimienta y Sal[\s\S]*borrar mis datos/);
  }
  assert.doesNotMatch(html, /largo|secreto|verifica/, "no enseña claves");

  const antes = app.cambios.length;
  assert.equal((await fetch(s.web + "/cocina/accion", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ a: "revisar", x: "" }) })).status, 200);
  await revisada(s); assert.equal(app.cambios.length, antes, "no repite lo que ya quedó");
  await s.texto(ANA, "hola"); await s.espera(ANA, /^Hola$/);
  ({ html } = s.local.vista()); assert.doesNotMatch(html, /primer mensaje/); assert.match(html, /Falta: Disco/);

  // Al reiniciar usa el permiso largo aunque el corto ya haya vencido.
  delete app.tokens.token;
  const t = await montar({ app, carpeta: s.carpeta }); await revisada(t);
  assert.equal(t.local.whatsapp.token, "largo"); assert.deepEqual(falta(t), []); assert.doesNotMatch(t.local.vista().html, /Conexión/);
});

test("si la app ya le avisa a otro restaurante, solo desvía los mensajes de esta cuenta", async () => {
  const app = appDeMeta({ general: "https://otro.example/webhook" }), s = await montar({ app });
  await s.local.revisar("https://yo.example");
  await hasta(() => app.desvio && !s.local.revisando);
  assert.equal(app.general, "https://otro.example/webhook"); assert.equal(app.desvio, "https://yo.example/webhook");
  const n = app.cambios.length; await s.local.revisar(); assert.equal(app.cambios.length, n);
});

test("explica en español lo que está mal conectado", async () => {
  const caso = async (opciones, titulo, re) => {
    const s = await montar(opciones); await s.local.revisar("https://yo.example"); await hasta(() => !s.local.revisando);
    const p = s.local.pasos.find((x) => x.titulo === titulo); assert.equal(p.bien, false, titulo); assert.match(p.texto, re); assert.match(s.local.vista().html, new RegExp("Falta: " + titulo));
    return s;
  };
  await caso({ app: appDeMeta({ tokens: {} }) }, "Permiso de WhatsApp", /Venció.*WHATSAPP_TOKEN/);
  const mala = appDeMeta({ secreto: "otra" }); await caso({ app: mala }, "Clave secreta de la app", /WHATSAPP_APP_SECRET.*signature/); assert.deepEqual(mala.cambios, []);
  await caso({ app: appDeMeta() }, "Entrada de mensajes", /no aceptó la dirección https:\/\/yo\.example\/webhook/);
  await caso({ app: appDeMeta({ general: "https://yo.example/webhook", cuentas: { 70: ["222"] } }) }, "Entrada de mensajes", /WHATSAPP_PHONE_ID.*222/);
  await caso({ app: appDeMeta({ general: "https://yo.example/webhook", cuentas: {} }) }, "Entrada de mensajes", /WHATSAPP_WABA_ID/);
  await caso({ app: appDeMeta(), probarIA: async () => { throw Object.assign(new Error("invalid x-api-key"), { status: 401 }); } }, "Asistente de Claude", /ANTHROPIC_API_KEY/);
  await caso({ app: appDeMeta(), probarIA: async () => { throw Object.assign(new Error("Your credit balance is too low"), { status: 400 }); } }, "Asistente de Claude", /No hay saldo/);
});

test("clientes con el número oculto y repartidor escrito sin lada", async () => {
  const s = await montar({ repartidores: ["477 999 9999"] }), OCULTO = "MX.1349120865";
  const manda = (m) => s.avisar({ messages: [{ type: "text", ...m }] });
  await manda({ id: "o1", from_user_id: OCULTO, text: { body: "hola" } }); await s.espera(OCULTO, /^Hola$/);
  assert.equal(s.a(OCULTO)[0].to, undefined); assert.equal(s.a(OCULTO)[0].recipient, OCULTO);
  await manda({ id: "o2", from: ANA, from_user_id: OCULTO, text: { body: "otra vez" } }); await hasta(() => s.a(OCULTO).length === 2);
  assert.deepEqual(Object.keys(s.local.r.estado.chats), [OCULTO], "una sola conversación");
  s.local.r.pasarAHumano(OCULTO, "ayuda"); assert.match(s.local.vista().html, /número oculto/);
  await s.texto(REPA, "hola"); await s.espera("524779999999", /Turno iniciado/);
});

test("borrar los datos de un cliente", async () => {
  const s = await montar({ guion: ordenar }), { r } = s.local;
  await s.texto(ANA, "x"); await s.espera(ANA, /Total/); await s.tocar(ANA, s.botones(ANA)[0].id); await s.espera(ANA, /Recibí tu pedido/);
  assert.throws(() => s.local.accion("olvidar", ANA), /sin terminar/);
  s.local.accion("aceptar", "P-101"); s.local.accion("listo", "P-101"); r.salir("Puerta 48"); r.yaCasi("Puerta 48"); r.entregado("P-101");
  await s.texto("5214770000002", "x"); await s.espera("5214770000002", /Total/); await hasta(() => !s.local.enviando.size);
  r.estado.pedidos[0].lineas[0].notas = "alergia a la nuez";
  s.local.accion("olvidar", ANA);
  const guardado = JSON.stringify(s.local.almacen.leer());
  assert.doesNotMatch(guardado, new RegExp(ANA + "|nuez")); assert.equal(r.estado.pedidos[0].nombre, null); assert.equal(r.total(r.estado.pedidos[0]), 140, "las cuentas no cambian");
  assert.match(guardado, /5214770000002/); assert.throws(() => s.local.accion("olvidar", ANA), /no existe/);
});

test("sin número visible también guía, y avisa si llega un mensaje para otro número", async () => {
  const s = await montar({ app: appDeMeta({ general: "https://yo.example/webhook" }) });
  await s.local.revisar("https://yo.example"); await hasta(() => !s.local.revisando);
  s.local.conexion.numero = undefined; assert.match(s.local.vista().html, /primer mensaje<\/b>\nEscribe “hola” por WhatsApp en el chat[\s\S]*borrar-datos/);
  const otro = (id) => s.avisar({ metadata: { phone_number_id: id }, messages: [{ id: "z", from: ANA, type: "text", text: { body: "hola" } }] });
  await otro("123456123"); assert.doesNotMatch(s.local.vista().html, /corregir el número/);
  await otro("333"); assert.match(s.local.vista().html, /corregir el número[\s\S]*333/); assert.equal(s.enviados.length, 0);
});

test("cocina abre a toda hora o cierra, y se conserva al reiniciar", async () => {
  const s = await montar({ guion: ordenar }), { r } = s.local;
  r.ahora = () => new Date("2026-01-04T23:00:00-06:00"); // domingo en la noche
  assert.equal(r.abierto(), false);
  s.local.accion("horario", "abierto"); assert.equal(r.abierto(), true); assert.match(s.local.vista().html, /Abierto a toda hora/);
  await s.texto(ANA, "x"); await s.espera(ANA, /Total/); await s.tocar(ANA, s.botones(ANA)[0].id); await s.espera(ANA, /Recibí tu pedido/);
  assert.match(JSON.stringify(s.pedidosClaude[0].messages.at(-1)), /23:00, abierto/); assert.match(s.pedidosClaude[0].system[0].text, /a cualquier hora/);
  assert.equal(s.local.almacen.leer().apertura, "abierto");
  r.ahora = () => new Date("2026-01-05T10:00:00-06:00");
  s.local.accion("horario", "cerrado"); assert.equal(r.abierto(), false);
  s.local.accion("horario", ""); assert.equal(r.abierto(), true); assert.doesNotMatch(s.local.vista().html, /<h3>Horario/);
  assert.throws(() => s.local.accion("horario", "otro"));
});

test("el logo y las letras se sirven sin clave y con su tipo", async () => {
  const s = await montar();
  for (const [f, tipo] of [["logo.svg", /svg/], ...["caladea", "caladea-negrita", "crimson-text", "gleis"].map((l) => [`letras/${l}.woff2`, /^font\/woff2$/])]) {
    const x = await fetch(`${s.web}/${f}`); assert.equal(x.status, 200); assert.match(x.headers.get("content-type"), tipo);
  }
  assert.equal((await fetch(`${s.web}/letras/LICENCIAS.txt`)).status, 404);
});

test("dice por qué no llegó un mensaje, también al repartidor", async () => {
  const s = await montar({ meta: () => [400, { error: { code: 131030, message: "no permitido" } }] });
  await s.texto(ANA, "hola"); await hasta(() => /Mensajes sin entregar[\s\S]*número de prueba[\s\S]*campo “Para”/.test(s.local.vista().html));
  const rep = "5214779999999"; await s.texto(rep, "hola");
  await hasta(() => /Repartidor[\s\S]*número de prueba/.test(s.local.vista().html));
  s.local.accion("enterado", ANA); s.local.accion("enterado", Object.keys(s.local.r.estado.reparto)[0]);
  assert.doesNotMatch(s.local.vista().html, /Mensajes sin entregar/);
});

test("registro: se ve el recorrido de cada mensaje, y /salud no enseña clientes", async () => {
  const s = await montar(); const ver = () => s.local.vista().registro.map((x) => x.texto).join("\n");
  await s.texto(ANA, "mi secreto"); await s.espera(ANA, /^Hola$/); await hasta(() => /aceptó/.test(ver()));
  await s.avisar({ statuses: [{ id: "x", status: "delivered", recipient_id: ANA }] });
  assert.match(ver(), /entregada[\s\S]*aceptó[\s\S]*preparando[\s\S]*Llegó un mensaje \(cliente ···0001\)/); assert.doesNotMatch(ver(), /secreto|4770000001/);
  await s.avisar({ messages: [] }, "sha256=00"); assert.match(ver(), /firma incorrecta/);
  await s.avisar({ messages: [{ id: "st", from: ANA, type: "sticker" }] }); assert.match(ver(), /tipo “sticker”/);
  const salud = await (await fetch(s.web + "/salud")).text();
  assert.deepEqual(JSON.parse(salud).mensajes, { "avisos de Meta": 4, "recibidos de clientes": 2, "al asistente": 1, aceptados: 1, entregados: 1, "firma mala": 1, "sin texto": 1 }); assert.doesNotMatch(salud, /0001/);
  await s.avisar({ messages: [{ id: "sr", type: "text" }] }); assert.match(ver(), /sin remitente \(id, type\)/);
  await s.avisar({ errors: [{ code: 131000, title: "x" }] }); assert.match(ver(), /131000/);
  await s.texto("5214779999999", "hola"); assert.match(ver(), /repartidor ···9999/);
  s.local.accion("olvidar", ANA); assert.doesNotMatch(ver(), /0001/);
});

test("un cliente frenado no rebota: al permitirle pedir, el agente le contesta y le toma el pedido", async () => {
  const s = await montar({ guion: (b) => (/TIENE PEDIDOS FALLIDOS/.test(JSON.stringify(b.messages)) ? { usar: [["pasar_a_humano", { motivo: "Tiene pedidos fallidos" }]] } : ordenar(b)) }), { r } = s.local;
  for (const folio of ["P-1", "P-2"]) r.estado.pedidos.push({ folio, tel: ANA, estado: "rechazado", motivo: "broma", nombre: "Ana", lineas: [] });
  await s.texto(ANA, "unos chilaquiles"); await hasta(() => r.chat(ANA).humano && !s.local.pensando.size);
  const html = s.local.vista().html; assert.match(html, /2 pedidos marcados como broma[\s\S]*Permitirle pedir/); assert.doesNotMatch(html, /Devolver al agente/);
  assert.equal((await (await fetch(s.web + "/salud")).json()).clientesFrenados, 1);
  s.local.accion("perdonar", ANA);
  await s.espera(ANA, /Total/); assert.equal(r.chat(ANA).humano, null); assert.equal(r.cliente(ANA).bloqueado, false);
  assert.deepEqual((await (await fetch(s.web + "/salud")).json()).motivos, { "pedidos fallidos": 1 });
  await hasta(() => !s.local.pensando.size && !s.local.enviando.size && !s.local.relojes.size);
});
