import test from "node:test";
import assert from "node:assert/strict";
import cfg from "../restaurantes/pimienta-y-sal.js";
import { Restaurante } from "../nucleo/pedidos.js";
import { herramientas, historial, instrucciones } from "../nucleo/agente.js";
const T = "x", a = (h) => () => new Date(`2026-12-23T${h}:00-06:00`), nuevo = (c = cfg, h = "10:00") => new Restaurante(c, undefined, a(h));
const ultimo = (r) => r.chat(T).mensajes.at(-1).texto;
const lleno = (r, d = {}) => { r.recibir(T, "hola"); r.agregar(T, [{ id: "torta-cubana", cantidad: 2 }]); r.datos(T, { nombre: "Ana", punto: "puerta 48", pago: "efectivo", paga_con: 500, ...d }); };

test("menú completo y sin ids repetidos", () => {
  const n = Object.values(cfg.menu).flat().length;
  assert.equal(n, 65); assert.equal(nuevo().productos.size, n);
});
test("total y cambio los calcula el código", () => { const r = nuevo(); lleno(r); r.enviarResumen(T); assert.match(ultimo(r), /Total: \$200[\s\S]*cambio \$300/); });
test("exige opciones y no agrega a medias", () => {
  const r = nuevo();
  assert.throws(() => r.agregar(T, [{ id: "flan", cantidad: 1 }, { id: "chil-pollo", cantidad: 1 }]), /Falta elegir/);
  assert.equal(r.borrador(T), undefined);
  r.agregar(T, [{ id: "licuado", cantidad: 1, opciones: ["Platano"] }]);
  r.agregar(T, [{ id: "tamales", cantidad: 1, opciones: ["rojos", "rajas", "atole"] }]);
  assert.throws(() => r.agregar(T, [{ id: "agua", cantidad: 1, opciones: ["limón", "jamaica"] }]), /solo se elige una/);
});
test("rechaza producto inventado, agotado y cantidades raras", () => {
  const r = nuevo(); r.estado.agotados.push("flan");
  for (const i of [{ id: "pizza", cantidad: 1 }, { id: "flan", cantidad: 1 }, { id: "papas", cantidad: -1 }, { id: "papas", cantidad: 1.5 }]) assert.throws(() => r.agregar(T, [i]));
});
test("no confirma sin resumen, sin respuesta ni con resumen viejo", () => {
  const r = nuevo(); lleno(r);
  assert.throws(() => r.confirmar(T), /resumen/);
  r.enviarResumen(T); const v = r.borrador(T).version;
  assert.throws(() => r.confirmar(T), /no responde/);
  r.agregar(T, [{ id: "papas", cantidad: 1 }]);
  assert.throws(() => r.confirmar(T, v), /cambió/);
  r.enviarResumen(T); r.recibir(T, "sí"); r.confirmar(T);
  assert.equal(r.estado.pedidos[0].estado, "cocina"); assert.equal(r.estado.pedidos[0].folio, "P-101");
});
test("efectivo insuficiente", () => { const r = nuevo(); lleno(r, { paga_con: 100 }); assert.throws(() => r.enviarResumen(T), /total es \$200/); });
test("transferencia espera a que una persona vea el depósito", () => {
  const r = nuevo({ ...cfg, pagos: ["efectivo", "transferencia"] }); lleno(r, { pago: "transferencia" }); r.enviarResumen(T); r.confirmar(T, r.borrador(T).version);
  r.comprobante(T); assert.equal(r.estado.pedidos[0].estado, "por_verificar");
  assert.throws(() => r.listo("P-101")); r.depositoRecibido("P-101"); r.listo("P-101");
});
test("el viaje avisa solo a los de esa puerta, una vez", () => {
  const r = nuevo();
  for (const [t, e] of [["a", "Puerta 48"], ["b", "Puerta 48"], ["c", "Puerta T1"]]) {
    r.agregar(t, [{ id: "flan", cantidad: 1 }]); r.datos(t, { nombre: t, punto: e, pago: "efectivo", paga_con: 50 });
    r.enviarResumen(t); r.confirmar(t, r.borrador(t).version); r.listo(r.activos(t)[0].folio);
  }
  r.salir("Puerta 48"); r.yaCasi("Puerta 48"); r.yaCasi("Puerta 48");
  const avisos = (t) => r.chat(t).mensajes.filter((m) => /Ve saliendo/.test(m.texto)).length;
  assert.deepEqual(["a", "b", "c"].map(avisos), [1, 1, 0]); assert.equal(r.activos("c")[0].estado, "listo");
});
test("el agente: herramientas válidas, historial termina en cliente, estado es JSON", () => {
  const r = nuevo(); lleno(r); const turno = {};
  const h = Object.fromEntries(herramientas(r, T, turno).map((x) => [x.name, x]));
  for (const x of Object.values(h)) { assert.ok(x.description.length <= 1024); assert.ok(JSON.stringify(x.inputSchema).length < 4096); }
  h.enviar_resumen.execute({}); assert.ok(turno.silencio);
  const m = historial(r, T); assert.equal(m[0].role, "user"); assert.equal(m.at(-1).role, "user");
  assert.match(instrucciones(r), /chil-pollo \| Chilaquiles con pollo \| \$85/);
  assert.deepEqual(new Restaurante(cfg, JSON.parse(JSON.stringify(r.estado)), a("10:00")).ver(T), r.ver(T));
});
test("versión 1: solo efectivo", () => { const r = nuevo(); assert.throws(() => lleno(r, { pago: "transferencia" }), /solo se acepta: efectivo/); });
test("respeta el horario de León", () => {
  for (const [h, ok] of [["07:59", false], ["08:00", true], ["15:59", true], ["16:00", false], ["00:30", false]]) {
    const r = nuevo(cfg, h); assert.equal(r.abierto(), ok, h); lleno(r);
    if (!ok) assert.throws(() => r.enviarResumen(T), /cerrado/);
  }
});
test("guarda la seña y la borra si cambia de puerta", () => {
  const r = nuevo(); lleno(r, { referencia: "Urgencias" }); r.enviarResumen(T); assert.match(ultimo(r), /Puerta 48, Urgencias/);
  r.datos(T, { punto: "Puerta 51" }); assert.equal(r.ver(T).referencia, null);
});
test("abre de lunes a sábado", () => {
  const en = (f) => new Restaurante(cfg, undefined, () => new Date(f + "T10:00:00-06:00")).abierto();
  assert.deepEqual(["2026-12-26", "2026-12-27", "2026-12-28"].map(en), [true, false, true]);
});
test("huevo o pollo suma $20 a las enfrijoladas", () => {
  const r = nuevo(); assert.equal(r.agregar(T, [{ id: "enfrijoladas-pollo", cantidad: 1 }]).total, 95);
});
