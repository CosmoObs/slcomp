import type { CatalogIndex, CatalogObject } from './api';

export type RadiusUnit = 'arcsec' | 'arcmin' | 'deg';
export const RADIUS_UNITS: Record<RadiusUnit, number>;

export interface ConeFilter { ra: number; dec: number; radiusArcsec: number }
export interface CatalogFilters {
  search: string;
  references: number[];
  systemClasses: string[];
  lensTypes: string[];
  sourceTypes: string[];
  surveys: string[];
  numeric: Record<string, [number, number] | null>;
  cone: ConeFilter | null;
}
export interface SearchIndex {
  names: { jname: string; aliases: string[] }[];
  vectors: Float64Array;
  references: string[];
}
export interface SearchResult { object: CatalogObject; matchedName: string | null; separation: number | null }
export interface FacetCount<T = string> { value: T; count: number }

export function normalizeName(value: string): string;
export function parseAngle(input: string, kind: 'ra' | 'dec'): number | null;
export function separationArcsec(ra1: number, dec1: number, ra2: number, dec2: number): number;
export function buildSearchIndex(catalog: CatalogIndex): SearchIndex;
export function emptyFilters(): CatalogFilters;
export function filterCatalog(catalog: CatalogIndex, index: SearchIndex, filters: CatalogFilters): SearchResult[];
export function facetCounts<T = string>(objects: CatalogObject[], key: keyof CatalogObject): FacetCount<T>[];
