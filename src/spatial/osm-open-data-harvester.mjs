/**
 * JENAN INTELLIGENCE WORLD — OpenStreetMap open-data harvester for Map robots (0.00 SAR).
 *
 * Replaces modeled/default spatial inputs with REAL, live counts from OpenStreetMap through the public Overpass API:
 *   - points of interest around the site, competitors of the requested sector, buildings and road segments.
 * Rules this module enforces:
 *   - Fixed endpoint allowlist only (no user-supplied URLs), bounded radius (200..2000 m), 25 s timeout.
 *   - Results are cached per ~100 m grid cell / radius / sector for 24 h to respect Overpass fair-use limits.
 *   - Every result carries ODbL attribution, endpoint, fetch time and a query hash so it can be audited.
 *   - Population is NOT available from OpenStreetMap; it is never fabricated here and is reported as unavailable.
 */
import { createHash } from 'node:crypto';
import { DomainError } from '../core.mjs';

export const OVERPASS_ENDPOINTS = Object.freeze([
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]);
/** Whole-harvest time budget so a robot mission always answers within the portal bridge timeout. */
const HARVEST_BUDGET_MS = 16_000;
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors — ODbL 1.0';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** City centroids used when a mission names a city instead of coordinates. */
export const SA_CITY_GAZETTEER = Object.freeze({
  'الرياض': { lat: 24.7136, lng: 46.6753, en: 'Riyadh' },
  'جدة': { lat: 21.5433, lng: 39.1728, en: 'Jeddah' },
  'مكة': { lat: 21.4225, lng: 39.8262, en: 'Makkah' },
  'المدينة': { lat: 24.4672, lng: 39.6111, en: 'Madinah' },
  'الدمام': { lat: 26.4207, lng: 50.0888, en: 'Dammam' },
  'الخبر': { lat: 26.2172, lng: 50.1971, en: 'Khobar' },
  'الظهران': { lat: 26.2361, lng: 50.0393, en: 'Dhahran' },
  'الأحساء': { lat: 25.3833, lng: 49.5864, en: 'Al-Ahsa' },
  'الطائف': { lat: 21.2703, lng: 40.4158, en: 'Taif' },
  'تبوك': { lat: 28.3835, lng: 36.5662, en: 'Tabuk' },
  'أبها': { lat: 18.2164, lng: 42.5053, en: 'Abha' },
  'بريدة': { lat: 26.3592, lng: 43.9818, en: 'Buraydah' },
  'حائل': { lat: 27.5114, lng: 41.7208, en: 'Hail' },
  'جازان': { lat: 16.8892, lng: 42.5511, en: 'Jazan' },
  'نجران': { lat: 17.5656, lng: 44.2289, en: 'Najran' },
  'ينبع': { lat: 24.0895, lng: 38.0618, en: 'Yanbu' },
  'الجبيل': { lat: 27.0046, lng: 49.6460, en: 'Jubail' },
});

/** Overpass tag filters per business sector (competitor definition). */
export const SECTOR_FILTERS = Object.freeze({
  food: '["amenity"~"^(restaurant|cafe|fast_food|food_court|ice_cream)$"]',
  retail: '["shop"]',
  health: '["amenity"~"^(pharmacy|clinic|hospital|dentist|doctors)$"]',
  education: '["amenity"~"^(school|kindergarten|college|university|language_school)$"]',
  beauty: '["shop"~"^(beauty|hairdresser|cosmetics)$"]',
  automotive: '["shop"~"^(car|car_repair|car_parts|tyres)$"]',
  services: '["office"]',
  hospitality: '["tourism"~"^(hotel|guest_house|apartment)$"]',
  fitness: '["leisure"~"^(fitness_centre|sports_centre)$"]',
});

const SECTOR_ALIASES = Object.freeze([
  ['food', /(مطعم|مطاعم|كافي|مقهى|قهوة|أغذية|اغذية|food|restaurant|cafe)/i],
  ['health', /(صيدل|عياد|مستشفى|طبي|صحي|pharma|clinic|health)/i],
  ['education', /(مدرس|تعليم|حضان|جامع|معهد|school|education)/i],
  ['beauty', /(تجميل|صالون|حلاق|beauty|salon)/i],
  ['automotive', /(سيار|ورش|قطع غيار|car|auto)/i],
  ['hospitality', /(فندق|فنادق|شقق|ضياف|hotel)/i],
  ['fitness', /(رياض|نادي|لياق|gym|fitness)/i],
  ['services', /(مكتب|خدمات|شركات|office|services)/i],
  ['retail', /(تجار|محل|متجر|بيع|retail|shop|store)/i],
]);

export function resolveSectorFromText(text, fallback = 'retail') {
  const s = String(text || '');
  for (const [key, rx] of SECTOR_ALIASES) if (rx.test(s)) return key;
  return SECTOR_FILTERS[fallback] ? fallback : 'retail';
}

/** Resolves an explicit location or a Saudi city named in free text. Returns null when nothing matches. */
export function resolveLocation(input = {}, text = '') {
  const lat = Number(input?.lat);
  const lng = Number(input?.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { lat, lng, city: input?.city ? String(input.city).slice(0, 60) : null };
  }
  const named = String(input?.city || '').trim();
  if (named && SA_CITY_GAZETTEER[named]) return { ...SA_CITY_GAZETTEER[named], city: named };
  const blob = `${named} ${text}`;
  for (const [city, point] of Object.entries(SA_CITY_GAZETTEER)) {
    if (blob.includes(city)) return { lat: point.lat, lng: point.lng, city };
  }
  return null;
}

export function ensureOsmHarvestSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS osm_harvest_cache (
      cell_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
  `);
}

export function buildOverpassQuery({ lat, lng, radiusMeters, sector }) {
  const around = `(around:${radiusMeters},${lat.toFixed(6)},${lng.toFixed(6)})`;
  const competitor = SECTOR_FILTERS[sector] ?? SECTOR_FILTERS.retail;
  return [
    '[out:json][timeout:20];',
    `(node${around}["amenity"];node${around}["shop"];node${around}["office"];node${around}["tourism"];node${around}["leisure"];)->.pois;`,
    '.pois out count;',
    `(node${around}${competitor};way${around}${competitor};)->.comp;`,
    '.comp out count;',
    `way${around}["building"];`,
    'out count;',
    `way${around}["highway"];`,
    'out count;',
  ].join('');
}

function parseCounts(json) {
  const counts = (Array.isArray(json?.elements) ? json.elements : [])
    .filter((e) => e?.type === 'count')
    .map((e) => Number(e?.tags?.total ?? 0));
  if (counts.length < 4 || counts.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new DomainError('OPEN_DATA_RESPONSE_INVALID', 502);
  }
  const [poisInRadius, competitorsInRadius, buildingsCount, roadsCount] = counts;
  return { poisInRadius, competitorsInRadius, buildingsCount, roadsCount };
}

/**
 * Fetches live OpenStreetMap context around a point. Throws DomainError(503) when every endpoint fails so callers can
 * fall back to modeled inputs and label them as such.
 */
export async function harvestOpenStreetMapContext(db, params, { fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  ensureOsmHarvestSchema(db);
  const lat = Number(params?.lat);
  const lng = Number(params?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new DomainError('Valid lat/lng required for open-data harvest', 400);
  }
  const radiusMeters = Math.max(200, Math.min(2000, Math.round(Number(params?.radiusMeters ?? 800))));
  const sector = SECTOR_FILTERS[params?.sector] ? params.sector : 'retail';
  const cellKey = `${lat.toFixed(3)}:${lng.toFixed(3)}:${radiusMeters}:${sector}`;

  const cached = db.prepare('SELECT payload_json, fetched_at FROM osm_harvest_cache WHERE cell_key=?').get(cellKey);
  if (cached && now() - Date.parse(cached.fetched_at) < CACHE_TTL_MS) {
    return Object.freeze({ ...JSON.parse(cached.payload_json), cached: true });
  }

  const query = buildOverpassQuery({ lat, lng, radiusMeters, sector });
  const queryHash = createHash('sha256').update(query).digest('hex');
  let lastError = 'unreachable';
  const deadline = now() + HARVEST_BUDGET_MS;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const remaining = deadline - now();
    if (remaining < 1500) { lastError = 'time_budget_exhausted'; break; }
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
          'user-agent': 'JenanMapRobots/1.0 (+https://jenanpro.sa)',
        },
        body: `data=${encodeURIComponent(query)}`,
        redirect: 'error',
        signal: AbortSignal.timeout(Math.min(10_000, remaining)),
      });
      if (!res.ok) { lastError = `http_${res.status}`; continue; }
      const contentType = String(res.headers?.get?.('content-type') ?? 'application/json');
      if (!/json/i.test(contentType)) { lastError = 'non_json_error_page'; continue; }
      const counts = parseCounts(await res.json());
      const payload = {
        source: 'OpenStreetMap (Overpass API)',
        attribution: OSM_ATTRIBUTION,
        license: 'ODbL-1.0',
        endpoint,
        fetchedAt: new Date(now()).toISOString(),
        queryHash,
        location: { lat, lng, radiusMeters },
        sector,
        counts,
        population: { available: false, note: 'OpenStreetMap لا يوفر عدد السكان — لم يُختلق أي رقم سكاني.' },
        coverageNote: 'اكتمال بيانات OpenStreetMap يختلف من حي لآخر؛ الأرقام حدّ أدنى لما هو مسجّل فعليًا.',
      };
      db.prepare(
        `INSERT INTO osm_harvest_cache (cell_key, payload_json, fetched_at) VALUES (?,?,?)
         ON CONFLICT(cell_key) DO UPDATE SET payload_json=excluded.payload_json, fetched_at=excluded.fetched_at`,
      ).run(cellKey, JSON.stringify(payload), payload.fetchedAt);
      return Object.freeze({ ...payload, cached: false });
    } catch (error) {
      lastError = error?.message?.slice(0, 80) || 'fetch_failed';
    }
  }
  throw new DomainError(`OPEN_DATA_UNAVAILABLE (${lastError})`, 503);
}
