// Configuración de un restaurante. Para agregar otro, copia este archivo y cambia los datos.
// Si cambia un precio, cambia también las imágenes de `menuImagenes`: son las que ve el cliente.
// Producto: [id, nombre, precio, descripción, opciones, nota interna para el agente]
// opciones: cada grupo es una elección obligatoria; { varias: [...] } permite elegir más de una; con `cuantas`, exactamente ese número.
const SALSA = ["verdes", "rojos"], PREPARADO = ["empanizado", "al ajo", "a la diabla", "al ajillo"];
const GUARNICIONES = { varias: ["ensalada de la casa", "arroz blanco", "verdura asada", "pasta mantequilla"], cuantas: 2 };
const SABOR = "El sabor cambia cada día y no lo sabes: si piden uno, anótalo en notas y aclara que depende del día";
const CON_AGUA = "Incluye agua del día mediana";
const chilaquiles = (id, nombre, precios, descripcion, opciones) => ["", "huevo", "pollo", "arrachera"].map((con, i) =>
  [id + (con && "-" + con), `${nombre} ${con ? "con " + con : "sencillos"}`, precios[i], descripcion, opciones]);

export default {
  id: "pimienta-y-sal",
  nombre: "Pimienta y Sal",
  logo: "logos/pimienta-y-sal.svg",
  prefijo: "P",
  zona: "Los Paraísos, León, Guanajuato",
  puntos: ["Puerta 51", "Puerta 48", "Puerta T1"], // tres puertas del mismo hospital
  // dias: 0 = domingo ... 6 = sábado
  horario: { dias: [1, 2, 3, 4, 5, 6], diasTexto: "lunes a sábado", abre: "8:30", cierra: "16:00", zonaHoraria: "America/Mexico_City" },
  // Categorías que solo se sirven a ciertas horas. Las demás, todo el día.
  servicio: { "Desayunos": ["8:30", "12:30"], "Comidas": ["12:30", "16:00"], "Pastas": ["12:30", "16:00"] },
  pagos: ["efectivo"], // versión 2: agregar "transferencia"
  datosTransferencia: null,
  envio: 0,
  billetes: [20, 50, 100, 200, 500, 1000],
  cambioMaximo: 1000, // se acepta cualquier billete, hasta el de $1,000
  // POR CONFIRMAR con el restaurante:
  alertaPedido: { total: 1000, piezas: 15 }, // desde aquí, cocina ve "pedido grande"
  maxFaltas: 2, // bromas o pedidos no recogidos antes de pedir autorización
  reclamoHoras: 3, // tiempo para reportar un problema después de la entrega
  responsable: null, // para el aviso de privacidad: nombre completo o razón social del dueño
  domicilio: null, // para el aviso de privacidad: calle, número y colonia

  minutosAlerta: 15, // en la tableta, un pedido se marca si lleva más de esto
  menuImagenes: ["menus/pimienta-y-sal-menu-1.jpg", "menus/pimienta-y-sal-menu-2.jpg"],

  menu: {
    "Desayunos": [
      ["huevos", "Huevos al gusto (3 pz)", 118, `Con frijol, queso, cebolla y aguacate. ${CON_AGUA}`, [], `Pregunta cómo los quiere y anótalo en notas. ${SABOR}`],
      ["omelette", "Omelette", 137, `Con queso. ${CON_AGUA}`, [["tocino", "champiñones", "espinaca", "jamón"]], SABOR],
      ...chilaquiles("chil", "Chilaquiles", [90, 98, 115, 125], "Con frijol, queso, cebolla morada, cilantro y crema", [SALSA]),
      ...chilaquiles("suizos", "Chilaquiles suizos", [98, 103, 122, 135], "Con frijol, crema, queso panela, cebolla y cilantro"),
      ...chilaquiles("prensado", "Chilaquiles en salsa de chicharrón prensado", [98, 103, 122, 135], "Con frijol, crema, queso panela, cebolla y cilantro"),
      ["enchiladas-4", "Enchiladas suizas, orden de 4", 105, "Costra de queso, queso panela, cebolla morada, crema y cilantro"],
      ["enchiladas-6", "Enchiladas suizas, orden de 6", 128, "Costra de queso, queso panela, cebolla morada, crema y cilantro"],
      ["molletes", "Molletes gratinados sencillos", 62, "Con frijol, guacamole y salsa"],
      ["molletes-carne", "Molletes gratinados con tocino o jamón", 88, "Con frijol, guacamole y salsa", [["tocino", "jamón"]]],
      ["sand-aguacate", "Sándwich de aguacate en pan multigrano", 78],
      ["sand-pechuga", "Sándwich de pechuga de pollo en pan multigrano", 95],
      ["chilamolletes", "Chilamolletes gratinados", 98, "", [SALSA]],
      ["chilamolletes-suizos", "Chilamolletes gratinados suizos", 105],
      ["extra-pollo", "Extra de pollo para chilamolletes", 15, "", [], "Solo junto con chilamolletes"],
      ["extra-arrachera", "Extra de arrachera para chilamolletes", 25, "", [], "Solo junto con chilamolletes"],
      ["torta-milanesa", "Torta de milanesa de pollo", 70],
      ["quesibirria", "Quesibirria de res en tortilla de maíz", 40, "Precio por pieza", [["dorada", "blanda"]]],
      ["taco-birria", "Taco de birria de res", 28, "Precio por pieza", [["blando", "dorado"]]],
    ],
    "Bebidas": [
      ["refresco", "Refresco", 33, "", [], "Pregunta cuál y anótalo en notas"],
      ["agua-mineral", "Agua mineral", 35],
      ["jugo-valle", "Jugo del Valle", 33, "", [], "Pregunta el sabor y anótalo en notas"],
      ["cafe-olla", "Café de olla", 35],
      ["agua-litro", "Agua del día, 1 litro", 38, "", [], SABOR],
      ["agua-medio", "Agua del día, medio litro", 28, "", [], SABOR],
      ["te", "Té", 33, "", [["frío", "caliente"]]],
      ["preparado-litro", "Preparado con agua mineral, 1 litro", 60, "Manzana, arándanos, chía, nuez picada y limón"],
      ["preparado-medio", "Preparado con agua mineral, medio litro", 35, "Manzana, arándanos, chía, nuez picada y limón"],
    ],
    "Comidas": [
      ["tampiqueno", "Filete tampiqueño", 130, "180 g de arrachera, guacamole, frijol, arroz, 1 entomatada y 1 quesadilla"],
      ["pescado", "Filete de pescado", 138, "", [PREPARADO, GUARNICIONES]],
      ["arrachera", "Arrachera de faja 280 g", 170, "", [GUARNICIONES]],
      ["pechuga", "Pechuga de pollo asada 250 g", 140, "", [GUARNICIONES]],
      ["milanesa-pollo", "Milanesa de pollo empanizada 250 g", 145, "", [GUARNICIONES]],
      ["milanesa-res", "Milanesa de res empanizada 250 g", 155, "", [GUARNICIONES]],
      ["camarones", "Camarones (8 pz)", 148, "", [["empanizados", "al ajo", "a la diabla", "al ajillo", "a la mantequilla"], GUARNICIONES]],
      ["salmon", "Filete de salmón 220 g", 225, "", [GUARNICIONES]],
      ["atun", "Medallón de atún sellado 220 g", 205, "Con ajonjolí negro", [GUARNICIONES]],
      ["picana", "Picaña de res 280 g", 190, "", [GUARNICIONES]],
      ["ensalada", "Ensalada Pimienta y Sal sencilla", 88],
      ["ensalada-pollo", "Ensalada Pimienta y Sal con pollo", 148],
      ["ensalada-arrachera", "Ensalada Pimienta y Sal con arrachera", 155],
      ["aguachile", "Aguachile en salsa negra", 175],
      ["orden-arroz", "Orden de arroz", 60],
      ["orden-verdura", "Orden de verdura", 60, "", [["asada", "al vapor"]]],
      ["orden-ensalada", "Orden de ensalada", 60],
      ["orden-papas", "Orden de papas francesas", 60],
    ],
    "Pastas": [
      ["lasana", "Lasaña estilo italiana con ensalada", 185],
      ["pasta", "Pasta", 112, "", [["carbonara", "mantequilla", "arrabiata", "alfredo"]]],
      ["pasta-proteina", "Pasta con proteína", 148, "", [["carbonara", "mantequilla", "arrabiata", "alfredo"], ["pollo", "arrachera", "camarón"]]],
      ["bolonesa", "Pasta especial en salsa boloñesa", 158],
    ],
  },
};
