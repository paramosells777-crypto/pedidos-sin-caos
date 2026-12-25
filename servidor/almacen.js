// Guarda el estado de un restaurante en un archivo. Escribe aparte y renombra: un corte de luz no lo deja a medias.
import { mkdirSync, readFileSync, writeFileSync, renameSync, openSync, fsyncSync, closeSync } from "node:fs";
import { join } from "node:path";

export class Almacen {
  constructor(carpeta, id) {
    mkdirSync(carpeta, { recursive: true, mode: 0o700 });
    this.archivo = join(carpeta, id + ".json");
  }
  leer() {
    try { return JSON.parse(readFileSync(this.archivo, "utf8")); }
    catch (e) { if (e.code === "ENOENT") return undefined; throw e; } // un archivo dañado debe detener el arranque, no borrar los pedidos
  }
  guardar(estado) {
    const nuevo = this.archivo + ".nuevo";
    writeFileSync(nuevo, JSON.stringify(estado), { mode: 0o600 });
    const f = openSync(nuevo, "r+"); fsyncSync(f); closeSync(f);
    renameSync(nuevo, this.archivo);
  }
}
