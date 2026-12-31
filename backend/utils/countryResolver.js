import { Country } from "country-state-city";

const displayNamesEs = new Intl.DisplayNames(["es"], { type: "region" });
const displayNamesEn = new Intl.DisplayNames(["en"], { type: "region" });

const normalizeKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");

const safeDisplayName = (displayNames, isoCode, fallback) => {
  try {
    return displayNames.of(isoCode) || fallback;
  } catch {
    return fallback;
  }
};

// Construye índices en memoria una sola vez para los 250 países y 428 zonas horarias
const countriesByIso = new Map();
const countriesByKey = new Map();
const countriesByTimezone = new Map();

for (const c of Country.getAllCountries()) {
  const isoCode = String(c.isoCode || "").toUpperCase();
  if (!isoCode) continue;

  const nameEn = c.name || safeDisplayName(displayNamesEn, isoCode, isoCode);
  const nameEs = safeDisplayName(displayNamesEs, isoCode, nameEn);
  const entry = { isoCode, nameEs, nameEn };

  countriesByIso.set(isoCode, entry);

  [isoCode, nameEs, nameEn, c.name].forEach((alias) => {
    const key = normalizeKey(alias);
    if (key && !countriesByKey.has(key)) {
      countriesByKey.set(key, entry);
    }
  });

  if (Array.isArray(c.timezones)) {
    for (const tz of c.timezones) {
      if (tz?.zoneName && !countriesByTimezone.has(tz.zoneName)) {
        countriesByTimezone.set(tz.zoneName, entry);
      }
    }
  }
}

// Alias adicionales comunes en zonas horarias modernas/legacy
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

export const normalizeCountryKey = normalizeKey;

export const resolveCountryFromCode = (code) => {
  const iso = String(code || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso) || iso === "XX" || iso === "ZZ") return null;
  return countriesByIso.get(iso) || null;
};

export const resolveCountryFromName = (name) => {
  const key = normalizeKey(name);
  if (!key) return null;
  return countriesByKey.get(key) || null;
};

export const resolveCountryFromTimezone = (timeZone) => {
  const tz = String(timeZone || "").trim();
  if (!tz) return null;
  const direct = countriesByTimezone.get(tz);
  if (direct) return direct;
  const aliasIso = TIMEZONE_ALIASES[tz];
  if (aliasIso) return resolveCountryFromCode(aliasIso);
  return null;
};

export const resolveCountryFromLocale = (locale) => {
  if (!locale || typeof locale !== "string") return null;
  const parts = locale.split(/[-_]/);
  if (parts.length < 2) return null;
  return resolveCountryFromCode(parts[1]);
};

export const getCountryAliases = (input) => {
  const raw = String(input || "").trim();
  if (!raw) return [];
  const match =
    resolveCountryFromCode(raw) || resolveCountryFromName(raw);
  if (!match) return [raw];
  return Array.from(
    new Set([raw, match.nameEs, match.nameEn, match.isoCode].filter(Boolean)),
  );
};

const isPrivateOrLocalIp = (ip) => {
  const clean = String(ip || "")
    .trim()
    .replace(/^::ffff:/, "");
  if (!clean) return true;
  if (
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean === "localhost" ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    clean.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(clean) ||
    clean.startsWith("fc") ||
    clean.startsWith("fd") ||
    clean.startsWith("fe80:")
  ) {
    return true;
  }
  return false;
};

const extractClientIp = (req) => {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    const first = forwarded.split(",")[0].trim();
    if (first && !isPrivateOrLocalIp(first)) return first;
  }
  const candidate = req.ip || req.socket?.remoteAddress || "";
  return isPrivateOrLocalIp(candidate) ? null : candidate.replace(/^::ffff:/, "");
};

const GEO_HEADERS = [
  "cf-ipcountry",
  "x-vercel-ip-country",
  "x-appengine-country",
  "x-country-code",
  "x-geo-country",
];

// Caché acotada por IP para evitar consultas repetidas a geolocalización
const ipGeoCache = new Map();
const MAX_GEO_CACHE = 500;
const GEO_CACHE_TTL_MS = 60 * 60 * 1000;

const cacheIpCountry = (ip, country) => {
  if (ipGeoCache.size >= MAX_GEO_CACHE) {
    const oldest = ipGeoCache.keys().next().value;
    if (oldest) ipGeoCache.delete(oldest);
  }
  ipGeoCache.set(ip, { country, expiresAt: Date.now() + GEO_CACHE_TTL_MS });
};

/**
 * Detecta el país del visitante usando:
 * 1. Cabeceras geográficas del proxy inverso (si existen)
 * 2. Consulta HTTPS por IP pública (ipwho.is, timeout 2s)
 * 3. Zona horaria enviada por el navegador (?tz=)
 * 4. Accept-Language del navegador
 * 5. Fallback por defecto (Colombia)
 */
export const detectCountryFromRequest = async (req, timezoneHint = "") => {
  // 1. Headers de proxy/CDN (instantáneo y más confiable en producción)
  for (const header of GEO_HEADERS) {
    const value = req.headers[header];
    if (typeof value === "string") {
      const resolved = resolveCountryFromCode(value);
      if (resolved) {
        return {
          isoCode: resolved.isoCode,
          country: resolved.nameEs,
          countryEn: resolved.nameEn,
          source: "geo_header",
        };
      }
    }
  }

  // 2. Geolocalización por IP pública (solo si es IP pública real)
  const clientIp = extractClientIp(req);
  if (clientIp && /^\d{1,3}(\.\d{1,3}){3}$|^[a-fA-F0-9:]+$/.test(clientIp)) {
    const cached = ipGeoCache.get(clientIp);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        isoCode: cached.country.isoCode,
        country: cached.country.nameEs,
        countryEn: cached.country.nameEn,
        source: "ip",
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const resp = await fetch(
        `https://ipwho.is/${encodeURIComponent(clientIp)}?fields=success,country_code`,
        { signal: controller.signal },
      );
      clearTimeout(timeout);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.success && data.country_code) {
          const resolved = resolveCountryFromCode(data.country_code);
          if (resolved) {
            cacheIpCountry(clientIp, resolved);
            return {
              isoCode: resolved.isoCode,
              country: resolved.nameEs,
              countryEn: resolved.nameEn,
              source: "ip",
            };
          }
        }
      }
    } catch {
      // Fallback silencioso a zona horaria
    }
  }

  // 3. Zona horaria IANA enviada por el navegador
  const tzCountry = resolveCountryFromTimezone(
    timezoneHint || req.query?.tz || "",
  );
  if (tzCountry) {
    return {
      isoCode: tzCountry.isoCode,
      country: tzCountry.nameEs,
      countryEn: tzCountry.nameEn,
      source: "timezone",
    };
  }

  // 4. Idioma/región del navegador
  const acceptLang = req.headers["accept-language"];
  if (typeof acceptLang === "string") {
    const firstLocale = acceptLang.split(",")[0]?.split(";")[0]?.trim();
    const localeCountry = resolveCountryFromLocale(firstLocale);
    if (localeCountry) {
      return {
        isoCode: localeCountry.isoCode,
        country: localeCountry.nameEs,
        countryEn: localeCountry.nameEn,
        source: "locale",
      };
    }
  }

  // 5. Fallback por defecto
  const fallback = resolveCountryFromCode("CO");
  return {
    isoCode: fallback.isoCode,
    country: fallback.nameEs,
    countryEn: fallback.nameEn,
    source: "default",
  };
};
