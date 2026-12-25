// Servidor completo contra un Meta y un Claude simulados.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import config from "../restaurantes/pimienta-y-sal.js";
import { Almacen } from "../servidor/almacen.js";
import { WhatsApp } from "../servidor/whatsapp.js";
import { crearAgente } from "../servidor/claude.js";
import { Local } from "../servidor/local.js";
import { crearWeb } from "../servidor/web.js";

const SECRETO = "secreto", CLAVE = "cocina-123", ANA = "5214770000001", REPA = "5214779999999";
const limpiar = [];
after(() => limpiar.forEach((f) => f()));
const escuchar = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => { limpiar.push(() => { s.closeAllConnections(); s.close(); }); ok(`http://127.0.0.1:${s.address().port}`); }));
const cuerpo = async (q) => { const p = []; for await (const x of q) p.push(x); return Buffer.concat(p); };
const hasta = async (f, que = "condición") => { for (let i = 0; i < 300; i++) { const x = f(); if (x) return x; await new Promise((ok) => setTimeout(ok, 10)); } throw new Error("No pasó: " + que); };

async function montar({ guion = () => ({ texto: "Hola" }), carpeta, meta = () => null } = {}) {
  const enviados = [], pedidosClaude = [];
  let n = 0;
  const graph = await escuchar(createServer(async (q, s) => {
    const c = await cuerpo(q), json = (e, x) => { s.writeHead(e, { "content-type": "application/json" }); s.end(JSON.stringify(x)); };
    assert.equal(q.headers.authorization, "Bearer token");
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
  const local = new Local({ config, almacen: new Almacen(carpeta, config.id), whatsapp: new WhatsApp({ token: "token", telefonoId: "111", base: graph, version: "v1", pausa: 1 }),
    responder: crearAgente({ cliente: new Anthropic({ apiKey: "x", baseURL: claude, maxRetries: 0 }) }), repartidores: ["52 477 999 9999"], espera: 20, ahora: () => new Date("2026-01-05T10:00:00-06:00") });
  const web = await escuchar(crearWeb({ locales: new Map([["111", local]]), local, secreto: SECRETO, verificacion: "verifica", clave: CLAVE, segura: false }));
  local.arrancar();
  const avisar = (value, firma) => { const b = JSON.stringify({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "111" }, ...value } }] }] });
    return fetch(web + "/webhook", { method: "POST", body: b, headers: { "x-hub-signature-256": firma ?? "sha256=" + createHmac("sha256", SECRETO).update(b).digest("hex") } }).then((x) => x.status); };
  const texto = (from, body, id = "in" + ++n) => avisar({ messages: [{ id, from, type: "text", text: { body } }] });
  const tocar = (from, id, title = "x") => avisar({ messages: [{ id: "in" + ++n, from, type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } }] });
  const a = (tel) => enviados.filter((m) => m.to === tel);
  const textoDe = (m) => m.text?.body ?? m.interactive?.body.text ?? m.image?.caption ?? "";
  const botones = (tel) => a(tel).flatMap((m) => m.interactive?.action.buttons.map((b) => b.reply) ?? []);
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
