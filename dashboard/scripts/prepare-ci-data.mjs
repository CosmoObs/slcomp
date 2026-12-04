// Minimal representative catalog for CI; deployment always reads the S3 bucket.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const directory = fileURLToPath(new URL('../public/data/', import.meta.url));
await mkdir(directory, { recursive: true });
const jname = 'J000025.5+283211.9';
const records = [
  { JNAME: jname, RA: 0.106464, DEC: 28.53665, Original_ID: 'J0000+2832', Alternative_Name: 'SDSSJ0000+2832', z_L: 0.35, Reference: 'Example et al. (2021) - doi:x' },
  { JNAME: jname, RA: 0.106464, DEC: 28.53665, Original_ID: 'SILO eBOSS 1091', z_S: 1.17, Reference: 'Example II et al. (2022) - doi:y' },
  { JNAME: 'J084317.9+230501.2', RA: 130.8246, DEC: 23.0837, Original_ID: 'Example 1', Reference: 'Example et al. (2021) - doi:x' }
];
const files = {
  database: records,
  consolidated_database: [
    { JNAME: jname, RA: 0.106464, DEC: 28.53665, z_L: 0.35, z_S: 1.17, System_Class: 'lens candidate', Lens_Type: 'GALAXY', Source_Type: 'GALAXY' },
    { JNAME: 'J084317.9+230501.2', RA: 130.8246, DEC: 23.0837, System_Class: 'non-lens catalogue' }
  ],
  cutouts: [{ JNAME: jname, survey: 'DESI Legacy', band: 'lsb', processing: 'lsb', is_rgb: true, file_path: 'example.jpeg' }]
};
for (const [name, data] of Object.entries(files)) await writeFile(`${directory}/${name}.json`, JSON.stringify(data));
