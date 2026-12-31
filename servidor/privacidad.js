// Aviso de privacidad y cómo borrar los datos. Meta lo pide para publicar la app.
// Describe lo que el sistema hace de verdad: si cambia lo que se guarda o quién lo recibe, hay que cambiarlo aquí.
import { esc } from "../nucleo/vista-cocina.js";

export const privacidad = (c) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aviso de privacidad · ${esc(c.nombre)}</title><link rel="stylesheet" href="/estilos.css"></head>
<body><header><div><img src="/logo.svg" alt=""><h1>${esc(c.nombre)}</h1></div></header><main style="display:block;max-width:680px;margin:0 auto;padding:24px 16px 48px;width:100%;flex:none">
<h2 style="font-size:32px">Aviso de privacidad</h2>
<p class="dim">${esc(c.nombre)}, ${esc(c.zona)}. Diciembre de 2026.</p>
<p>Aquí explicamos qué hacemos con tus datos cuando nos haces un pedido por WhatsApp.</p>
<h3>Quién responde por tus datos</h3>
<p>${esc(c.responsable ?? c.nombre)}, con domicilio en ${esc(c.domicilio ?? c.zona)}.</p>
<h3>Qué datos guardamos</h3>
<ul><li>Tu número de WhatsApp. Si lo tienes oculto, la clave que WhatsApp nos da en su lugar.</li><li>El nombre que nos das y la puerta o seña donde recibes.</li><li>Si pides a domicilio, tu dirección y la ubicación que nos compartes. Con ella medimos si llegamos hasta ahí.</li><li>Tus pedidos, con cuánto pagas y los problemas que nos reportas.</li><li>Los mensajes y fotos que nos mandas. Si nos cuentas de una alergia o una dieta, solo la usamos para preparar tu comida.</li></ul>
<p>Los guardamos hasta que nos pidas borrarlos.</p>
<h3>Para qué los usamos</h3>
<ul><li>Tomar, preparar, entregar y cobrar tu pedido, y avisarte cómo va.</li><li>Resolver reclamos y devoluciones.</li><li>Reconocerte cuando vuelves a escribir y detectar pedidos falsos.</li></ul>
<p>No los vendemos ni los usamos para mandarte publicidad.</p>
<h3>Quién más los recibe</h3>
<ul><li>WhatsApp (Meta), que lleva los mensajes.</li><li>Anthropic, la empresa del asistente de inteligencia artificial que lee la conversación para contestarte.</li><li>El servicio de internet donde funciona este sistema.</li><li>El repartidor, que ve tu nombre, la puerta o tu dirección y ubicación, tu pedido y los mensajes que le mandes por aquí.</li></ul>
<h3 id="borrar">Cómo borrar, ver o corregir tus datos</h3>
<p>Escribe “quiero borrar mis datos” al mismo WhatsApp donde haces tus pedidos. Te contesta una persona del restaurante y te confirma por ahí. De la misma forma puedes pedir verlos, corregirlos o que dejemos de usarlos.</p>
<p>Borramos tu número, tu nombre, tus señas, tu dirección, tu ubicación y toda la conversación. De tus pedidos solo quedan los productos, los importes, la puerta (o que fue a domicilio) y la hora, sin nada que diga que son tuyos. Si tienes un pedido en camino, lo hacemos en cuanto lo recibas.</p>
<h3>Cambios</h3>
<p>Si este aviso cambia, lo publicamos en esta misma página.</p>
</main></body></html>`;
