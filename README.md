# Pedidos sin caos

- `restaurantes/`: un archivo por restaurante (menú, puntos de entrega, horario, pagos).
- `nucleo/pedidos.js`: reglas del pedido, sin IA.
- `nucleo/agente.js`: instrucciones y herramientas de Claude.
- `index.html`: demo con cliente, cocina y reparto. Usa Claude solo cuando se abre publicada en claude.ai.
- `menus/`: las imágenes del menú que recibe el cliente. Si cambia un precio, cámbialo en `restaurantes/` y también en la imagen.
- `npm test`: pruebas de las reglas y del servidor.

En la versión 2: transferencias y notas de voz.

## Servidor de WhatsApp

- `servidor/iniciar.js`: arranque. Lee las claves de `.env` (copia `.env.example`) o del panel del hosting. Uso: `npm install` y `npm start`.
- `servidor/web.js`: recibe los avisos de Meta en `/webhook` y sirve la pantalla de la tableta en `/cocina`, con clave.
- `servidor/local.js`: junta reglas, agente y envíos. Guarda antes de enviar; al reiniciar, manda lo que quedó pendiente.
- `servidor/reparto.js`: botones del repartidor. Inicia turno mandando cualquier mensaje al número del restaurante; WhatsApp solo deja escribirle durante 24 horas después de su último mensaje.
- `servidor/conexion.js`: al abrir la tableta conecta el servidor con la app de Meta (dirección de avisos, cuenta y permiso) y revisa Claude y el disco. Lo que falte sale en la tarjeta "Conexión".
- `servidor/privacidad.js`: aviso público en `/privacidad` y `/borrar-datos`. Debe describir lo que el sistema hace de verdad.
- `servidor/whatsapp.js`, `servidor/claude.js`, `servidor/almacen.js`: Meta, Claude y el archivo de datos.

El hosting debe estar siempre encendido, tener HTTPS y un disco que no se borre (`CARPETA_DATOS`). Debe correr una sola copia del servidor por restaurante. La carpeta de datos contiene teléfonos y conversaciones de clientes: no se comparte ni se sube a GitHub.

### Conectar el número de prueba de Meta

1. En developers.facebook.com crea una app con el caso de uso de WhatsApp. Meta da un número de prueba.
2. En la configuración de la API agrega como destinatarios los celulares de prueba (el del cliente y el del repartidor).
3. Copia los datos que pide `.env.example` al panel del hosting y arranca el servidor.
4. En la tableta abre `https://TU-DIRECCION/cocina` en Chrome y entra con la clave. No hace falta configurar el webhook en Meta: el servidor lo hace en ese momento, y cambia el token de 24 horas por uno de unos 60 días.
5. Publica la app en Meta. Sin publicar, Meta solo entrega las pruebas de su propio panel, no mensajes reales. Pide ícono (`imagenes/icono-app.png`), categoría, política de privacidad (`/privacidad`) y eliminación de datos (`/borrar-datos`).
6. Toca "Iniciar turno" y manda "hola" desde el celular del repartidor.

Varios restaurantes pueden usar la misma app de Meta, cada uno con su servidor: el segundo solo desvía los mensajes de su propia cuenta de WhatsApp Business.

Entregas a domicilio: empiezan apagadas. En la tableta, **Opciones → Entregas a domicilio**, se marca dónde está el restaurante y se elige la distancia máxima (en línea recta) y el costo de envío. El cliente comparte su ubicación con el botón de WhatsApp y el código mide la distancia; no usa ningún servicio de mapas.

Antes de abrir a clientes reales: número propio con token permanente, y llenar `responsable` y `domicilio` en el archivo del restaurante. Un repartidor que oculte su número en WhatsApp no se reconoce como repartidor.

Pendiente de probar con cuentas reales: Meta y Claude están simulados en `pruebas/servidor.test.js`.
