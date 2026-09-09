/**
 * ═══════════════════════════════════════════════════════════════════════
 * seedDemo.js — Datos de prueba para VoteSecure (versión con datos nuevos)
 * Ubicación sugerida: backend/scripts/seedDemo.js
 * Ejecutar con:  node scripts/seedDemo.js   (desde la carpeta backend/)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Qué hace:
 *  - Borra usuarios, elecciones, tipos de elección y votos existentes
 *  - Crea 2 administradores
 *  - Crea 3 tipos de elección y 3 elecciones distintas ("en_votacion")
 *  - Crea 12 candidatos (4 por elección, ninguno repetido)
 *  - Crea 60 ciudadanos (todos "activo", listos para iniciar sesión)
 *  - Hace que los 60 ciudadanos voten en las 3 elecciones (180 votos)
 *    con una distribución que deja un 1°, 2°, 3° y 4° lugar claro
 *    por cada elección.
 *  - Imprime un resumen de resultados y credenciales al final.
 *
 * Todas las contraseñas se guardan con el mismo hash (bcrypt, 12 rounds)
 * que usa authController.js, así que el login real de la app funciona
 * sin cambios.
 */

/**SCRIPS PARA INSERTAR DATOS EN LA BASE DE DATOS DE EJMPLO SE PUEDEN BORAR DEPEUS DE CUMPLAN SU FUCNION DE INSERTAR LOS DATO DE EJEMPLOS */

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

const cedula = (n) => String(10000000000 + n); // siempre 11 dígitos
const hash = async (plain) => bcrypt.hash(plain, 12);
const slug = (s) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");

function fecha(dia, mes, anio) {
  // mes en formato humano (1-12) -> Date (mes-1 para JS)
  return new Date(Date.UTC(anio, mes - 1, dia));
}

// ═══════════════════════════════════════════════════════════════════════
// PAÍSES (para variedad de nacionalidad, ciudad y prefijo telefónico)
// ═══════════════════════════════════════════════════════════════════════

const PAISES = [
  { nombre: "Colombia", cod: "57", ciudades: ["Manizales", "Pereira", "Ibagué"] },
  { nombre: "México", cod: "52", ciudades: ["Mérida", "Toluca", "Querétaro"] },
  { nombre: "Argentina", cod: "54", ciudades: ["Salta", "Neuquén", "Bahía Blanca"] },
  { nombre: "Chile", cod: "56", ciudades: ["La Serena", "Temuco", "Rancagua"] },
  { nombre: "Perú", cod: "51", ciudades: ["Piura", "Chiclayo", "Huancayo"] },
  { nombre: "Ecuador", cod: "593", ciudades: ["Ambato", "Manta", "Riobamba"] },
  { nombre: "Venezuela", cod: "58", ciudades: ["Mérida", "San Cristóbal", "Puerto Ordaz"] },
  { nombre: "Uruguay", cod: "598", ciudades: ["Rivera", "Tacuarembó", "Melo"] },
  { nombre: "Panamá", cod: "507", ciudades: ["Santiago", "Chitré", "Penonomé"] },
  { nombre: "Bolivia", cod: "591", ciudades: ["Tarija", "Oruro", "Potosí"] },
  { nombre: "Paraguay", cod: "595", ciudades: ["Villarrica", "Coronel Oviedo", "Pilar"] },
  { nombre: "Guatemala", cod: "502", ciudades: ["Cobán", "Mazatenango", "Retalhuleu"] },
  { nombre: "España", cod: "34", ciudades: ["Zaragoza", "Murcia", "Vigo"] },
  { nombre: "República Dominicana", cod: "1809", ciudades: ["San Pedro", "Moca", "Azua"] },
  { nombre: "Costa Rica", cod: "506", ciudades: ["Liberia", "Puntarenas", "Limón"] },
];

const telefono = (paisIdx, n) => {
  const pais = PAISES[paisIdx % PAISES.length];
  const suscriptor = String(700000000 + n).padStart(9, "0");
  return `+${pais.cod}${suscriptor}`;
};

const foto = (n, genero) =>
  `https://randomuser.me/api/portraits/${genero}/${n % 99}.jpg`;

// ═══════════════════════════════════════════════════════════════════════
// 2 ADMINISTRADORES
// ═══════════════════════════════════════════════════════════════════════

const ADMINS = [
  {
    nombre: "Camilo Andrés Trujillo Restrepo",
    cedula: cedula(0),
    fechaNacimiento: fecha(21, 6, 1983),
    email: "camilo.trujillo@votesecure.org",
    fotoPerfil: foto(14, "men"),
    password: "AdminPrimero#2026",
    pais: "Colombia",
  },
  {
    nombre: "Lucía Fernanda Ríos Bermúdez",
    cedula: cedula(1),
    fechaNacimiento: fecha(8, 11, 1981),
    email: "lucia.rios@votesecure.org",
    fotoPerfil: foto(48, "women"),
    password: "AdminSegundo#2026",
    pais: "México",
  },
];

// ═══════════════════════════════════════════════════════════════════════
// 3 TIPOS DE ELECCIÓN + 3 ELECCIONES (cada una con 4 candidatos)
// ═══════════════════════════════════════════════════════════════════════

const ELECCIONES_DEF = [
  {
    tipo: "Elección de Gobernación",
    titulo: "Elección Gobernación Departamental 2026",
    descripcion: "Elección de gobernador de prueba para el sistema VoteSecure.",
    candidatos: [
      {
        nombre: "Esteban Ricardo Salazar Peña",
        pais: "Colombia",
        partido: "Movimiento Progreso Departamental",
        propuesta: "Más hospitales y vías rurales en mejor estado",
      },
      {
        nombre: "Daniela Alejandra Ferreira Núñez",
        pais: "México",
        partido: "Alianza Renovación Regional",
        propuesta: "Educación técnica gratuita para jóvenes",
      },
      {
        nombre: "Rodrigo Manuel Cabrera Soto",
        pais: "Chile",
        partido: "Frente Unidad del Sur",
        propuesta: "Reducción del desempleo juvenil",
      },
      {
        nombre: "Milena Sofía Prado Villalba",
        pais: "Argentina",
        partido: "Bloque Ciudadano Federal",
        propuesta: "Agua potable para las zonas rurales",
      },
    ],
  },
  {
    tipo: "Elección de Concejo Municipal",
    titulo: "Elección Concejo Municipal 2026",
    descripcion: "Elección de concejo municipal de prueba para el sistema VoteSecure.",
    candidatos: [
      {
        nombre: "Andrés Camilo Zapata Loaiza",
        pais: "Perú",
        partido: "Movimiento Ciudad Nueva",
        propuesta: "Ciclovías y transporte público limpio",
      },
      {
        nombre: "Juliana Valentina Rosales Duarte",
        pais: "Ecuador",
        partido: "Frente Cívico Municipal",
        propuesta: "Mercados populares renovados",
      },
      {
        nombre: "Kevin Fabián Bonilla Correa",
        pais: "Venezuela",
        partido: "Unión Vecinal Activa",
        propuesta: "Seguridad con policía de proximidad",
      },
      {
        nombre: "Paula Andrea Salgado Miranda",
        pais: "Uruguay",
        partido: "Alianza Verde Urbana",
        propuesta: "Más parques y zonas verdes en la ciudad",
      },
    ],
  },
  {
    tipo: "Elección de Junta Comunal",
    titulo: "Elección Junta Comunal Central 2026",
    descripcion: "Elección de junta comunal de prueba para el sistema VoteSecure.",
    candidatos: [
      {
        nombre: "Wilson Andrés Peña Botero",
        pais: "Panamá",
        partido: "Comunidad Unida Central",
        propuesta: "Reparación de calles y andenes comunales",
      },
      {
        nombre: "Tatiana Marcela Ibarra Cuenca",
        pais: "Bolivia",
        partido: "Frente Vecinos Activos",
        propuesta: "Comedores comunitarios para adultos mayores",
      },
      {
        nombre: "Cristian David Rueda Palacios",
        pais: "Paraguay",
        partido: "Movimiento Barrio Digno",
        propuesta: "Alumbrado LED en todo el barrio",
      },
      {
        nombre: "Ángela Vanessa Solís Aranda",
        pais: "Guatemala",
        partido: "Unión Comunal Renace",
        propuesta: "Talleres de reciclaje para vecinos",
      },
    ],
  },
];

// Fechas de nacimiento de los 12 candidatos (día, mes, año) — todas distintas
const FECHAS_CANDIDATOS = [
  [15, 2, 1979], [22, 7, 1986], [6, 10, 1974], [11, 1, 1991],
  [27, 5, 1982], [3, 9, 1988], [19, 12, 1976], [24, 4, 1993],
  [8, 6, 1980], [30, 11, 1985], [13, 3, 1977], [26, 8, 1990],
];

// ═══════════════════════════════════════════════════════════════════════
// 60 CIUDADANOS
// ═══════════════════════════════════════════════════════════════════════

const NOMBRES = [
  // 30 masculinos
  "Rafael", "Emmanuel", "Leonardo", "Cristóbal", "Baltazar", "Wilfredo",
  "Herminio", "Octavio", "Reinerio", "Aureliano", "Belisario", "Casimiro",
  "Demetrio", "Ezequías", "Filiberto", "Gumersindo", "Hilario", "Ildefonso",
  "Jacinto", "Landelino", "Modesto", "Nazario", "Onofre", "Pascual",
  "Quirino", "Romualdo", "Sinforiano", "Teófilo", "Ubaldo", "Venancio",
  // 30 femeninos
  "Rosaura", "Esmeralda", "Leonor", "Cristina", "Balbina", "Wendolyn",
  "Herminda", "Octavia", "Reina", "Aurelia", "Belinda", "Casandra",
  "Deborah", "Ezequiela", "Filomena", "Gumersinda", "Hilda", "Ildara",
  "Jacinta", "Landelina", "Modesta", "Nazaria", "Onofria", "Pascuala",
  "Quirina", "Romualda", "Sinforosa", "Teófila", "Ubalda", "Venancia",
];

const APELLIDOS = [
  "Portela", "Quiroga", "Rincón", "Sabogal", "Tapias", "Urrea", "Valbuena",
  "Wills", "Ximénez", "Yepes", "Zabala", "Abadía", "Bernal", "Cepeda",
  "Delgadillo", "Escamilla", "Franco", "Gaitán", "Hurtado", "Ibargüen",
  "Jaimes", "Kuri", "Lasso", "Mancilla", "Nieva", "Orjuela", "Pinilla",
  "Quijano", "Rangel", "Salcedo", "Tovar", "Ulloa", "Vergara",
  "Wandurraga", "Xique", "Yagarí", "Zapata", "Aristizábal", "Barragán",
  "Coronado",
];

function generarCiudadanos(offset) {
  const ciudadanos = [];
  for (let i = 0; i < 60; i++) {
    const idx = offset + i;
    const genero = i < 30 ? "men" : "women";
    const nombrePila = NOMBRES[i];
    const ap1 = APELLIDOS[i % APELLIDOS.length];
    const ap2 = APELLIDOS[(i * 7 + 13) % APELLIDOS.length];
    const nombreCompleto = `${nombrePila} ${ap1} ${ap2}`;
    const pais = PAISES[i % PAISES.length];
    const ciudad = pais.ciudades[i % pais.ciudades.length];

    // Edades entre ~19 y ~68 años (respecto a 2026)
    const anioNac = 1958 + (i % 50);
    const mesNac = (i % 12) + 1;
    const diaNac = (i % 28) + 1;

    ciudadanos.push({
      nombre: nombreCompleto,
      cedula: cedula(idx),
      fechaNacimiento: fecha(diaNac, mesNac, anioNac),
      email: `${slug(nombrePila)}.${slug(ap1)}${idx}@correo.com`,
      telefono: telefono(i, idx),
      municipio: ciudad,
      direccion: `Avenida ${12 + i} #${(i * 3) % 90}-${(i * 5) % 80}, ${ciudad}`,
      fotoPerfil: foto(idx, genero),
      pais: pais.nombre,
      password: `Ciudadano${idx}#2026`,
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
// DISTRIBUCIÓN DE VOTOS POR ELECCIÓN (60 ciudadanos → 4 candidatos)
// 24 / 16 / 12 / 8  =  40% / 26.7% / 20% / 13.3%  → 1°, 2°, 3°, 4° puesto
// ═══════════════════════════════════════════════════════════════════════

const REPARTO = [24, 16, 12, 8];

function asignarCandidatoPorVoto(indiceCiudadano) {
  // Devuelve 0,1,2 o 3 según en qué tramo cae el ciudadano (0-23, 24-39, 40-51, 52-59)
  if (indiceCiudadano < 24) return 0;
  if (indiceCiudadano < 40) return 1;
  if (indiceCiudadano < 52) return 2;
  return 3;
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════════

async function main() {
  const ciudadanos = generarCiudadanos(14); // índices 14-73, para no chocar con admins(0-1) y candidatos(2-13)
  const candidatosPlanos = ELECCIONES_DEF.flatMap((e) => e.candidatos);

  const todosLosDatos = [
    ...ADMINS,
    ...candidatosPlanos.map((c, i) => ({
      nombre: c.nombre,
      cedula: cedula(2 + i),
      email: `${slug(c.nombre.split(" ")[0])}.${slug(c.nombre.split(" ")[2])}@partido${i}.org`,
      telefono: telefono(i + 20, 2 + i),
    })),
    ...ciudadanos,
  ];

  verificarUnicidad(todosLosDatos);

  if (DRY_RUN) {
    console.log("\n--- MODO DRY-RUN: no se conecta a MongoDB, solo se valida la generación de datos ---");
    console.log(`Admins: ${ADMINS.length} | Candidatos: ${candidatosPlanos.length} | Ciudadanos: ${ciudadanos.length}`);
    console.log("Ejemplo ciudadano #0:", ciudadanos[0]);
    console.log("Ejemplo ciudadano #59:", ciudadanos[59]);
    return;
  }

  await mongoose.connect(process.env.MONGO);
  console.log("🔌 Conectado a MongoDB");

  // 1) Limpieza total (equivalente a "eliminar todo")
  await Promise.all([
    Usuario.deleteMany({}),
    Eleccion.deleteMany({}),
    TipoEleccion.deleteMany({}),
    Voto.deleteMany({}),
    VotoAnonimo.deleteMany({}),
  ]);
  console.log("🧹 Colecciones limpiadas");

  // 2) Admins
  const adminsCreados = [];
  for (const a of ADMINS) {
    const doc = await Usuario.create({
      nombre: a.nombre,
      cedula: a.cedula,
      email: a.email,
      password: await hash(a.password),
      fotoPerfil: a.fotoPerfil,
      fechaNacimiento: a.fechaNacimiento,
      nacionalidad: a.pais,
      rol: "admin",
      estado: "activo",
      activo: true,
    });
    adminsCreados.push(doc);
  }
  console.log(`👑 ${adminsCreados.length} administradores creados`);

  // 3) Tipos de elección + elecciones + candidatos
  const ahora = new Date();
  const inicio = new Date(ahora.getTime() - 15 * 24 * 60 * 60 * 1000); // hace 15 días
  const fin = new Date(ahora.getTime() + 30 * 24 * 60 * 60 * 1000); // en 30 días

  const resumenElecciones = [];
  let candidatoGlobalIdx = 0;

  for (const def of ELECCIONES_DEF) {
    const tipo = await TipoEleccion.create({
      nombre: def.tipo,
      descripcion: `Tipo de elección: ${def.tipo}`,
      activa: true,
    });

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
      const [dia, mes, anio] = FECHAS_CANDIDATOS[candidatoGlobalIdx];
      const doc = await Usuario.create({
        nombre: c.nombre,
        cedula: cedula(2 + candidatoGlobalIdx),
        email: `${slug(c.nombre.split(" ")[0])}.${slug(c.nombre.split(" ")[2])}@partido${candidatoGlobalIdx}.org`,
        password: await hash(`Candidato${candidatoGlobalIdx}#2026`),
        fotoPerfil: foto(candidatoGlobalIdx + 40, candidatoGlobalIdx % 2 === 0 ? "men" : "women"),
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

    resumenElecciones.push({ tipo, eleccion, candidatos: candidatosCreados });
  }
  console.log(`🗳️  ${ELECCIONES_DEF.length} elecciones creadas, con 4 candidatos cada una`);

  // 4) Ciudadanos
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
  console.log(`🙋 ${ciudadanosCreados.length} ciudadanos creados`);

  // 5) Votación: los 60 ciudadanos votan en las 3 elecciones
  for (const { eleccion, candidatos } of resumenElecciones) {
    for (let i = 0; i < ciudadanosCreados.length; i++) {
      const ciudadano = ciudadanosCreados[i];
      const candidato = candidatos[asignarCandidatoPorVoto(i)];

      await Voto.create({
        idCiudadano: ciudadano._id,
        idEleccion: eleccion._id,
      });
      await VotoAnonimo.create({
        idEleccion: eleccion._id,
        idCandidato: candidato._id,
      });
      await Usuario.findByIdAndUpdate(candidato._id, { $inc: { totalVotos: 1 } });
    }
    await Eleccion.findByIdAndUpdate(eleccion._id, {
      totalVotantes: ciudadanosCreados.length,
    });
  }
  console.log(`🗳️  ${resumenElecciones.length * ciudadanosCreados.length} votos registrados`);

  // 6) Resumen de resultados
  console.log("\n══════════════ RESULTADOS ══════════════");
  for (const { eleccion, candidatos } of resumenElecciones) {
    console.log(`\n📌 ${eleccion.titulo}`);
    const total = REPARTO.reduce((a, b) => a + b, 0);
    candidatos
      .map((c, i) => ({ c, votos: REPARTO[i] }))
      .sort((a, b) => b.votos - a.votos)
      .forEach((r, puesto) => {
        const pct = ((r.votos / total) * 100).toFixed(1);
        console.log(`  ${puesto + 1}° lugar: ${r.c.nombre} — ${r.votos} votos (${pct}%)`);
      });
  }

  console.log("\n══════════════ CREDENCIALES ══════════════");
  console.log("Admins (login por email + contraseña):");
  ADMINS.forEach((a) => console.log(`  - ${a.email} / ${a.password}`));
  console.log("\nCiudadanos (login por cédula + contraseña), patrón: Ciudadano<N>#2026");
  console.log(`  Ejemplo: cédula ${ciudadanos[0].cedula} / ${ciudadanos[0].password}`);
  console.log("\nCandidatos (login por cédula + contraseña), patrón: Candidato<N>#2026");
  console.log(`  Ejemplo: cédula ${cedula(2)} / Candidato0#2026`);

  await mongoose.disconnect();
  console.log("\n✅ Listo. Conexión cerrada.");
}

main().catch(async (err) => {
  console.error("💥 Error ejecutando el seed:", err);
  try { await mongoose.disconnect(); } catch (_) {}
  process.exit(1);
});