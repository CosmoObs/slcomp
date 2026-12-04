import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataBucket } from '../src/dataBucket.js';
const run = promisify(execFile);
const exporter = fileURLToPath(new URL('../scripts/prepare-browser-data.mjs', import.meta.url));

async function fixture(t, files) {
  const directory = await mkdtemp(join(tmpdir(), 'slcomp-browser-data-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [name, rows] of Object.entries(files)) await writeFile(join(directory, `${name}.json`), JSON.stringify(rows));
  return directory;
}

test('export builds search summaries from records, consolidated values and cutouts', async t => {
  const database = [
    { JNAME: 'J0001', RA: 10.5, DEC: -20, z_L: 0.2, Original_ID: 'HSCJ0001', Alternative_Name: 'SDSS J0001; RX J0001', Reference: 'B et al. (2020) - doi:b', Grade: null },
    { JNAME: 'J0002', RA: 0, DEC: 0, z_L: null, Original_ID: 'J0002', Alternative_Name: null, Reference: 'A et al. (2019) - doi:a' },
    { JNAME: 'J0001', RA: 10.5, DEC: -20, z_L: 0.25, Original_ID: 'HSCJ0001', Alternative_Name: '', Reference: 'A et al. (2019) - doi:a' }
  ];
  const consolidated = [{ JNAME: 'J0001', RA: 10.6, DEC: -20.1, z_L: 0.3, z_S: null, System_Class: 'lens candidate', Lens_Type: 'GALAXY', Source_Type: null }];
  const cutouts = [
    { JNAME: 'J0001', survey: 'HSC', band: 'g', file_path: 'one.png' },
    { JNAME: 'J0001', survey: 'DES', band: 'lsb', file_path: 'two.jpeg' }
  ];
  const directory = await fixture(t, { database, consolidated_database: consolidated, cutouts });
  await run(process.execPath, [exporter, directory]);
  const catalog = JSON.parse(await readFile(join(directory, 'catalog.json')));
  assert.deepEqual(catalog.references, ['B et al. (2020) - doi:b', 'A et al. (2019) - doi:a']);
  assert.deepEqual(catalog.objects, [
    { JNAME: 'J0001', RA: 10.6, DEC: -20.1, z_L: 0.3, z_S: null, systemClass: 'lens candidate', lensType: 'GALAXY', sourceType: null,
      names: ['HSCJ0001', 'SDSS J0001', 'RX J0001'], references: [0, 1], surveys: ['DES', 'HSC'], recordCount: 2, imageCount: 2 },
    { JNAME: 'J0002', RA: 0, DEC: 0, z_L: null, z_S: null, systemClass: null, lensType: null, sourceType: null,
      names: [], references: [1], surveys: [], recordCount: 1, imageCount: 0 }
  ]);
  assert.deepEqual(catalog.domain, { RA: { min: 0, max: 10.6 }, DEC: { min: -20.1, max: 0 }, z_L: { min: 0.3, max: 0.3 } });
  const shard = JSON.parse(await readFile(join(directory, 'objects', dataBucket('J0001') + '.json')));
  const withoutEmpty = row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null && value !== ''));
  assert.deepEqual(shard.J0001.database, [database[0], database[2]].map(withoutEmpty));
  assert.equal('Grade' in shard.J0001.database[0], false);
  assert.deepEqual(shard.J0001.consolidated, [{ JNAME: 'J0001', RA: 10.6, DEC: -20.1, z_L: 0.3, System_Class: 'lens candidate', Lens_Type: 'GALAXY' }]);
  assert.deepEqual(shard.J0001.cutouts, cutouts);
});

test('invalid source data does not overwrite a previously generated catalog', async t => {
  const directory = await fixture(t, { database: [], consolidated_database: [], cutouts: [] });
  await writeFile(join(directory, 'catalog.json'), 'previous index');
  await mkdir(join(directory, 'objects'));
  await writeFile(join(directory, 'objects', '00.json'), 'previous details');
  await writeFile(join(directory, 'cutouts.json'), '{invalid');
  await assert.rejects(run(process.execPath, [exporter, directory]));
  assert.equal(await readFile(join(directory, 'catalog.json'), 'utf8'), 'previous index');
  assert.equal(await readFile(join(directory, 'objects', '00.json'), 'utf8'), 'previous details');
});
