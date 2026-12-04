// Catalog search shared by the browser and the node tests: name/reference text
// search, facet filters, numeric ranges and a cone search on the sky.

const DEG = Math.PI / 180;
export const RADIUS_UNITS = { arcsec: 1, arcmin: 60, deg: 3600 };

// Names are compared without case, whitespace or underscores:
// "SDSS J1243+2455" matches "SDSSJ1243+2455".
export const normalizeName = value => String(value).toLowerCase().replace(/[\s_]+/g, '');

// Degrees ("150.1", "150.1d") or sexagesimal ("10:00:24.5", "10h00m24.5s",
// "+02 12 30"). Sexagesimal RA is in hours unless marked in degrees ("150°07'",
// "150d07m"); Dec is in degrees. Returns null when invalid.
export function parseAngle(input, kind) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  const max = kind === 'ra' ? 360 : 90;
  const min = kind === 'ra' ? 0 : -90;
  const inRange = value => Number.isFinite(value) && value >= min && (kind === 'ra' ? value < max : value <= max) ? value : null;
  const decimal = text.match(/^([+-]?\d+(?:\.\d*)?|[+-]?\.\d+)\s*(?:d|deg|°)?$/i);
  if (decimal) return inRange(parseFloat(decimal[1]));
  const sign = text.startsWith('-') ? -1 : 1;
  const parts = text.replace(/^[+-]/, '').split(/[\s:hdmsº°'"′″]+/i).filter(Boolean);
  if (parts.length < 2 || parts.length > 3 || parts.some(part => !/^\d+(\.\d*)?$/.test(part))) return null;
  const [major, minutes, seconds = 0] = parts.map(Number);
  if (minutes >= 60 || seconds >= 60) return null;
  const hours = kind === 'ra' && !/[dº°]/i.test(text);
  const value = sign * (major + minutes / 60 + seconds / 3600) * (hours ? 15 : 1);
  return inRange(value);
}

const unitVector = (ra, dec) => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];

// Angular separation in arcsec (haversine, accurate at small separations).
export function separationArcsec(ra1, dec1, ra2, dec2) {
  const sinDec = Math.sin((dec2 - dec1) * DEG / 2);
  const sinRa = Math.sin((ra2 - ra1) * DEG / 2);
  const a = sinDec * sinDec + Math.cos(dec1 * DEG) * Math.cos(dec2 * DEG) * sinRa * sinRa;
  return 2 * Math.asin(Math.min(1, Math.sqrt(a))) / DEG * 3600;
}

// Built once per catalog: normalized names and unit vectors for the cone search.
export function buildSearchIndex(catalog) {
  const { objects, references } = catalog;
  const vectors = new Float64Array(objects.length * 3).fill(NaN);
  const names = objects.map((object, i) => {
    if (typeof object.RA === 'number' && typeof object.DEC === 'number') vectors.set(unitVector(object.RA, object.DEC), i * 3);
    return { jname: normalizeName(object.JNAME), aliases: object.names.map(normalizeName) };
  });
  return { names, vectors, references: references.map(reference => reference.toLowerCase()) };
}

export const emptyFilters = () => ({
  search: '', references: [], systemClasses: [], lensTypes: [], sourceTypes: [], surveys: [], numeric: {}, cone: null
});

const anyIn = (values, selected) => values.some(value => selected.has(value));

// Returns [{ object, matchedName, separation }]; sorted by separation when a cone is set.
export function filterCatalog(catalog, index, filters) {
  const { objects } = catalog;
  const query = filters.search.trim();
  const needle = normalizeName(query);
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const referenceHits = new Set();
  if (tokens.length) index.references.forEach((reference, i) => { if (tokens.every(token => reference.includes(token))) referenceHits.add(i); });

  const sets = {
    systemClass: filters.systemClasses.length ? new Set(filters.systemClasses) : null,
    lensType: filters.lensTypes.length ? new Set(filters.lensTypes) : null,
    sourceType: filters.sourceTypes.length ? new Set(filters.sourceTypes) : null
  };
  const surveys = filters.surveys.length ? new Set(filters.surveys) : null;
  const references = filters.references.length ? new Set(filters.references) : null;
  const ranges = Object.entries(filters.numeric).filter(([, range]) => range);

  let cone = null;
  if (filters.cone) {
    const { ra, dec, radiusArcsec } = filters.cone;
    cone = { ra, dec, radiusArcsec, center: unitVector(ra, dec), // Loose pre-filter on the dot product; the haversine test below is exact.
    minDot: Math.cos(Math.min((radiusArcsec + 1) * 1.01 / 3600, 180) * DEG) };
  }

  const results = [];
  for (let i = 0; i < objects.length; i++) {
    const object = objects[i];
    let matchedName = null;
    if (needle) {
      const { jname, aliases } = index.names[i];
      if (!jname.includes(needle)) {
        const alias = aliases.findIndex(name => name.includes(needle));
        if (alias >= 0) matchedName = object.names[alias];
        else if (!object.references.some(reference => referenceHits.has(reference))) continue;
      }
    }
    if (sets.systemClass && !sets.systemClass.has(object.systemClass)) continue;
    if (sets.lensType && !sets.lensType.has(object.lensType)) continue;
    if (sets.sourceType && !sets.sourceType.has(object.sourceType)) continue;
    if (surveys && !anyIn(object.surveys, surveys)) continue;
    if (references && !anyIn(object.references, references)) continue;
    if (ranges.some(([key, [low, high]]) => typeof object[key] !== 'number' || object[key] < low || object[key] > high)) continue;
    let separation = null;
    if (cone) {
      const v = index.vectors;
      const dot = v[i * 3] * cone.center[0] + v[i * 3 + 1] * cone.center[1] + v[i * 3 + 2] * cone.center[2];
      if (!(dot >= cone.minDot)) continue;
      separation = separationArcsec(cone.ra, cone.dec, object.RA, object.DEC);
      if (separation > cone.radiusArcsec) continue;
    }
    results.push({ object, matchedName, separation });
  }
  if (cone) results.sort((a, b) => a.separation - b.separation);
  return results;
}

// Value counts for the facet chips, most frequent first.
export function facetCounts(objects, key) {
  const counts = new Map();
  for (const object of objects) {
    const values = Array.isArray(object[key]) ? object[key] : [object[key]];
    for (const value of values) if (value !== null && value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Array.from(counts, ([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value)));
}
