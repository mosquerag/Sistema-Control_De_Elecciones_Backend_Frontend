import { Country } from "country-state-city";
import API from "@/api/axios";

const displayNamesEs =
  typeof Intl !== "undefined" && Intl.DisplayNames
    ? new Intl.DisplayNames(["es"], { type: "region" })
    : null;

const safeSpanishName = (isoCode, fallback) => {
  try {
    return displayNamesEs?.of(isoCode) || fallback;
  } catch {
    return fallback;
  }
};

export const normalizeCountryKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");

const countriesByIso = new Map();
const countriesByKey = new Map();
const countriesByTimezone = new Map();

for (const c of Country.getAllCountries()) {
  const isoCode = String(c.isoCode || "").toUpperCase();
  if (!isoCode) continue;
  const nameEn = c.name || isoCode;
  const nameEs = safeSpanishName(isoCode, nameEn);
  const entry = { isoCode, nameEs, nameEn };

  countriesByIso.set(isoCode, entry);
  [isoCode, nameEs, nameEn].forEach((alias) => {
    const k = normalizeCountryKey(alias);
    if (k && !countriesByKey.has(k)) countriesByKey.set(k, entry);
  });

  if (Array.isArray(c.timezones)) {
    for (const tz of c.timezones) {
      if (tz?.zoneName && !countriesByTimezone.has(tz.zoneName)) {
        countriesByTimezone.set(tz.zoneName, entry);
      }
    }
  }
}

const TIMEZONE_ALIASES = {
  "America/Buenos_Aires": "AR",
  "America/Catamarca": "AR",
  "America/Cordoba": "AR",
  "America/Jujuy": "AR",
  "America/Mendoza": "AR",
  "Asia/Calcutta": "IN",
  "Asia/Katmandu": "NP",
  "Asia/Saigon": "VN",
  "Europe/Kiev": "UA",
  "America/Godthab": "GL",
  "Pacific/Enderbury": "KI",
  "America/Indianapolis": "US",
  "US/Eastern": "US",
  "US/Central": "US",
  "US/Mountain": "US",
  "US/Pacific": "US",
};

export const getBrowserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
};

export const resolveCountryInfo = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper) && countriesByIso.has(upper)) {
    return countriesByIso.get(upper);
  }
  return countriesByKey.get(normalizeCountryKey(raw)) || null;
};

export const countriesMatch = (a, b) => {
  const infoA = resolveCountryInfo(a);
  const infoB = resolveCountryInfo(b);
  if (infoA && infoB) return infoA.isoCode === infoB.isoCode;
  return Boolean(
    normalizeCountryKey(a) &&
      normalizeCountryKey(a) === normalizeCountryKey(b),
  );
};

export const detectCountryLocally = () => {
  // 1. Zona horaria IANA (cubre los 250 países / 428 zonas)
  const tz = getBrowserTimeZone();
  if (tz) {
    const byTz = countriesByTimezone.get(tz);
    if (byTz) return { country: byTz.nameEs, isoCode: byTz.isoCode, source: "timezone" };
    const aliasIso = TIMEZONE_ALIASES[tz];
    if (aliasIso && countriesByIso.has(aliasIso)) {
      const entry = countriesByIso.get(aliasIso);
      return { country: entry.nameEs, isoCode: entry.isoCode, source: "timezone" };
    }
  }

  // 2. Región de idioma del navegador (ej. es-MX, fr-FR, en-GB)
  try {
    const langs = Array.isArray(navigator.languages)
      ? navigator.languages
      : [navigator.language];
    for (const lang of langs) {
      const parts = String(lang || "").split(/[-_]/);
      if (parts.length >= 2) {
        const iso = parts[1].toUpperCase();
        const entry = countriesByIso.get(iso);
        if (entry) {
          return { country: entry.nameEs, isoCode: entry.isoCode, source: "locale" };
        }
      }
    }
  } catch {
    // ignorar
  }

  const fallback = countriesByIso.get("CO");
  return {
    country: fallback?.nameEs || "Colombia",
    isoCode: "CO",
    source: "default",
  };
};

export const detectVisitorCountry = async () => {
  const tz = getBrowserTimeZone();
  try {
    const response = await API.get("/public/location", {
      params: tz ? { tz } : {},
      timeout: 5000,
    });
    const d = response?.data;
    if (d?.country) {
      return {
        country: d.country,
        isoCode: d.isoCode || resolveCountryInfo(d.country)?.isoCode || null,
        source: d.source || "server",
      };
    }
  } catch {
    // Fallback local inmediato si la red falla
  }
  return detectCountryLocally();
};
