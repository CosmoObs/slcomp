import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceParts } from '../src/referenceLinks.js';

test('links DOI identifiers through doi.org', () => {
  assert.deepEqual(referenceParts('Ebeling et al. (1998) - doi:10.1046/j.1365-8711.1998.01949.x'), [
    'Ebeling et al. (1998) - ',
    { text: 'doi:10.1046/j.1365-8711.1998.01949.x', href: 'https://doi.org/10.1046/j.1365-8711.1998.01949.x' }
  ]);
});

test('links ADS bibcodes and escapes their special characters', () => {
  assert.deepEqual(referenceParts('Moraes et al. (2014) - adsabs:2014A&A...1..2M'), [
    'Moraes et al. (2014) - ',
    { text: 'adsabs:2014A&A...1..2M', href: 'https://ui.adsabs.harvard.edu/abs/2014A%26A...1..2M/abstract' }
  ]);
});

test('keeps DOI colons and escapes characters that would break the URL', () => {
  assert.equal(referenceParts('doi:10.1051/0004-6361:20034484')[0].href, 'https://doi.org/10.1051/0004-6361:20034484');
  assert.equal(referenceParts('doi:10.1002/(SICI)1097#x?y')[0].href, 'https://doi.org/10.1002/(SICI)1097%23x%3Fy');
});

test('leaves text without identifiers unchanged', () => {
  assert.deepEqual(referenceParts('lens candidate'), ['lens candidate']);
});
