// El agente: Claude conversa y solo puede actuar con las herramientas de nucleo/agente.js.
import Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { instrucciones, historial, herramientas } from "../nucleo/agente.js";

export function crearAgente({ clave, cliente = new Anthropic({ apiKey: clave, timeout: 45000 }), modelo = "claude-haiku-5-5" } = {}) {
  // Regresa el texto para el cliente, o null si el sistema ya le contestó. `alCambiar` corre después de cada herramienta.
  return async function responder(r, tel, alCambiar = () => {}) {
    const turno = {};
    const tools = herramientas(r, tel, turno).map(({ execute, ...h }) => betaTool({
      ...h,
      run: (i) => { try { const x = execute(i ?? {}); return typeof x === "string" ? x : JSON.stringify(x); } finally { alCambiar(); } },
    }));
    const messages = historial(r, tel);
    // Los datos del sistema van con rol de sistema: así el cliente no puede hacerse pasar por ellos.
    if (messages.length > 1 && messages.at(-2).role === "user") messages.at(-1).role = "system";
    const fin = await cliente.beta.messages.toolRunner({
      model: modelo, max_tokens: 16000, output_config: { effort: "low" }, max_iterations: 10, thread: false,
      system: [{ type: "text", text: instrucciones(r), cache_control: { type: "ephemeral" } }], // las reglas y el menú no cambian: se cobran mucho más barato
      tools, messages,
    });
    if (turno.silencio) return null;
    const texto = fin.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    if (fin.stop_reason !== "end_turn" || !texto) throw new Error("Claude terminó sin respuesta: " + fin.stop_reason);
    return texto;
  };
}
