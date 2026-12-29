import test from "node:test";
import assert from "node:assert/strict";
import cfg from "./menu-prueba.js";
import real from "../restaurantes/pimienta-y-sal.js";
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
  assert.equal(r.estado.pedidos[0].estado, "por_aceptar"); assert.equal(r.estado.pedidos[0].folio, "P-101");
});
test("solo pago exacto o un billete razonable", () => {
  const r = nuevo();
  assert.deepEqual([85, 200, 30, 505, 1000, 1200, 2300].map((t) => r.pagosPosibles(t)),
    [[85, 100, 200, 500, 1000], [200, 500, 1000], [30, 50, 100, 200, 500, 1000], [505, 1000], [1000], [1200, 1500, 2000], [2300, 2500, 3000]]);
  for (const [x, ok] of [[10000, false], [100, false], [300, false], [2000, false], [1000, true], [200, true], [500, true]]) {
    const r = nuevo(); lleno(r, { paga_con: x });
    ok ? r.enviarResumen(T) : assert.throws(() => r.enviarResumen(T), /no se acepta/);
  }
  lleno(r); r.agregar(T, [{ id: "arrachera", cantidad: 2 }]); // el total sube a $640 y $500 ya no alcanza
  assert.throws(() => r.enviarResumen(T), /exacto \$640 o con \$1,000/);
});
test("transferencia espera a que una persona vea el depósito", () => {
  const r = nuevo({ ...cfg, pagos: ["efectivo", "transferencia"] }); lleno(r, { pago: "transferencia" }); r.enviarResumen(T); r.confirmar(T, r.borrador(T).version);
  r.comprobante(T); assert.equal(r.estado.pedidos[0].estado, "por_verificar");
  assert.throws(() => r.aceptar("P-101")); r.depositoRecibido("P-101"); r.aceptar("P-101"); r.listo("P-101");
});
test("el viaje avisa solo a los de esa puerta, una vez", () => {
  const r = nuevo();
  for (const [t, e] of [["a", "Puerta 48"], ["b", "Puerta 48"], ["c", "Puerta T1"]]) {
    r.agregar(t, [{ id: "flan", cantidad: 1 }]); r.datos(t, { nombre: t, punto: e, pago: "efectivo", paga_con: 50 });
    r.enviarResumen(t); r.confirmar(t, r.borrador(t).version); r.aceptar(r.activos(t)[0].folio); r.listo(r.activos(t)[0].folio);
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

const pedir = (r, hasta) => {
  lleno(r); r.enviarResumen(T); r.confirmar(T, r.borrador(T).version);
  const f = r.estado.pedidos.at(-1).folio;
  for (const paso of ["aceptar", "listo", "salir", "yaCasi", "entregado"]) {
    if (paso === hasta) break;
    r[paso](["salir", "yaCasi"].includes(paso) ? "Puerta 48" : f);
  }
  return f;
};
test("nadie se salta un paso", () => {
  const orden = ["aceptar", "listo", "salir", "yaCasi", "entregado"];
  for (let i = 0; i < orden.length; i++) {
    const r = nuevo(), f = pedir(r, orden[i]), p = r.estado.pedidos[0], antes = p.estado;
    for (const paso of orden.slice(i + 1)) {
      const arg = ["salir", "yaCasi"].includes(paso) ? "Puerta 48" : f;
      if (arg === f) assert.throws(() => r[paso](arg), undefined, `${paso} antes de ${orden[i]}`); else r[paso](arg);
      assert.equal(p.estado, antes, `${paso} antes de ${orden[i]}`);
    }
  }
});
test("devolver al agente: retoma lo pendiente o avisa", () => {
  const r = nuevo(); r.recibir(T, "quiero una persona"); r.pasarAHumano(T, "queja");
  assert.equal(r.devolverAlAgente(T), false); assert.match(ultimo(r), /de nuevo con el asistente/);
  r.pasarAHumano(T, "queja"); r.recibir(T, "¿siguen ahí?"); assert.equal(r.devolverAlAgente(T), true);
  assert.match(historial(r, T).at(-1).content, /Una persona ya atendió/); assert.equal(r.chat(T).humano, null);
});
test("recuerda al cliente y su último pedido", () => {
  const r = nuevo(); pedir(r); const h = historial(r, T).at(-1).content;
  assert.match(h, /Cliente: Ana, 1 pedidos recibidos/); assert.match(h, /"id":"torta-cubana"/);
  r.agregar(T, [{ id: "flan", cantidad: 1 }]); assert.equal(r.ver(T).nombre, "Ana");
});
test("bromas: alertas, bloqueo y perdón", () => {
  const r = nuevo(); r.rechazar(pedir(r, "aceptar"), "broma");
  const f = pedir(r, "entregado");
  assert.deepEqual(r.alertas(r.estado.pedidos[1]), ["Cliente nuevo", "1 pedido fallido antes"]);
  assert.throws(() => r.noRecogido(f), /Primero avísale/); r.noSale(f); r.noRecogido(f);
  assert.ok(r.cliente(T).bloqueado); lleno(r); assert.throws(() => r.enviarResumen(T), /pasar_a_humano/);
  r.perdonar(T); r.enviarResumen(T);
});
test("cancelar solo antes de que cocina acepte", () => {
  const r = nuevo(); r.cancelar(T, pedir(r, "aceptar")); assert.equal(r.estado.pedidos[0].estado, "cancelado");
  const f = pedir(r, "listo"); assert.throws(() => r.cancelar(T, f), /pasar_a_humano/);
  assert.throws(() => r.cancelar("otro", f), /no es de este cliente/);
});
test("reposición y devolución", () => {
  const caso = () => { const r = nuevo(); return [r, pedir(r)]; };
  let [r, f] = caso(); const q = { folio: f, problema: "mal_estado", detalle: "llegó fría", lineas: [1] };
  assert.throws(() => r.reportar("otro", q), /no es de este/); assert.throws(() => r.reportar(T, { ...q, lineas: [99] }));
  r.reportar(T, q); assert.throws(() => r.reportar(T, q), /en revisión/);
  r.resolver(f, "reposicion"); let n = r.estado.pedidos.at(-1);
  assert.equal(n.estado, "cocina"); assert.equal(r.total(n), 0); assert.throws(() => r.resolver(f, "devolucion"));
  [r, f] = caso(); r.reportar(T, q); r.resolver(f, "devolucion"); n = r.estado.pedidos.at(-1);
  assert.equal(n.monto, 200); r.salir("Puerta 48"); r.yaCasi("Puerta 48"); r.entregado(n.folio); assert.match(ultimo(r), /devolución de \$200/);
  assert.equal(r.cliente(T).entregados.length, 1);
  [r, f] = caso(); r.estado.pedidos[0].entregadoEn -= 4 * 3600e3; assert.throws(() => r.reportar(T, q), /más de 3 horas/);
});
test("el menú en imagen existe y se manda", async () => {
  const { existsSync } = await import("node:fs");
  for (const f of [...real.menuImagenes, real.logo]) assert.ok(existsSync(new URL("../" + f, import.meta.url)), f);
  const r = nuevo(); r.recibir(T, "hola"); r.enviarMenu(T);
  assert.equal(r.chat(T).mensajes.at(-1).imagenes.length, 2); assert.match(historial(r, T)[1].content, /^\[Menú enviado/);
});
test("horario: el agente recibe una sola instrucción, según lo que puso cocina", () => {
  const r = nuevo(); r.ahora = () => new Date("2026-01-04T23:00:00-06:00"); // domingo en la noche
  const ve = () => instrucciones(r) + historial(r, T).at(-1).content; r.recibir(T, "hola");
  assert.match(ve(), /lunes a sábado/); assert.match(ve(), /, CERRADO/);
  r.cambiarHorario("abierto"); assert.doesNotMatch(ve(), /lunes a sábado|CERRADO|Si está cerrado/); assert.match(ve(), /ABIERTO: toma todos/);
  const pasar = herramientas(r, T, {}).find((h) => h.name === "pasar_a_humano").execute;
  assert.throws(() => pasar({ motivo: "Quiere pedir pero está cerrado" }), /abierto ahora/); assert.equal(r.chat(T).humano, null);
  pasar({ motivo: "Es alérgica a la nuez" }); assert.ok(r.chat(T).humano);
  r.cambiarHorario("cerrado"); assert.doesNotMatch(ve(), /lunes a sábado|ABIERTO/); assert.match(ve(), /no hay servicio/);
});

test("menú original: ids únicos, precios y opciones válidos", () => {
  const lista = Object.values(real.menu).flat();
  assert.equal(new Set(lista.map(([id]) => id)).size, lista.length);
  for (const [id, nombre, precio, , ops = []] of lista) { assert.ok(nombre && precio > 0, id); for (const o of ops) assert.ok((o.varias ?? o).length > 1, id); }
  for (const k of Object.keys(real.servicio)) assert.ok(real.menu[k], k);
  assert.match(instrucciones(nuevo(real)), /## Desayunos \(solo de 8:30 a 12:30\)[\s\S]*suizos-pollo \| Chilaquiles suizos con pollo \| \$122/);
});
test("desayunos y comidas, cada quien a su hora", () => {
  const r = nuevo(real, "08:29"), a = (h) => { r.ahora = () => new Date(`2026-12-23T${h}:00-06:00`); }, des = [{ id: "molletes", cantidad: 1 }], com = [{ id: "bolonesa", cantidad: 1 }];
  assert.equal(r.abierto(), false); a("08:30"); assert.equal(r.abierto(), true);
  r.recibir(T, "hola"); r.agregar(T, des); assert.throws(() => r.agregar(T, com), /solo se sirve de 12:30 a 16:00/);
  assert.match(historial(r, T).at(-1).content, /no se sirve: Comidas de 12:30 a 16:00; Pastas/); r.enviarMenu(T); assert.match(ultimo(r), /no hay comidas de 12:30 a 16:00 ni pastas/);
  r.datos(T, { nombre: "Ana", punto: "Puerta 48", paga_con: 100 });
  a("12:40"); r.agregar("y", com); assert.throws(() => r.agregar(T, des), /8:30 a 12:30/); r.enviarResumen(T); // lo empezó a tiempo
  a("12:45"); assert.throws(() => r.enviarResumen(T), /ya no se sirve/);
  r.cambiarHorario("abierto"); r.agregar(T, [...des, ...com]); assert.doesNotMatch(instrucciones(r), /solo de/); assert.doesNotMatch(historial(r, T).at(-1).content, /no se sirve/);
});
test("dos guarniciones, y se pueden repetir", () => {
  const r = nuevo(real, "13:00"), con = (...o) => r.agregar(T, [{ id: "arrachera", cantidad: 1, opciones: o }]).lineas.at(-1).opciones;
  assert.throws(() => con("arroz blanco"), /se eligen 2/); assert.throws(() => con("arroz blanco", "verdura asada", "ensalada de la casa"), /se eligen 2/);
  assert.deepEqual(con("Arroz blanco", "verdura asada"), ["arroz blanco", "verdura asada"]); assert.deepEqual(con("arroz blanco", "arroz blanco"), ["arroz blanco", "arroz blanco"]);
});
test("si cambia el menú, el carrito a medias se limpia", () => {
  const r = nuevo(); lleno(r); const v = r.borrador(T).version, r2 = new Restaurante(real, JSON.parse(JSON.stringify(r.estado)), a("10:00"));
  assert.equal(r2.borrador(T).lineas.length, 0); assert.ok(r2.borrador(T).version > v); assert.ok(r2.ver(T).falta.includes("productos"));
});

test("a domicilio: mide la distancia, cobra el envío y respeta el límite", () => {
  const r = nuevo(real, "13:00"), h = () => Object.fromEntries(herramientas(r, T, {}).map((x) => [x.name, x])), en = (lat) => r.recibirUbicacion(T, { latitude: lat, longitude: -101.7 });
  assert.ok(!h().pedir_ubicacion); assert.match(instrucciones(r), /Solo se entrega en esas puertas/); assert.throws(() => r.datos(T, { direccion: "Roble 12" }), /no válido/);
  assert.throws(() => r.configurarDomicilio({ radio: 2 }), /marca dónde/); assert.throws(() => r.configurarDomicilio({ centro: { lat: 200, lng: 0 } }), /no válida/);
  r.configurarDomicilio({ centro: { lat: 21.1, lng: -101.7 }, radio: 2, costo: 20 }); assert.match(instrucciones(r), /hasta 2 km del restaurante, con envío de \$20/);
  h().pedir_ubicacion.execute({ nota: "Va una lasaña." }); assert.equal(r.chat(T).mensajes.at(-1).ubicacion, true);
  r.agregar(T, [{ id: "lasana", cantidad: 1 }]); r.datos(T, { nombre: "Ana", direccion: "Roble 12, Los Paraísos", referencia: "portón azul", paga_con: 500 });
  assert.throws(() => r.enviarResumen(T), /su ubicación/);
  en(21.13); assert.match(r.chat(T).mensajes.at(-1).texto, /3\.3 km, no llegamos/); assert.throws(() => r.enviarResumen(T), /solo se llega a 2 km/);
  en(21.11); assert.match(r.chat(T).mensajes.at(-1).texto, /1\.1 km, sí llegamos/); r.enviarResumen(T); assert.match(ultimo(r), /Envío: \$20[\s\S]*Total: \$205\nEntrega: Roble 12, Los Paraísos, portón azul/);
  r.confirmar(T, r.borrador(T).version); const f = r.estado.pedidos[0].folio; r.aceptar(f); r.listo(f);
  assert.deepEqual(r.porPunto("listo").filter((g) => g.pedidos.length).map((g) => g.punto), ["Domicilio " + f]);
  assert.equal(r.salir("Puerta 48").length, 0); r.salir("Domicilio " + f); assert.match(ultimo(r), /Va hacia Roble 12/); r.yaCasi("Domicilio " + f); r.entregado(f);
  r.olvidar(T); assert.doesNotMatch(JSON.stringify(r.estado.pedidos), /Roble|21\.11|portón/);
});
test("a domicilio: volver al hospital quita el envío, y la ubicación vieja no vale", () => {
  const r = nuevo(real, "13:00"); r.configurarDomicilio({ centro: { lat: 21.1, lng: -101.7 }, radio: 2, costo: 20 });
  r.recibirUbicacion(T, { latitude: 21.1, longitude: -101.7 }); r.agregar(T, [{ id: "lasana", cantidad: 1 }]);
  assert.equal(r.datos(T, { punto: "Domicilio", direccion: "Roble 12" }).total, 205); assert.equal(r.datos(T, { punto: "Puerta 51" }).total, 185); assert.equal(r.borrador(T).direccion, null);
  r.chat(T).ubicacion.hora -= 7 * 3600e3; assert.equal(r.datos(T, { punto: "Domicilio" }).ubicacion, null);
  r.configurarDomicilio({ radio: 0 }); assert.throws(() => r.enviarResumen(T), /solo se lleva a las puertas/);
});
