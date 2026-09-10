import fs from "fs";
import path from "path";

const SRC_DIR = path.resolve("src");
const EXTENSIONS = [".jsx", ".js", ".tsx", ".ts"];
const IMPORT_REGEX = /(?:import|export)(?:[^'"]*?from)?\s*['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\)/g;

let errores = 0;

function resolverCandidatos(basePath) {
  const candidatos = [basePath];
  for (const ext of EXTENSIONS) {
    candidatos.push(basePath + ext);
    candidatos.push(path.join(basePath, "index" + ext));
  }
  return candidatos;
}

function nombreRealCoincide(rutaCompleta) {
  const dir = path.dirname(rutaCompleta);
  const nombreEsperado = path.basename(rutaCompleta);
  if (!fs.existsSync(dir)) return null;
  const entradasReales = fs.readdirSync(dir);
  if (entradasReales.includes(nombreEsperado)) return true;
  const coincidenciaInsensible = entradasReales.find(
    (n) => n.toLowerCase() === nombreEsperado.toLowerCase(),
  );
  return coincidenciaInsensible ? coincidenciaInsensible : null;
}

function revisarArchivo(filePath) {
  const contenido = fs.readFileSync(filePath, "utf-8");
  const dirActual = path.dirname(filePath);
  let match;

  while ((match = IMPORT_REGEX.exec(contenido)) !== null) {
    const importPath = match[1] || match[2];
    if (!importPath) continue;
    if (!importPath.startsWith(".") && !importPath.startsWith("@/")) continue;

    let basePath;
    if (importPath.startsWith("@/")) {
      basePath = path.join(SRC_DIR, importPath.slice(2));
    } else {
      basePath = path.resolve(dirActual, importPath);
    }

    const candidatos = resolverCandidatos(basePath);
    let encontrado = false;
    let sugerenciaMalCase = null;

    for (const candidato of candidatos) {
      const resultado = nombreRealCoincide(candidato);
      if (resultado === true) {
        encontrado = true;
        break;
      }
      if (typeof resultado === "string" && !sugerenciaMalCase) {
        sugerenciaMalCase = { intentado: path.basename(candidato), real: resultado, dir: path.dirname(candidato) };
      }
    }

    if (!encontrado) {
      errores++;
      if (sugerenciaMalCase) {
        console.log(
          `❌ ${path.relative(".", filePath)}\n   import "${importPath}" — escribiste "${sugerenciaMalCase.intentado}" pero el archivo real es "${sugerenciaMalCase.real}"\n`,
        );
      } else {
        console.log(
          `⚠️  ${path.relative(".", filePath)}\n   import "${importPath}" — no se encontró ningún archivo que coincida (puede ser un paquete externo, ignora si es así)\n`,
        );
      }
    }
  }
}

function recorrerCarpeta(dir) {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const rutaCompleta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) {
      if (entrada.name === "node_modules") continue;
      recorrerCarpeta(rutaCompleta);
    } else if (EXTENSIONS.includes(path.extname(entrada.name))) {
      revisarArchivo(rutaCompleta);
    }
  }
}

console.log("🔍 Revisando mayúsculas/minúsculas en imports...\n");
recorrerCarpeta(SRC_DIR);

if (errores === 0) {
  console.log("✅ No se encontraron problemas de mayúsculas/minúsculas en los imports.");
} else {
  console.log(`\n❌ Se encontraron ${errores} problema(s). Corrígelos antes de hacer push.`);
  process.exit(1);
}