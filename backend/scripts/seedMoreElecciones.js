/**
 * ═══════════════════════════════════════════════════════════════════════
 * seedEleccionesCaricaturas.js — Nuevas elecciones de prueba para VoteSecure
 * Ubicación sugerida: backend/scripts/seedEleccionesCaricaturas.js
 * Ejecutar con:  node scripts/seedEleccionesCaricaturas.js   (desde backend/)
 * Modo simulación (no toca la BD):  node scripts/seedEleccionesCaricaturas.js --dry-run
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Qué hace este script (es ADITIVO, no borra nada de la base de datos):
 *
 *  - Crea 8 TIPOS DE ELECCIÓN distintos.
 *  - Crea 6 ELECCIONES nuevas, cada una asociada a uno de esos 8 tipos
 *    (quedan 2 tipos de elección disponibles en el catálogo sin usar
 *    todavía, listos para futuras elecciones).
 *  - Crea 5 CANDIDATOS nuevos por cada elección (30 candidatos en total),
 *    ninguno repetido de los que ya existen en los otros seeds.
 *  - Crea 60 CIUDADANOS nuevos ("activo", listos para iniciar sesión),
 *    la cantidad necesaria para que, con la distribución de votos usada,
 *    cada una de las 6 elecciones quede con un 1°, 2°, 3°, 4° y 5° lugar
 *    completamente distintos y sin empates.
 *  - Hace votar a los 60 ciudadanos nuevos en las 6 elecciones nuevas
 *    (360 votos en total), rotando quién queda de primero en cada
 *    elección para que los resultados no se repitan siempre igual.
 *  - Las fotos de perfil (candidatos y ciudadanos) usan avatares tipo
 *    CARICATURA / dibujo animado 2D (servicio público DiceBear), en vez
 *    de fotos "reales" como en los seeds anteriores.
 *
 * Todas las contraseñas se guardan con el mismo hash (bcrypt, 12 rounds)
 * que usa authController.js, así que el login real de la app funciona
 * sin cambios.
 *
 * Este script usa cédulas/emails con un rango (OFFSET) distinto al de
 * seedDemo.js (0-73) y seedMoreElecciones.js (1000-1039), para que nunca
 * choquen entre sí.
 */

/**SCRIPS PARA INSERTAR DATOS EN LA BASE DE DATOS DE EJEMPLO SE PUEDEN BORAR DESPUES DE QUE CUMPLAN SU FUNCION DE INSERTAR LOS DATOS DE EJEMPLO */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

import Usuario from "../models/Usuario.js";
import Eleccion from "../models/Eleccion.js";
import TipoEleccion from "../models/TipoEleccion.js";
import Voto from "../models/Voto.js";
import VotoAnonimo from "../models/VotoAnonimo.js";

dotenv.config();

const DRY_RUN = process.argv.includes("--dry-run");

// ═══════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════

// Rango reservado para este script: cédulas 10000000000+3000 en adelante.
// Candidatos:  3000-3029 (30 candidatos)
// Ciudadanos:  3100-3159 (60 ciudadanos)
const OFFSET_CANDIDATOS = 3000;
const OFFSET_CIUDADANOS = 3100;

const cedula = (n) => String(10000000000 + n);
const hash = async (plain) => bcrypt.hash(plain, 12);
const slug = (s) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");

function fecha(dia, mes, anio) {
  return new Date(Date.UTC(anio, mes - 1, dia));
}

const PAISES = [
  { nombre: "Colombia", cod: "57" },
  { nombre: "México", cod: "52" },
  { nombre: "Argentina", cod: "54" },
  { nombre: "Chile", cod: "56" },
  { nombre: "Perú", cod: "51" },
  { nombre: "Ecuador", cod: "593" },
  { nombre: "Venezuela", cod: "58" },
  { nombre: "Uruguay", cod: "598" },
  { nombre: "Panamá", cod: "507" },
  { nombre: "Bolivia", cod: "591" },
  { nombre: "Paraguay", cod: "595" },
  { nombre: "Guatemala", cod: "502" },
  { nombre: "España", cod: "34" },
  { nombre: "República Dominicana", cod: "1809" },
  { nombre: "Costa Rica", cod: "506" },
];

const telefono = (paisIdx, n) => {
  const pais = PAISES[paisIdx % PAISES.length];
  const suscriptor = String(700000000 + n).padStart(9, "0");
  return `+${pais.cod}${suscriptor}`;
};

/**
 * Avatares tipo CARICATURA / dibujo animado (2D), generados con DiceBear
 * (servicio público, sin necesidad de API key). No son fotos reales de
 * personas: son ilustraciones estilizadas, ideales para datos ficticios.
 *
 * - "adventurer"  → estilo caricatura/aventurero con más detalle (candidatos)
 * - "avataaars"   → estilo cartoon clásico, plano, muy usado (ciudadanos)
 *
 * Cada avatar es determinístico según la "semilla" (seed), así que el
 * mismo nombre siempre genera el mismo dibujo.
 */
const avatarCaricatura = (seed, estilo = "adventurer") =>
  `https://api.dicebear.com/7.x/${estilo}/svg?seed=${encodeURIComponent(seed)}`;

// ═══════════════════════════════════════════════════════════════════════
// 8 TIPOS DE ELECCIÓN (solo 6 se usan de inmediato en elecciones reales;
// los otros 2 quedan disponibles en el catálogo para el futuro)
// ═══════════════════════════════════════════════════════════════════════

const TIPOS_ELECCION = [
  "Elección de Alcalde Menor (Comuna)",
  "Elección de Personero Estudiantil",
  "Elección de Junta de Copropietarios",
  "Elección de Representante Gremial",
  "Elección de Concejo Juvenil",
  "Elección de Veeduría Ciudadana",
  "Elección de Junta de Padres de Familia",
  "Elección de Comité Deportivo",
];

// ═══════════════════════════════════════════════════════════════════════
// 6 ELECCIONES, CADA UNA CON 5 CANDIDATOS NUEVOS
// (usan los primeros 6 de los 8 tipos de arriba)
// ═══════════════════════════════════════════════════════════════════════

const ELECCIONES_DEF = [
  {
    tipo: TIPOS_ELECCION[0],
    titulo: "Elección Alcaldía Menor Comuna 5 2026",
    descripcion: "Elección de alcalde menor de comuna, de prueba para VoteSecure.",
    candidatos: [
      { nombre: "Anderson David Restrepo Zuluaga", pais: "Colombia", partido: "Movimiento Comuna Unida", propuesta: "Mejorar el alumbrado y las vías veredales" },
      { nombre: "Estefanía Lorena Buitrago Pardo", pais: "México", partido: "Frente Vecinal Progreso", propuesta: "Más zonas deportivas para jóvenes" },
      { nombre: "Rodrigo Nicolás Falcón Ibáñez", pais: "Chile", partido: "Alianza Comunal Renace", propuesta: "Recolección de basuras más frecuente" },
      { nombre: "Manuela Sofía Trujillo Cano", pais: "Argentina", partido: "Bloque Ciudadano Sur", propuesta: "Programas de reciclaje comunitario" },
      { nombre: "Jhonatan Steven Muñoz Aguilar", pais: "Perú", partido: "Unión Comunal Libre", propuesta: "Seguridad barrial con cámaras" },
    ],
  },
  {
    tipo: TIPOS_ELECCION[1],
    titulo: "Elección Personero Estudiantil 2026",
    descripcion: "Elección de personero estudiantil, de prueba para VoteSecure.",
    candidatos: [
      { nombre: "Valeria Antonia Salgado Rincón", pais: "Ecuador", partido: "Movimiento Estudiantil Despierta", propuesta: "Cafetería con precios justos" },
      { nombre: "Kevin Alejandro Duarte Nova", pais: "Venezuela", partido: "Frente Juvenil Renovador", propuesta: "Torneos deportivos intercursos" },
      { nombre: "Angie Paola Reyes Bohórquez", pais: "Uruguay", partido: "Colectivo Voz Escolar", propuesta: "Biblioteca abierta los sábados" },
      { nombre: "Cristian David Loaiza Peña", pais: "Panamá", partido: "Unión de Estudiantes Libres", propuesta: "Transporte escolar más seguro" },
      { nombre: "Melany Juliana Vergara Sosa", pais: "Bolivia", partido: "Movimiento Aula Activa", propuesta: "Talleres de arte y música gratuitos" },
    ],
  },
  {
    tipo: TIPOS_ELECCION[2],
    titulo: "Elección Junta de Copropietarios Conjunto Los Robles 2026",
    descripcion: "Elección de junta de copropietarios, de prueba para VoteSecure.",
    candidatos: [
      { nombre: "Harold Andrés Contreras Mesa", pais: "Paraguay", partido: "Lista Copropietarios Unidos", propuesta: "Mantenimiento de zonas comunes" },
      { nombre: "Diana Carolina Rincón Ávila", pais: "Guatemala", partido: "Bloque Residentes Activos", propuesta: "Cuotas de administración más claras" },
      { nombre: "Fabián Camilo Solórzano Puerta", pais: "Costa Rica", partido: "Frente Conjunto Seguro", propuesta: "Cámaras en todos los accesos" },
      { nombre: "Laura Ximena Bermúdez Toro", pais: "España", partido: "Unión Propietarios Los Robles", propuesta: "Piscina y gimnasio renovados" },
      { nombre: "Yeison Alberto Cadena Rojas", pais: "República Dominicana", partido: "Movimiento Convivencia Sana", propuesta: "Reglamento interno actualizado" },
    ],
  },
  {
    tipo: TIPOS_ELECCION[3],
    titulo: "Elección Representante Gremial de Comerciantes 2026",
    descripcion: "Elección de representante gremial, de prueba para VoteSecure.",
    candidatos: [
      { nombre: "Oscar Iván Beltrán Cifuentes", pais: "Colombia", partido: "Gremio Comercial Unido", propuesta: "Créditos blandos para pequeños negocios" },
      { nombre: "Natalia Andrea Peláez Serrano", pais: "México", partido: "Frente de Comerciantes Activos", propuesta: "Ferias comerciales mensuales" },
      { nombre: "Julián Esteban Rico Montaña", pais: "Chile", partido: "Alianza Gremial del Centro", propuesta: "Reducción de trámites municipales" },
      { nombre: "Carolina Milena Osorio Vanegas", pais: "Argentina", partido: "Unión Empresarial Regional", propuesta: "Capacitación en ventas digitales" },
      { nombre: "Sergio Andrés Nova Barragán", pais: "Perú", partido: "Movimiento Comercio Justo", propuesta: "Seguridad para locales comerciales" },
    ],
  },
  {
    tipo: TIPOS_ELECCION[4],
    titulo: "Elección Concejo Juvenil Municipal 2026",
    descripcion: "Elección de concejo juvenil, de prueba para VoteSecure.",
    candidatos: [
      { nombre: "Nicol Dayana Escobar Trujillo", pais: "Ecuador", partido: "Concejo Juvenil Renovación", propuesta: "Espacios culturales para jóvenes" },
      { nombre: "Brayan Steven Cárdenas Molano", pais: "Venezuela", partido: "Frente Joven Adelante", propuesta: "Becas para emprendimiento juvenil" },
      { nombre: "Paula Andrea Villamizar Cote", pais: "Uruguay", partido: "Movimiento Juventud Activa", propuesta: "Festivales de música local" },
      { nombre: "Michael Steven Rojas Delgado", pais: "Panamá", partido: "Bloque Estudiantes y Jóvenes", propuesta: "Bolsa de empleo juvenil" },
      { nombre: "Karen Dayana Fonseca Bravo", pais: "Bolivia", partido: "Unión Juvenil Ciudadana", propuesta: "Talleres de liderazgo comunitario" },
    ],
  },
  {
    tipo: TIPOS_ELECCION[5],
    titulo: "Elección Veeduría Ciudadana 2026",
    descripcion: "Elección de veeduría ciudadana, de prueba para VoteSecure.",
    candidatos: [
      { nombre: "Wilson Andrés Parada Suárez", pais: "Paraguay", partido: "Veeduría Ciudadana Transparente", propuesta: "Auditorías públicas trimestrales" },
      { nombre: "Sandra Milena Guzmán Ortiz", pais: "Guatemala", partido: "Frente de Control Social", propuesta: "Rendición de cuentas en línea" },
      { nombre: "Edwin Camilo Rativa León", pais: "Costa Rica", partido: "Movimiento Vigilancia Activa", propuesta: "Denuncias ciudadanas anónimas" },
      { nombre: "Lina María Cuartas Escobar", pais: "España", partido: "Colectivo Ojo Ciudadano", propuesta: "Seguimiento a obras públicas" },
      { nombre: "Andrés Felipe Sepúlveda Marín", pais: "República Dominicana", partido: "Unión por la Transparencia", propuesta: "Presupuesto participativo" },
    ],
  },
];

// Fechas de nacimiento para los 30 candidatos nuevos (día, mes, año)
const FECHAS_CANDIDATOS = [
  [12, 3, 1981], [25, 7, 1989], [4, 11, 1975], [18, 1, 1993], [9, 9, 1984],
  [21, 4, 1978], [3, 12, 1990], [16, 6, 1982], [29, 2, 1988], [7, 10, 1976],
  [14, 5, 1985], [26, 8, 1991], [2, 1, 1979], [19, 9, 1994], [11, 3, 1983],
  [23, 7, 1987], [6, 11, 1974], [28, 4, 1992], [15, 6, 1980], [1, 2, 1996],
  [17, 10, 1986], [30, 5, 1977], [8, 12, 1990], [22, 3, 1984], [5, 9, 1993],
  [13, 1, 1981], [27, 6, 1989], [10, 8, 1975], [24, 11, 1995], [31, 3, 1982],
];

// ═══════════════════════════════════════════════════════════════════════
// 60 CIUDADANOS NUEVOS (necesarios para 5 puestos claros por elección)
// ═══════════════════════════════════════════════════════════════════════

const NOMBRES = [
  // 30 masculinos
  "Alonso", "Bayron", "Cristopher", "Deiby", "Elian", "Farid", "Giovanni",
  "Hamilton", "Idelfonso", "Jairo", "Kevin", "Leonel", "Marlon", "Norbey",
  "Orlando", "Pablo", "Reinaldo", "Sebastián", "Teodoro", "Uriel", "Vladimir",
  "Walter", "Yeferson", "Zacarías", "Abelardo", "Braulio", "Ceferino",
  "Dagoberto", "Eleazar", "Florentino",
  // 30 femeninos
  "Adriana", "Belén", "Consuelo", "Dalia", "Esperanza", "Flor", "Graciela",
  "Herminia", "Iveth", "Jazmín", "Katherine", "Leidy", "Marisela", "Noelia",
  "Odalys", "Perla", "Rosalba", "Susana", "Tatiana", "Urania", "Verónica",
  "Wendy", "Ximena", "Yolima", "Zulma", "Araceli", "Brigitte", "Celeste",
  "Dulce", "Estefanía",
];

const APELLIDOS = [
  "Zapata", "Vanegas", "Uribe", "Toro", "Sarmiento", "Rincón", "Quintana",
  "Prieto", "Ospina", "Nieto", "Melo", "Lozano", "Klinger", "Jaramillo",
  "Higuera", "Guzmán", "Franco", "Escobar", "Duque", "Cifuentes", "Bautista",
  "Amaya", "Villalobos", "Trujillo", "Solano", "Rendón", "Puentes", "Ochoa",
  "Marín", "Ledesma", "Ibáñez", "Henao", "Gaviria", "Fajardo", "Estrada",
  "Correa", "Cano", "Bermeo", "Aguirre", "Zambrano",
];

function generarCiudadanosNuevos() {
  const ciudadanos = [];
  for (let i = 0; i < 60; i++) {
    const idx = OFFSET_CIUDADANOS + i;
    const genero = i < 30 ? "male" : "female";
    const nombrePila = NOMBRES[i];
    const ap1 = APELLIDOS[i % APELLIDOS.length];
    const ap2 = APELLIDOS[(i * 11 + 5) % APELLIDOS.length];
    const nombreCompleto = `${nombrePila} ${ap1} ${ap2}`;
    const pais = PAISES[i % PAISES.length];

    // Edades entre ~19 y ~68 años (respecto a 2026)
    const anioNac = 1958 + (i % 50);
    const mesNac = (i % 12) + 1;
    const diaNac = (i % 28) + 1;

    ciudadanos.push({
      nombre: nombreCompleto,
      cedula: cedula(idx),
      fechaNacimiento: fecha(diaNac, mesNac, anioNac),
      email: `${slug(nombrePila)}.${slug(ap1)}${idx}@correo.com`,
      telefono: telefono(i + 5, idx),
      municipio: `Sector ${i + 1}`,
      direccion: `Carrera ${8 + i} #${(i * 4) % 90}-${(i * 6) % 80}`,
      fotoPerfil: avatarCaricatura(`${nombreCompleto}-${idx}-${genero}`, "avataaars"),
      pais: pais.nombre,
      password: `CiudadanoNuevo${idx - OFFSET_CIUDADANOS}#2026`,
    });
  }
  return ciudadanos;
}

// ═══════════════════════════════════════════════════════════════════════
// VERIFICACIÓN DE UNICIDAD (antes de tocar la base de datos)
// ═══════════════════════════════════════════════════════════════════════

function verificarUnicidad(todos) {
  const campos = ["nombre", "cedula", "email", "telefono"];
  for (const campo of campos) {
    const valores = todos.map((u) => u[campo]).filter(Boolean);
    const unicos = new Set(valores);
    if (unicos.size !== valores.length) {
      throw new Error(
        `❌ Se encontraron valores duplicados en el campo "${campo}" (${valores.length} valores, ${unicos.size} únicos)`,
      );
    }
    for (const v of valores) {
      if (campo === "cedula" && !/^\d{11}$/.test(v)) {
        throw new Error(`❌ Cédula inválida (no son 11 dígitos): ${v}`);
      }
      if (campo === "telefono" && !/^\+[1-9]\d{7,14}$/.test(v)) {
        throw new Error(`❌ Teléfono con formato inválido: ${v}`);
      }
    }
  }
  console.log("✅ Verificación de unicidad OK: nombre, cédula, email y teléfono son todos distintos.");
}

// ═══════════════════════════════════════════════════════════════════════
// DISTRIBUCIÓN DE VOTOS POR ELECCIÓN (60 ciudadanos → 5 candidatos)
// 20 / 15 / 12 / 8 / 5 = 33.3% / 25.0% / 20.0% / 13.3% / 8.3%
// → deja 1°, 2°, 3°, 4° y 5° lugar completamente claros, sin empates.
// ═══════════════════════════════════════════════════════════════════════

const REPARTO = [20, 15, 12, 8, 5]; // suma = 60

function tramoParaCiudadano(indice) {
  // 0-19 → puesto 0 (1°), 20-34 → puesto 1 (2°), 35-46 → puesto 2 (3°),
  // 47-54 → puesto 3 (4°), 55-59 → puesto 4 (5°)
  if (indice < 20) return 0;
  if (indice < 35) return 1;
  if (indice < 47) return 2;
  if (indice < 55) return 3;
  return 4;
}

function ordenCandidatosParaEleccion(candidatos, eleccionIdx) {
  // Rota el orden para que el "1er lugar" no sea siempre el mismo
  // candidato de la lista, dando resultados variados por elección.
  const rot = eleccionIdx % candidatos.length;
  return [...candidatos.slice(rot), ...candidatos.slice(0, rot)];
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════════

async function main() {
  const ciudadanos = generarCiudadanosNuevos();
  const candidatosPlanos = ELECCIONES_DEF.flatMap((e) => e.candidatos);

  const candidatosParaVerificar = candidatosPlanos.map((c, i) => ({
    nombre: c.nombre,
    cedula: cedula(OFFSET_CANDIDATOS + i),
    email: `${slug(c.nombre.split(" ")[0])}.${slug(c.nombre.split(" ")[2])}@partidocaricatura${i}.org`,
    telefono: telefono(i + 30, OFFSET_CANDIDATOS + i),
  }));

  verificarUnicidad([...candidatosParaVerificar, ...ciudadanos]);

  if (DRY_RUN) {
    console.log("\n--- MODO DRY-RUN: no se conecta a MongoDB, solo se valida la generación de datos ---");
    console.log(`Tipos de elección: ${TIPOS_ELECCION.length} | Elecciones: ${ELECCIONES_DEF.length} | Candidatos: ${candidatosPlanos.length} | Ciudadanos: ${ciudadanos.length}`);
    console.log("Ejemplo ciudadano #0:", ciudadanos[0]);
    console.log("Ejemplo ciudadano #59:", ciudadanos[59]);
    return;
  }

  await mongoose.connect(process.env.MONGO);
  console.log("🔌 Conectado a MongoDB (modo aditivo: no se borra nada existente)");

  // 1) Crear los 8 tipos de elección (catálogo completo)
  const tiposCreados = {};
  for (const nombreTipo of TIPOS_ELECCION) {
    const doc = await TipoEleccion.create({
      nombre: nombreTipo,
      descripcion: `Tipo de elección: ${nombreTipo}`,
      activa: true,
    });
    tiposCreados[nombreTipo] = doc;
  }
  console.log(`🏷️  ${TIPOS_ELECCION.length} tipos de elección creados (2 de ellos aún sin elección asociada)`);

  // 2) Crear las 6 elecciones + sus 5 candidatos cada una
  const ahora = new Date();
  const inicio = new Date(ahora.getTime() - 3 * 24 * 60 * 60 * 1000); // hace 3 días
  const fin = new Date(ahora.getTime() + 40 * 24 * 60 * 60 * 1000); // en 40 días

  const resumenElecciones = [];
  let candidatoGlobalIdx = 0;

  for (let e = 0; e < ELECCIONES_DEF.length; e++) {
    const def = ELECCIONES_DEF[e];
    const tipo = tiposCreados[def.tipo];

    const eleccion = await Eleccion.create({
      titulo: def.titulo,
      descripcion: def.descripcion,
      idTipoEleccion: tipo._id,
      fechaInicio: inicio,
      fechaFin: fin,
      estado: "en_votacion",
      activa: true,
      abiertaPostulacion: false,
    });

    const candidatosCreados = [];
    for (const c of def.candidatos) {
      const n = OFFSET_CANDIDATOS + candidatoGlobalIdx;
      const [dia, mes, anio] = FECHAS_CANDIDATOS[candidatoGlobalIdx];
      const genero = candidatoGlobalIdx % 2 === 0 ? "male" : "female";
      const doc = await Usuario.create({
        nombre: c.nombre,
        cedula: cedula(n),
        email: `${slug(c.nombre.split(" ")[0])}.${slug(c.nombre.split(" ")[2])}@partidocaricatura${candidatoGlobalIdx}.org`,
        password: await hash(`CandidatoCaricatura${candidatoGlobalIdx}#2026`),
        fotoPerfil: avatarCaricatura(`${c.nombre}-${n}-${genero}`, "adventurer"),
        fechaNacimiento: fecha(dia, mes, anio),
        nacionalidad: c.pais,
        partido: c.partido,
        propuestas: c.propuesta,
        idEleccion: eleccion._id,
        rol: "candidato",
        estado: "activo",
        activo: true,
        totalVotos: 0,
      });
      candidatosCreados.push(doc);
      candidatoGlobalIdx++;
    }

    resumenElecciones.push({ eleccion, candidatos: candidatosCreados, idx: e });
  }
  console.log(`🗳️  ${ELECCIONES_DEF.length} elecciones nuevas creadas, con 5 candidatos cada una (${candidatoGlobalIdx} candidatos en total)`);

  // 3) Crear los 60 ciudadanos nuevos
  const ciudadanosCreados = [];
  for (const c of ciudadanos) {
    const doc = await Usuario.create({
      nombre: c.nombre,
      cedula: c.cedula,
      email: c.email,
      password: await hash(c.password),
      fotoPerfil: c.fotoPerfil,
      fechaNacimiento: c.fechaNacimiento,
      nacionalidad: c.pais,
      telefono: c.telefono,
      municipio: c.municipio,
      direccion: c.direccion,
      rol: "ciudadano",
      estado: "activo",
      activo: true,
    });
    ciudadanosCreados.push(doc);
  }
  console.log(`🙋 ${ciudadanosCreados.length} ciudadanos nuevos creados`);

  // 4) Votación: los 60 ciudadanos nuevos votan en las 6 elecciones nuevas
  let totalVotos = 0;
  for (const { eleccion, candidatos, idx } of resumenElecciones) {
    const ordenados = ordenCandidatosParaEleccion(candidatos, idx);

    for (let i = 0; i < ciudadanosCreados.length; i++) {
      const ciudadano = ciudadanosCreados[i];
      const candidato = ordenados[tramoParaCiudadano(i)];

      await Voto.create({
        idCiudadano: ciudadano._id,
        idEleccion: eleccion._id,
      });
      await VotoAnonimo.create({
        idEleccion: eleccion._id,
        idCandidato: candidato._id,
      });
      await Usuario.findByIdAndUpdate(candidato._id, { $inc: { totalVotos: 1 } });
      totalVotos++;
    }

    await Eleccion.findByIdAndUpdate(eleccion._id, {
      totalVotantes: ciudadanosCreados.length,
    });
  }
  console.log(`🗳️  ${totalVotos} votos registrados (${resumenElecciones.length} elecciones × ${ciudadanosCreados.length} ciudadanos)`);

  // 5) Resumen de resultados
  console.log("\n══════════════ RESULTADOS (elecciones nuevas) ══════════════");
  for (const { eleccion, candidatos, idx } of resumenElecciones) {
    const ordenados = ordenCandidatosParaEleccion(candidatos, idx);
    console.log(`\n📌 ${eleccion.titulo}`);
    const total = REPARTO.reduce((a, b) => a + b, 0);
    ordenados
      .map((c, i) => ({ c, votos: REPARTO[i] }))
      .sort((a, b) => b.votos - a.votos)
      .forEach((r, puesto) => {
        const pct = ((r.votos / total) * 100).toFixed(1);
        console.log(`  ${puesto + 1}° lugar: ${r.c.nombre} — ${r.votos} votos (${pct}%)`);
      });
  }

  console.log("\n══════════════ TIPOS DE ELECCIÓN SIN USAR TODAVÍA ══════════════");
  console.log(`  - ${TIPOS_ELECCION[6]}`);
  console.log(`  - ${TIPOS_ELECCION[7]}`);
  console.log("  (quedaron en el catálogo, listos para crear una elección con ellos cuando se necesite)");

  console.log("\n══════════════ CREDENCIALES ══════════════");
  console.log("Candidatos (login por cédula + contraseña), patrón: CandidatoCaricatura<N>#2026");
  console.log(`  Ejemplo: cédula ${cedula(OFFSET_CANDIDATOS)} / CandidatoCaricatura0#2026`);
  console.log("\nCiudadanos (login por cédula + contraseña), patrón: CiudadanoNuevo<N>#2026");
  console.log(`  Ejemplo: cédula ${ciudadanos[0].cedula} / ${ciudadanos[0].password}`);

  await mongoose.disconnect();
  console.log("\n✅ Listo. Conexión cerrada.");
}

main().catch(async (err) => {
  console.error("💥 Error ejecutando el seed:", err);
  try { await mongoose.disconnect(); } catch (_) {}
  process.exit(1);
});