import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSearchIndex, emptyFilters, facetCounts, filterCatalog, normalizeName, parseAngle, separationArcsec } from '../src/catalogSearch.js';

const object = (JNAME, RA, DEC, extra = {}) => ({
  JNAME, RA, DEC, z_L: null, z_S: null, systemClass: null, lensType: null, sourceType: null,
  names: [], references: [], surveys: [], recordCount: 1, imageCount: 0, ...extra
});
const catalog = {
  references: ['Storfer et al. (2024) - doi:10.3847/x', 'Talbot et al. (2021) - doi:10.1093/y'],
  objects: [
    object('J000025.5+283211.9', 0.106464, 28.53665, { names: ['SDSSJ0000+2832', 'SILO eBOSS 1091'], references: [1], systemClass: 'lens candidate', lensType: 'GALAXY', surveys: ['DESI Legacy', 'SDSS'], z_L: 0.35 }),
    object('J001356.0-302358.0', 3.4833, -30.3994, { names: ['Abell2744[J001356-302358]'], references: [0], systemClass: 'non-lens catalogue', surveys: ['DES'] }),
    object('J000026.0+283215.0', 0.108333, 28.5375, { references: [0], systemClass: 'lens candidate', lensType: 'CLUSTER' }),
    object('J120000.0+000000.0', null, null)
  ]
};
const index = buildSearchIndex(catalog);
const search = patch => filterCatalog(catalog, index, { ...emptyFilters(), ...patch });
const jnames = results => results.map(r => r.object.JNAME);

test('names ignore case, spaces and underscores', () => {
  assert.equal(normalizeName('SDSS J1243+2455'), normalizeName('sdss_j1243+2455'));
  assert.deepEqual(jnames(search({ search: 'sdss J0000+2832' })), ['J000025.5+283211.9']);
  assert.equal(search({ search: 'SDSS J0000+2832' })[0].matchedName, 'SDSSJ0000+2832');
  assert.deepEqual(jnames(search({ search: 'Abell 2744' })), ['J001356.0-302358.0']);
  assert.deepEqual(jnames(search({ search: 'J000025' })), ['J000025.5+283211.9']);
  assert.equal(search({ search: 'J000025' })[0].matchedName, null);
});

test('reference search needs every word in one reference', () => {
  assert.deepEqual(jnames(search({ search: 'storfer 2024' })), ['J001356.0-302358.0', 'J000026.0+283215.0']);
  assert.deepEqual(jnames(search({ search: '10.1093' })), ['J000025.5+283211.9']);
  assert.deepEqual(search({ search: 'storfer 2021' }), []);
});

test('facets, references and numeric ranges combine with AND', () => {
  assert.deepEqual(jnames(search({ systemClasses: ['lens candidate'], lensTypes: ['CLUSTER'] })), ['J000026.0+283215.0']);
  assert.deepEqual(jnames(search({ surveys: ['SDSS', 'DES'] })), ['J000025.5+283211.9', 'J001356.0-302358.0']);
  assert.deepEqual(jnames(search({ references: [1] })), ['J000025.5+283211.9']);
  assert.deepEqual(jnames(search({ numeric: { z_L: [0.3, 0.4], RA: null } })), ['J000025.5+283211.9']);
  assert.deepEqual(facetCounts(catalog.objects, 'systemClass'), [{ value: 'lens candidate', count: 2 }, { value: 'non-lens catalogue', count: 1 }]);
  assert.deepEqual(facetCounts(catalog.objects, 'surveys').map(f => f.value), ['DES', 'DESI Legacy', 'SDSS']);
});

test('cone search keeps objects inside the radius, nearest first', () => {
  const sep = separationArcsec(0.106464, 28.53665, 0.108333, 28.5375);
  assert.ok(sep > 6 && sep < 7, `separation ${sep}`);
  const results = search({ cone: { ra: 0.108333, dec: 28.5375, radiusArcsec: 10 } });
  assert.deepEqual(jnames(results), ['J000026.0+283215.0', 'J000025.5+283211.9']);
  assert.equal(results[0].separation, 0);
  assert.ok(Math.abs(results[1].separation - sep) < 1e-9);
  assert.deepEqual(jnames(search({ cone: { ra: 0.108333, dec: 28.5375, radiusArcsec: 5 } })), ['J000026.0+283215.0']);
  // RA wraps around 0/360: both objects lie ~340 arcsec east of RA 359.999.
  assert.equal(search({ cone: { ra: 359.999, dec: 28.5375, radiusArcsec: 400 } }).length, 2);
});

test('angles parse degrees and sexagesimal', () => {
  assert.equal(parseAngle('150.1191', 'ra'), 150.1191);
  assert.equal(parseAngle('10:00:00', 'ra'), 150);
  assert.equal(parseAngle('10h00m30s', 'ra'), 150.125);
  assert.equal(parseAngle('12°30\'', 'ra'), 12.5);
  assert.equal(parseAngle('12d30m', 'ra'), 12.5);
  assert.equal(parseAngle('12h30m', 'ra'), 187.5);
  assert.equal(parseAngle('-00 30 00', 'dec'), -0.5);
  assert.equal(parseAngle('+02:12:36', 'dec'), 2.21);
  assert.equal(parseAngle('12°30\'', 'dec'), 12.5);
  for (const [input, kind] of [['360', 'ra'], ['-1', 'ra'], ['91', 'dec'], ['10:61:00', 'ra'], ['abc', 'dec'], ['', 'ra']]) {
    assert.equal(parseAngle(input, kind), null, `${input} as ${kind}`);
  }
});
