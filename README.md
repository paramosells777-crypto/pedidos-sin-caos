# Pedidos sin caos

- `restaurantes/`: un archivo por restaurante (menú, puntos de entrega, horario, pagos).
- `nucleo/pedidos.js`: reglas del pedido, sin IA.
- `nucleo/agente.js`: instrucciones y herramientas de Claude.
- `index.html`: demo con cliente, cocina y reparto. Usa Claude solo cuando se abre publicada en claude.ai.
- `menus/`: imágenes y PDF del menú. Se generan con `node herramientas/generar-menu.mjs pimienta-y-sal`; hay que hacerlo cada vez que cambie el menú.
- `npm test`: pruebas de las reglas.

Pendiente: servidor de WhatsApp con base de datos; en la versión 2, transferencias.

## Servidor de WhatsApp

- `servidor/iniciar.js`: arranque. Lee las claves de `.env` (copia `.env.example`) o del panel del hosting. Uso: `npm install` y `npm start`.
- `servidor/web.js`: recibe los avisos de Meta en `/webhook` y sirve la pantalla de la tableta en `/cocina`, con clave.
- `servidor/local.js`: junta reglas, agente y envíos. Guarda antes de enviar; al reiniciar, manda lo que quedó pendiente.
- `servidor/reparto.js`: botones del repartidor. Inicia turno mandando cualquier mensaje al número del restaurante; WhatsApp solo deja escribirle durante 24 horas después de su último mensaje.
- `servidor/whatsapp.js`, `servidor/claude.js`, `servidor/almacen.js`: Meta, Claude y el archivo de datos.

El hosting debe estar siempre encendido, tener HTTPS y un disco que no se borre (`CARPETA_DATOS`). Debe correr una sola copia del servidor por restaurante. La carpeta de datos contiene teléfonos y conversaciones de clientes: no se comparte ni se sube a GitHub.

### Conectar el número de prueba de Meta

1. En developers.facebook.com crea una app de tipo empresa y agrega WhatsApp. Meta da un número de prueba.
2. En la configuración de la API agrega como destinatarios los celulares de prueba (el del cliente y el del repartidor).
3. Copia los datos que pide `.env.example` al panel del hosting y arranca el servidor.
4. En la configuración del webhook pon `https://TU-DIRECCION/webhook` y el mismo `WHATSAPP_VERIFY_TOKEN`. Suscríbete al campo `messages`.
5. En la tableta abre `https://TU-DIRECCION/cocina` en Chrome, entra con la clave y toca "Iniciar turno".

Pendiente de probar con cuentas reales: Meta y Claude están simulados en `pruebas/servidor.test.js`.
