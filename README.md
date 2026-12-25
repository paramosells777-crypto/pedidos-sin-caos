# Pedidos sin caos

- `restaurantes/`: un archivo por restaurante (menú, puntos de entrega, horario, pagos).
- `nucleo/pedidos.js`: reglas del pedido, sin IA.
- `nucleo/agente.js`: instrucciones y herramientas de Claude.
- `index.html`: demo con cliente, cocina y reparto. Usa Claude solo cuando se abre publicada en claude.ai.
- `menus/`: imágenes y PDF del menú. Se generan con `node herramientas/generar-menu.mjs pimienta-y-sal`; hay que hacerlo cada vez que cambie el menú.
- `npm test`: pruebas de las reglas.

Pendiente: servidor de WhatsApp con base de datos; en la versión 2, transferencias.
