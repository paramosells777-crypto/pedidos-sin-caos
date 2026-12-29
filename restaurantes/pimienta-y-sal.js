// Configuración de un restaurante. Para agregar otro, copia este archivo y cambia los datos.
// Después de cambiar el menú: node herramientas/generar-menu.mjs pimienta-y-sal
// Producto: [id, nombre, precio, descripción, opciones, nota interna para el agente]
// opciones: cada grupo es una elección obligatoria; { varias: [...] } permite elegir más de una.
const SALSA = ["salsa verde", "salsa roja"];

export default {
  id: "pimienta-y-sal",
  nombre: "Pimienta y Sal",
  logo: "logos/pimienta-y-sal.svg",
  prefijo: "P",
  zona: "Los Paraísos, León, Guanajuato",
  puntos: ["Puerta 51", "Puerta 48", "Puerta T1"], // tres puertas del mismo hospital
  // dias: 0 = domingo ... 6 = sábado
  horario: { dias: [1, 2, 3, 4, 5, 6], diasTexto: "lunes a sábado", abre: 8, cierra: 16, zonaHoraria: "America/Mexico_City" },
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
  paginasMenu: [
    ["Almuerzos", ["Chilaquiles", "Huevos y antojitos", "Molletes", "Sándwiches", "Tortas", "Bebidas"]],
    ["Comidas", ["Cortes y carnes", "Hamburguesas", "Pollo, pescado y más", "Sopas, ensaladas y pastas", "Para compartir", "Postres"]],
  ],
  menuImagenes: ["menus/pimienta-y-sal-1.png", "menus/pimienta-y-sal-2.png"],
  menuPdf: "menus/pimienta-y-sal.pdf",

  menu: {
    "Chilaquiles": [
      ["chil-pollo", "Chilaquiles con pollo", 85, "Crema, queso y cebolla", [SALSA]],
      ["chil-arrachera", "Chilaquiles de arrachera", 125, "Con frijoles refritos", [SALSA]],
      ["chil-huevo", "Chilaquiles con huevo", 80, "", [SALSA, ["huevo estrellado", "huevo revuelto"]]],
      ["chil-divorciados", "Chilaquiles divorciados", 85, "Mitad verde, mitad roja, con huevo"],
      ["chil-cecina", "Chilaquiles con cecina", 115, "Crema, queso y cebolla morada", [SALSA]],
    ],
    "Huevos y antojitos": [
      ["huevos-gusto", "Huevos al gusto", 65, "", [["a la mexicana", "con jamón", "estrellados"]]],
      ["huevos-rancheros", "Huevos rancheros", 75, "Salsa ranchera y frijoles"],
      ["machaca", "Machaca con huevo", 105, "Con frijoles y tortillas"],
      ["huevos-chorizo", "Huevos con chorizo", 80, "Con frijoles y tortillas"],
      ["suizas", "Suizas", 95, "Rellenas de pollo, gratinadas"],
      ["enchiladas", "Enchiladas", 90, "Con pollo, crema y queso", [["verdes", "rojas"]]],
      ["enfrijoladas", "Enfrijoladas", 75, "Con queso y crema"],
      ["enfrijoladas-huevo", "Enfrijoladas con huevo", 95, "Con queso y crema; incluye $20 del huevo"],
      ["enfrijoladas-pollo", "Enfrijoladas con pollo", 95, "Con queso y crema; incluye $20 del pollo"],
      ["tamales", "Tamales (3 pzas)", 65, "", [{ varias: ["rojos", "verdes", "rajas"] }, ["atole", "café"]]],
      ["pancakes", "Pancakes", 70, "Con miel y fruta"],
    ],
    "Molletes": [
      ["mollete-sencillo", "Molletes sencillos", 60, "Frijoles, queso gratinado, pico de gallo"],
      ["mollete-chorizo", "Molletes con chorizo", 75, ""],
      ["mollete-arrachera", "Molletes con arrachera", 105, ""],
    ],
    "Sándwiches": [
      ["sand-jamon", "Sándwich de jamón y queso", 65, "Con papas a la francesa"],
      ["sand-pollo", "Sándwich de pollo", 80, "Pechuga a la plancha, lechuga, jitomate"],
      ["sand-club", "Club sándwich", 95, "Pollo, jamón, tocino y queso"],
      ["sand-pavo", "Sándwich de pavo con aguacate", 85, ""],
    ],
    "Tortas": [
      ["torta-milanesa", "Torta de milanesa", 85, "Aguacate y frijoles", [["res", "pollo"]]],
      ["torta-cubana", "Torta cubana", 100, "Milanesa, jamón, salchicha, huevo y queso"],
      ["torta-pierna", "Torta de pierna", 85, "Con queso y chiles en vinagre"],
    ],
    "Bebidas": [
      ["cafe", "Café", 30, "", [["americano", "de olla"]]],
      ["chocolate", "Chocolate caliente", 45, ""],
      ["jugo-naranja", "Jugo de naranja natural", 50, ""],
      ["licuado", "Licuado", 55, "", [["plátano", "fresa", "mamey"]]],
      ["agua", "Agua fresca", 35, "", [["jamaica", "horchata", "limón"]]],
      ["refresco", "Refresco", 30, "", [], "Pregunta cuál y anótalo en notas"],
    ],
    "Cortes y carnes": [
      ["arrachera", "Arrachera 300 g", 220, "Papa al horno, frijoles charros y tortillas"],
      ["filete-res", "Filete de res", 195, "Puré de papa y salsa de champiñones"],
      ["filete-mexicana", "Filete a la mexicana", 185, "Con arroz y frijoles"],
      ["filete-empanizado", "Filete empanizado", 170, "Ensalada y papas a la francesa"],
      ["filete-chipotle", "Filete al chipotle", 200, "Con arroz"],
      ["tampiquena", "Tampiqueña", 235, "Arrachera, enchilada, guacamole y frijoles"],
      ["cecina", "Cecina enchilada", 160, "Nopales, guacamole y frijoles"],
      ["costillas", "Costillas BBQ", 210, "Papas gajo y ensalada de col"],
      ["bistec-mexicana", "Bistec a la mexicana", 140, "Arroz, frijoles y tortillas"],
    ],
    "Hamburguesas": [
      ["hamb-clasica", "Hamburguesa clásica", 110, "180 g, queso y papas a la francesa"],
      ["hamb-tocino", "Hamburguesa con tocino", 130, "Cheddar y salsa BBQ"],
      ["hamb-arrachera", "Hamburguesa de arrachera", 150, "Queso Oaxaca, aguacate y chipotle"],
      ["hamb-mexicana", "Hamburguesa mexicana", 135, "Chorizo, frijoles, jalapeño y aguacate"],
      ["hamb-pollo", "Hamburguesa de pollo", 105, "", [["empanizada", "a la plancha"]]],
    ],
    "Pollo, pescado y más": [
      ["pechuga", "Pechuga a la plancha", 125, "Arroz, ensalada y verduras"],
      ["mole", "Pollo en mole poblano", 130, "Arroz rojo y tortillas"],
      ["milanesa", "Milanesa", 135, "Arroz, frijoles y ensalada", [["res", "pollo"]]],
      ["chile-relleno", "Chile relleno", 120, "Queso, salsa de jitomate, arroz y frijoles"],
      ["fajitas", "Fajitas mixtas", 175, "Res, pollo y verduras con guacamole"],
      ["pescado-ajillo", "Filete de pescado al ajillo", 165, "Con arroz y ensalada"],
      ["camarones", "Camarones al mojo de ajo", 195, "Con arroz y ensalada"],
    ],
    "Sopas, ensaladas y pastas": [
      ["sopa-tortilla", "Sopa de tortilla", 65, "Aguacate, queso y chicharrón"],
      ["tlalpeno", "Caldo tlalpeño", 85, "Pollo, garbanzo y chipotle"],
      ["sopa-dia", "Sopa del día", 50, "", [["fideo", "arroz", "crema"]]],
      ["cesar", "Ensalada César con pollo", 100, ""],
      ["alfredo", "Pasta Alfredo con pollo", 120, ""],
    ],
    "Para compartir": [
      ["guacamole", "Guacamole con totopos", 65, ""],
      ["queso-fundido", "Queso fundido", 95, "", [["chorizo", "champiñones"]]],
      ["papas", "Papas a la francesa", 50, ""],
    ],
    "Postres": [
      ["flan", "Flan napolitano", 50, ""],
      ["arroz-leche", "Arroz con leche", 45, ""],
      ["pastel-chocolate", "Pastel de chocolate", 60, ""],
      ["hotcakes", "Hot cakes con cajeta", 65, ""],
    ],
  },
};
