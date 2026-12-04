import type { DataRecord, ConsolidatedRecord, CutoutRecord } from './types';
export { dataBucket } from './dataBucket';

// When deployed on GitHub Pages the app is served from /<repo-name>/.
// We build URLs relative to Vite's injected BASE_URL so static JSON in
// public/data/ resolves correctly under any subpath.
const BASE_URL: string = (import.meta as { env?: Record<string, string> }).env?.BASE_URL || '/';

const buildDataUrl = (file: string) => {
  const base = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`;
  return `${base}data/${file}`;
};

async function fetchJson<T>(file: string, signal?: AbortSignal): Promise<T> {
  const url = buildDataUrl(file);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  let timedOut = false;
  const timeoutId = setTimeout(() => { timedOut = true; controller.abort(); }, 30000);

  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to fetch ${url} (HTTP ${res.status}) - First 120 chars: ${text.slice(0, 120)}`);
    }
    return await res.json();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timedOut) {
      throw new Error(`Request timeout for ${url}`, { cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', abort);
  }
}

export interface CatalogObject {
  JNAME: string;
  RA: number | null;
  DEC: number | null;
  z_L: number | null;
  z_S: number | null;
  systemClass: string | null;
  lensType: string | null;
  sourceType: string | null;
  names: string[];
  references: number[];
  surveys: string[];
  recordCount: number;
  imageCount: number;
}
export interface CatalogIndex {
  objects: CatalogObject[];
  references: string[];
  domain: Record<string, { min: number; max: number }>;
}
export interface ObjectDetails {
  database: DataRecord[];
  consolidated: ConsolidatedRecord[];
  cutouts: CutoutRecord[];
}
export const loadCatalog = (signal?: AbortSignal): Promise<CatalogIndex> => fetchJson('catalog.json', signal);
export const loadDetails = (bucket: string, signal?: AbortSignal): Promise<Record<string, ObjectDetails>> => fetchJson(`objects/${bucket}.json`, signal);

// Cutout images load straight into <img>: no fetch, custom header or CORS
// preflight, so each image costs one request and the browser HTTP cache applies.
// VITE_S3_ENDPOINT may include a scheme; otherwise VITE_S3_SCHEME (default https).
// In dev, requests go through the Vite proxy in vite.config.ts.
const env = (import.meta as { env?: Record<string, string> }).env || {};
const RAW_ENDPOINT: string | undefined = env.VITE_S3_ENDPOINT;
const ENDPOINT_SCHEME: string = (env.VITE_S3_SCHEME || 'https').replace(/:$/, '');

export const buildCutoutUrl = (objectKey: string): string => {
  const cleaned = objectKey.trim().replace(/^\/+/, '');
  const path = (cleaned.startsWith('Cutouts/') ? cleaned : `Cutouts/${cleaned}`).split('/').map(encodeURIComponent).join('/');
  if (env.DEV) return '/proxy-cutouts/' + path.replace(/^Cutouts\//, '');
  if (!RAW_ENDPOINT) {
    const base = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`;
    return `${base}${path}`;
  }
  let base = RAW_ENDPOINT.trim();
  if (!/^https?:\/\//i.test(base)) base = `${ENDPOINT_SCHEME}://${base}`;
  return `${base.replace(/\/$/, '')}/slcomp/${path}`;
};
