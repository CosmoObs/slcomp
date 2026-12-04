import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dataBucket } from '../src/dataBucket.js';

const directory = process.argv[2] || fileURLToPath(new URL('../public/data/', import.meta.url));
const read = async name => JSON.parse(await readFile(`${directory}/${name}.json`, 'utf8'));
const [database, consolidated, cutouts] = await Promise.all(['database', 'consolidated_database', 'cutouts'].map(read));

const shards = Array.from({ length: 256 }, () => Object.create(null));
const detailOf = jname => shards[parseInt(dataBucket(jname), 16)][jname] ||= { database: [], consolidated: [], cutouts: [] };
const isEmpty = value => value === null || value === undefined || value === '';
// Shards keep every non-empty value; empty cells add nothing to the tables.
const compact = row => Object.fromEntries(Object.entries(row).filter(([, value]) => !isEmpty(value)));
const numeric = value => {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? parseFloat(value) : NaN;
  return Number.isFinite(number) ? number : null;
};
const text = value => isEmpty(value) ? null : String(value);

const objects = new Map();
const summaryOf = jname => {
  let summary = objects.get(jname);
  if (!summary) {
    summary = {
      JNAME: jname, RA: null, DEC: null, z_L: null, z_S: null,
      systemClass: null, lensType: null, sourceType: null,
      names: [], references: [], surveys: [], recordCount: 0, imageCount: 0
    };
    objects.set(jname, summary);
  }
  return summary;
};
const addUnique = (list, value) => { if (value !== null && !list.includes(value)) list.push(value); };

const referenceIndex = new Map();
for (const row of database) {
  if (!row?.JNAME) continue;
  detailOf(row.JNAME).database.push(compact(row));
  const summary = summaryOf(row.JNAME);
  summary.recordCount++;
  addUnique(summary.names, text(row.Original_ID));
  for (const name of String(row.Alternative_Name ?? '').split(';')) addUnique(summary.names, text(name.trim()));
  const reference = text(row.Reference);
  if (reference !== null) {
    if (!referenceIndex.has(reference)) referenceIndex.set(reference, referenceIndex.size);
    addUnique(summary.references, referenceIndex.get(reference));
  }
  // Record values fill the summary only where the consolidated table has none.
  for (const key of ['RA', 'DEC', 'z_L', 'z_S']) if (summary[key] === null) summary[key] = numeric(row[key]);
}

for (const row of consolidated) {
  if (!row?.JNAME) continue;
  detailOf(row.JNAME).consolidated.push(compact(row));
  const summary = summaryOf(row.JNAME);
  for (const key of ['RA', 'DEC', 'z_L', 'z_S']) {
    const value = numeric(row[key]);
    if (value !== null) summary[key] = value;
  }
  summary.systemClass = text(row.System_Class);
  summary.lensType = text(row.Lens_Type);
  summary.sourceType = text(row.Source_Type);
}

for (const row of cutouts) {
  if (!row?.JNAME) continue;
  detailOf(row.JNAME).cutouts.push(compact(row));
  const summary = summaryOf(row.JNAME);
  summary.imageCount++;
  addUnique(summary.surveys, text(row.survey));
}

const domain = {};
for (const summary of objects.values()) {
  summary.names = summary.names.filter(name => name !== summary.JNAME);
  summary.references.sort((a, b) => a - b);
  summary.surveys.sort();
  for (const key of ['RA', 'DEC', 'z_L', 'z_S']) {
    const value = summary[key];
    if (value === null) continue;
    const range = domain[key] ||= { min: value, max: value };
    range.min = Math.min(range.min, value);
    range.max = Math.max(range.max, value);
  }
}

const catalog = { objects: Array.from(objects.values()), references: Array.from(referenceIndex.keys()), domain };
const temporary = `${directory}/objects.tmp`;
await rm(temporary, { recursive: true, force: true });
await mkdir(temporary, { recursive: true });
await Promise.all(shards.map((shard, index) => writeFile(`${temporary}/${index.toString(16).padStart(2, '0')}.json`, JSON.stringify(shard))));
await writeFile(`${directory}/catalog.tmp`, JSON.stringify(catalog));
await rm(`${directory}/objects`, { recursive: true, force: true });
await rename(temporary, `${directory}/objects`);
await rename(`${directory}/catalog.tmp`, `${directory}/catalog.json`);
console.log(`Prepared ${objects.size} catalog objects, ${referenceIndex.size} references and 256 detail shards.`);
