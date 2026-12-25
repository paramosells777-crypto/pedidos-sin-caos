// Genera el menú (imágenes y PDF) desde la configuración, para que los precios siempre coincidan con los del agente.
// Uso: node herramientas/generar-menu.mjs pimienta-y-sal
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const raiz = new URL("../", import.meta.url);
const { default: c } = await import(new URL(`restaurantes/${process.argv[2]}.js`, raiz));
const adorno = (f, tipo) => `data:${tipo};base64,${readFileSync(new URL(`adornos/${f}`, raiz)).toString("base64")}`;
// Imágenes repetidas y no un fondo: como fondo, el PDF pesa 100 veces más.
const tira = (f, clase, veces) => `<div class="${clase}">${`<img src="${adorno(f, "image/svg+xml")}">`.repeat(veces)}</div>`;
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const opciones = (ops = []) => ops.map((o) => mayus((o.varias ?? o).join(" / "))).join(". ");
const producto = ([, n, p, d, o]) => { const t = [opciones(o), d].filter(Boolean).join(". "); return `<li><div><b>${n}</b>${t ? `<small>${t}</small>` : ""}</div><i>$${p}</i></li>`; };
const pagina = ([titulo, cats]) => `<section><header><h1>${c.nombre}</h1><p>${titulo}</p></header>${tira("papel-picado.svg", "papel", 3)}<main>${cats.map((k) => `<article><h2>${k}</h2><ul>${c.menu[k].map(producto).join("")}</ul></article>`).join("")}</main>${tira("talavera.svg", "talavera", 27)}
<footer>Pide escribiendo aquí mismo. Entrega${c.envio ? "" : " sin costo"} en ${c.puntos.join(", ")}.<br>${mayus(c.horario.diasTexto)}, de ${c.horario.abre}:00 a ${c.horario.cierra}:00. Pago en ${c.pagos.join(" o ")}.</footer></section>`;
const html = `<!DOCTYPE html><meta charset="utf-8"><style>@font-face{font-family:Sancreek;src:url(${adorno("sancreek.woff2", "font/woff2")})}.papel,.talavera{display:flex;overflow:hidden;height:66px}.papel img{flex:none;width:450px}.talavera{height:40px}.talavera img{flex:none;width:40px}h1,h2,header p{font-family:Sancreek;font-weight:400!important}*{box-sizing:border-box}body{margin:0;font:22px/1.25 Archivo,"Liberation Sans",Arial,sans-serif;color:#3a1f14}
section{width:1080px;background:#fff6dc;break-after:page;break-inside:avoid}section:last-child{break-after:auto}header{background:#c9145a;color:#fff;padding:26px 36px;display:flex;justify-content:space-between;align-items:baseline}
h1{font-size:76px;margin:0}header p{margin:0;font-size:50px}main{columns:2;column-gap:40px;padding:20px 36px 8px}article{break-inside:avoid;margin-bottom:22px}
h2{background:#007a75;color:#fff;font-size:36px;line-height:1.1;margin:0 0 4px;padding:7px 14px;border-radius:8px}ul{list-style:none;margin:0;padding:0}li{display:flex;justify-content:space-between;gap:14px;padding:8px 4px;border-bottom:2px solid #ecd9ae}
b{font-size:25px}small{display:block;font-size:20px;color:#6b4d3e}i{font:700 27px Arial;color:#c9145a}footer{background:#f9a825;padding:18px 36px;font-size:23px;font-weight:600;text-align:center}</style>${c.paginasMenu.map(pagina).join("")}`;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1500 } });
await p.setContent(html); await p.evaluate(async () => { await document.fonts.ready; for (const s of document.querySelectorAll("section")) s.style.height = Math.ceil(s.getBoundingClientRect().height) + "px"; });
const s = p.locator("section"), alto = await s.evaluateAll((x) => Math.max(...x.map((e) => e.offsetHeight)));
for (const [i, f] of c.menuImagenes.entries()) await s.nth(i).screenshot({ path: fileURLToPath(new URL(f, raiz)) });
await p.pdf({ path: fileURLToPath(new URL(c.menuPdf, raiz)), width: "1080px", height: `${alto + 2}px`, printBackground: true });
await b.close();
