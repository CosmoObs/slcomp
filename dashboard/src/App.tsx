import React, { useMemo, useState, lazy, Suspense, useCallback, useRef } from 'react';
import { AppBar, Alert, Box, Chip, Collapse, Container, Divider, InputAdornment, LinearProgress, Tab, Tabs, TextField, Toolbar, Typography, Paper, IconButton, Tooltip, Button, CircularProgress, Stack, useMediaQuery, useTheme } from '@mui/material';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import GitHubIcon from '@mui/icons-material/GitHub';
import PublicIcon from '@mui/icons-material/Public';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import { useQuery } from '@tanstack/react-query';
import { loadCatalog, loadDetails, dataBucket } from './api';
import type { CatalogObject, ObjectDetails } from './api';
import { buildSearchIndex, emptyFilters, facetCounts, filterCatalog } from './catalogSearch';
import type { CatalogFilters } from './catalogSearch';
import { FiltersDrawer } from './components/FiltersDrawer';
import type { Facets, NumericFilterConfig } from './components/FiltersDrawer';
import { ObjectsTable } from './components/ObjectsTable';
import { useDebounce } from './hooks/useDebounce';
import { useViewportHeight } from './hooks/useViewportHeight';
import type { CutoutRecord } from './types';

const DataTables = lazy(() => import('./components/DataTables').then(m => ({ default: m.DataTables })));
const CutoutGrid = lazy(() => import('./components/CutoutGrid').then(m => ({ default: m.CutoutGrid })));
const ObservatorySurprise = lazy(() => import('./components/ObservatorySurprise').then(m => ({ default: m.ObservatorySurprise })));
const SkyMap = lazy(() => import('./components/SkyMap').then(m => ({ default: m.SkyMap })));

const EMPTY_DETAILS: ObjectDetails = { database: [], consolidated: [], cutouts: [] };
const EMPTY_DOMAIN: Record<string, { min: number; max: number }> = {};
const EMPTY_FACETS: Facets = { systemClasses: [], lensTypes: [], sourceTypes: [], surveys: [], references: [] };
const NEIGHBOUR_RADIUS_ARCSEC = 60;

const NUMERIC_FIELDS = [
  { key: 'RA', label: 'RA' },
  { key: 'DEC', label: 'DEC' },
  { key: 'z_L', label: 'z_L' },
  { key: 'z_S', label: 'z_S' }
] as const satisfies readonly NumericFilterConfig[];

const LIST_FILTERS = [
  ['systemClasses', 'Class'],
  ['lensTypes', 'Lens'],
  ['sourceTypes', 'Source'],
  ['surveys', 'Images']
] as const;

const isFiltersEmpty = (f: CatalogFilters) =>
  !f.search && !f.cone && f.references.length === 0 && LIST_FILTERS.every(([key]) => f[key].length === 0) &&
  Object.values(f.numeric).every(v => v == null);

// "Storfer et al. (2024) - doi:..." -> "Storfer et al. (2024)"
const shortReference = (reference: string) => reference.split(' - ')[0];
const formatRadius = (arcsec: number) => arcsec >= 3600 ? `${Number((arcsec / 3600).toFixed(3))}°` : arcsec >= 60 ? `${Number((arcsec / 60).toFixed(2))}′` : `${Number(arcsec.toFixed(1))}″`;
const formatValue = (value: unknown, digits: number) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';

const ALIAS_PREVIEW = 10;
const ALIAS_PREVIEW_PHONE = 4;
// Page width cap: fills laptops and desktops, keeps lines readable on ultrawide screens.
const PAGE_MAX_WIDTH = 2560;
const PAGE_PADDING = { xs: 2, md: 3, xl: 5 };

// Some systems carry hundreds of names (e.g. arc components), so the list starts collapsed.
const AliasList: React.FC<{ names: string[]; preview: number }> = ({ names, preview }) => {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? names : names.slice(0, preview);
  return (
    <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, overflowWrap: 'anywhere', maxHeight: expanded ? 240 : undefined, overflowY: 'auto' }}>
      <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>Also known as: </Box>{shown.join(', ')}
      {names.length > preview && (
        <Button size="small" onClick={() => setExpanded(e => !e)} sx={{ ml: 1, py: 0, minWidth: 'auto' }}>
          {expanded ? 'Show fewer' : `+${(names.length - preview).toLocaleString()} more`}
        </Button>
      )}
    </Typography>
  );
};

function tabProps(index: number) {
  return { id: `tab-${index}`, 'aria-controls': `tabpanel-${index}` };
}

const App: React.FC = () => {
  const { data: catalog, isLoading: dbLoading, error: dbError } = useQuery({ queryKey: ['catalog'], queryFn: ({ signal }) => loadCatalog(signal), staleTime: Infinity });
  const [jname, setJName] = useState<string>('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filters, setFilters] = useState<CatalogFilters>(emptyFilters);
  const [tab, setTab] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const theme = useTheme();
  const twoColumns = useMediaQuery(theme.breakpoints.up('md'));
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'));
  // On md+ the results list is sticky and fills the window, so it stays in view while the details scroll.
  const panelHeight = Math.max(420, useViewportHeight() - 32);
  const detailsRef = useRef<HTMLDivElement | null>(null);

  const objects = useMemo(() => catalog?.objects ?? [], [catalog]);
  const domain = catalog?.domain ?? EMPTY_DOMAIN;
  const searchIndex = useMemo(() => catalog ? buildSearchIndex(catalog) : null, [catalog]);
  const objectByJName = useMemo(() => new Map(objects.map(o => [o.JNAME, o])), [objects]);

  const facets = useMemo<Facets>(() => {
    if (!catalog) return EMPTY_FACETS;
    return {
      systemClasses: facetCounts(objects, 'systemClass'),
      lensTypes: facetCounts(objects, 'lensType'),
      sourceTypes: facetCounts(objects, 'sourceType'),
      surveys: facetCounts(objects, 'surveys'),
      references: facetCounts<number>(objects, 'references')
        .map(f => ({ ...f, label: shortReference(catalog.references[f.value]), title: catalog.references[f.value] }))
        .sort((a, b) => a.label.localeCompare(b.label))
    };
  }, [catalog, objects]);

  const bucket = dataBucket(jname);
  const selectDetails = useCallback((shard: Record<string, ObjectDetails>) => shard[jname] ?? EMPTY_DETAILS, [jname]);
  const { data: details = EMPTY_DETAILS, isLoading: detailsLoading, error: detailsError } = useQuery({
    queryKey: ['object-details', bucket], enabled: !!jname,
    queryFn: ({ signal }) => loadDetails(bucket, signal), select: selectDetails,
    staleTime: Infinity, gcTime: 2 * 60 * 1000
  });

  const debouncedSearch = useDebounce(filters.search, 150);
  const results = useMemo(
    () => catalog && searchIndex ? filterCatalog(catalog, searchIndex, { ...filters, search: debouncedSearch }) : [],
    [catalog, searchIndex, filters, debouncedSearch]
  );
  // The map only needs positions; slim objects keep worker messages small.
  const mapObjects = useMemo(() => results.map(({ object }) => ({ JNAME: object.JNAME, RA: object.RA, DEC: object.DEC })), [results]);

  const surveyImages = useMemo(() => {
    const groups = new Map<string, CutoutRecord[]>();
    for (const cutout of details.cutouts) {
      const group = groups.get(cutout.survey);
      if (group) group.push(cutout); else groups.set(cutout.survey, [cutout]);
    }
    const rank = (c: CutoutRecord) => c.band === 'lsb' ? 0 : c.band === 'trilogy' ? 1 : 2;
    return Array.from(groups).sort(([a], [b]) => a.localeCompare(b)).map(([survey, images]) => ({
      survey, images: [...images].sort((a, b) => rank(a) - rank(b))
    }));
  }, [details.cutouts]);

  const resetFilters = useCallback(() => setFilters(emptyFilters()), []);
  const handleSurprise = useCallback(() => setSurpriseOpen(true), []);
  const updateFilters = useCallback((patch: Partial<CatalogFilters>) => setFilters(prev => ({ ...prev, ...patch })), []);

  const selectedObject: CatalogObject | undefined = objectByJName.get(jname);
  const selectedPosition = selectedObject && typeof selectedObject.RA === 'number' && typeof selectedObject.DEC === 'number'
    ? { ra: selectedObject.RA, dec: selectedObject.DEC } : null;
  // In the single-column layout the details sit below the list: bring them into view on every
  // selection, including a repeat of the current one (the frame waits for the details to render).
  const handleJNameSelect = useCallback((j: string) => {
    setJName(j);
    if (!twoColumns) requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [twoColumns]);
  const searchAround = () => { if (selectedPosition) updateFilters({ cone: { ...selectedPosition, radiusArcsec: NEIGHBOUR_RADIUS_ARCSEC } }); };

  const activeNumericKeys = Object.entries(filters.numeric).filter(([, v]) => !!v).map(([k]) => k);
  const advancedFilterCount = filters.references.length + activeNumericKeys.length + (filters.cone ? 1 : 0) +
    LIST_FILTERS.reduce((n, [key]) => n + filters[key].length, 0);
  const anyLoading = dbLoading || (!!jname && detailsLoading);
  const anyError = dbError || detailsError;
  const searchPending = filters.search.trim() !== debouncedSearch.trim();

  return (
    <Box sx={{ minHeight: '100vh' }}>
      <AppBar position="static" elevation={0}>
        <Toolbar sx={{ gap: 2, maxWidth: PAGE_MAX_WIDTH, width: '100%', mx: 'auto', px: PAGE_PADDING }}>
          <Box component="img" src={`${import.meta.env.BASE_URL}slcomp.webp`} alt="SLComp" sx={{ width: 88, height: 38, objectFit: 'contain' }} />
          <Box sx={{ flex: 1 }} />
          <Tooltip title="View repository on GitHub">
            <IconButton component="a" href="https://github.com/CosmoObs/slcomp" target="_blank" rel="noopener noreferrer" aria-label="View repository on GitHub">
              <GitHubIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>
      <Container maxWidth={false} component="main" sx={{ maxWidth: PAGE_MAX_WIDTH, px: PAGE_PADDING, py: { xs: 2, md: 3 } }}>
        <Typography variant="h4" sx={{ mb: { xs: 2, md: 3 }, fontSize: { xs: '1.45rem', sm: '1.85rem' } }}>Explore LaStBeRu Systems</Typography>

        {anyError && <Alert severity="error" sx={{ mb: 2 }}>Could not load catalog data. {String(anyError)}</Alert>}
        <Box sx={{ mb: 3 }}>
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
            <TextField
              fullWidth
              placeholder={isPhone ? 'JNAME, name or reference' : 'Search a JNAME, name (e.g. SDSS J1243+2455, Abell 2744) or reference (e.g. Storfer 2024)'}
              value={filters.search}
              onChange={e => updateFilters({ search: e.target.value })}
              onKeyDown={e => {
                if (e.key === 'Enter' && !searchPending && results.length === 1) handleJNameSelect(results[0].object.JNAME);
              }}
              slotProps={{
                htmlInput: { 'aria-label': 'Search catalog by JNAME, name or reference' },
                input: {
                  startAdornment: <InputAdornment position="start"><SearchIcon sx={{ color: 'text.secondary' }} /></InputAdornment>,
                  endAdornment: filters.search ? <InputAdornment position="end"><IconButton size="small" aria-label="Clear search" onClick={() => updateFilters({ search: '' })}><CloseIcon fontSize="small" /></IconButton></InputAdornment> : undefined
                }
              }}
              sx={{ flex: '1 1 300px' }}
            />
            <Button variant="text" startIcon={<FilterAltIcon />} onClick={() => setDrawerOpen(p => !p)} sx={{ height: 48 }}>
              Filters & cone search{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}
            </Button>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 1.5, flexWrap: 'wrap' }}>
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }} aria-live="polite">
              {dbLoading ? 'Loading catalog…' : `${results.length.toLocaleString()} of ${objects.length.toLocaleString()} objects${filters.cone ? ', nearest first' : ''}`}
            </Typography>
            {!isFiltersEmpty(filters) && <Button size="small" onClick={resetFilters}>Reset filters</Button>}
            <Button size="small" startIcon={<PublicIcon />} onClick={() => setMapOpen(prev => !prev)} aria-expanded={mapOpen} aria-controls="sky-map-panel" color={mapOpen ? 'primary' : 'inherit'}>
              {mapOpen ? 'Hide sky map' : 'Show sky map'}
            </Button>
          </Box>
          {advancedFilterCount > 0 && (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
              {filters.cone && <Chip color="primary" size="small" label={`Cone: RA ${filters.cone.ra.toFixed(5)}°, Dec ${filters.cone.dec.toFixed(5)}°, r = ${formatRadius(filters.cone.radiusArcsec)}`} onDelete={() => updateFilters({ cone: null })} />}
              {LIST_FILTERS.flatMap(([key, label]) => filters[key].map(value =>
                <Chip key={`${key}-${value}`} size="small" label={`${label}: ${value}`} onDelete={() => updateFilters({ [key]: filters[key].filter(v => v !== value) })} />))}
              {catalog && filters.references.map(ref => <Chip key={`ref-${ref}`} size="small" label={shortReference(catalog.references[ref])} onDelete={() => updateFilters({ references: filters.references.filter(r => r !== ref) })} />)}
              {activeNumericKeys.map(key => <Chip key={key} size="small" label={`${key}: ${filters.numeric[key]!.map(v => Number(v.toFixed(3))).join(' – ')}`} onDelete={() => updateFilters({ numeric: { ...filters.numeric, [key]: null } })} />)}
            </Box>
          )}
        </Box>

        <Collapse in={mapOpen} unmountOnExit>
          <Box id="sky-map-panel" sx={{ mb: 3 }}>
            <Suspense fallback={<CircularProgress size={24} />}><SkyMap objects={mapObjects} selected={jname} onSelect={handleJNameSelect} onSurprise={isFiltersEmpty(filters) ? handleSurprise : undefined} height={280} /></Suspense>
          </Box>
        </Collapse>

        {dbLoading && !objects.length ? (
          <Paper sx={{ py: 10, textAlign: 'center' }}>
            <CircularProgress size={28} sx={{ mb: 2 }} />
            <Typography color="text.secondary">Loading the catalog…</Typography>
          </Paper>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '300px minmax(0, 1fr)', lg: '360px minmax(0, 1fr)', xl: '400px minmax(0, 1fr)' }, gap: { xs: 2, md: 3 }, alignItems: 'start' }}>
            <Box sx={{ position: { md: 'sticky' }, top: { md: 16 }, minWidth: 0 }}>
              <ObjectsTable results={results} onSelect={handleJNameSelect} selected={jname} height={panelHeight} />
            </Box>
            <Paper ref={detailsRef} sx={{ minWidth: 0, overflow: 'hidden', minHeight: { xs: jname ? 'calc(100vh - 16px)' : 0, md: panelHeight }, scrollMarginTop: 8 }}>
              {jname ? (
                <>
                  <Box sx={{ p: { xs: 2, md: 3 } }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 1 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="overline" color="text.secondary">Object details</Typography>
                        <Typography variant="h5" sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{jname}</Typography>
                      </Box>
                      <Box sx={{ display: 'flex', gap: 0.5 }}>
                        <Tooltip title={`Find objects within ${NEIGHBOUR_RADIUS_ARCSEC}″`}>
                          <span>{isPhone
                            ? <IconButton size="small" color="primary" onClick={searchAround} disabled={!selectedPosition} aria-label="Search around"><TravelExploreIcon fontSize="small" /></IconButton>
                            : <Button size="small" startIcon={<TravelExploreIcon />} onClick={searchAround} disabled={!selectedPosition}>Search around</Button>}</span>
                        </Tooltip>
                        <Tooltip title="Clear selection"><IconButton size="small" onClick={() => setJName('')} aria-label="Clear selection"><CloseIcon fontSize="small" /></IconButton></Tooltip>
                      </Box>
                    </Box>
                    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
                      {selectedObject?.systemClass && <Chip size="small" color="primary" variant="outlined" label={selectedObject.systemClass} />}
                      {selectedObject?.lensType && <Chip size="small" variant="outlined" label={`Lens: ${selectedObject.lensType}`} />}
                      {selectedObject?.sourceType && <Chip size="small" variant="outlined" label={`Source: ${selectedObject.sourceType}`} />}
                      {!results.some(r => r.object.JNAME === jname) && <Chip size="small" label="Outside current results" />}
                    </Stack>
                    {!!selectedObject?.names.length && <AliasList key={jname} names={selectedObject.names} preview={isPhone ? ALIAS_PREVIEW_PHONE : ALIAS_PREVIEW} />}
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: { xs: 1, md: 2 }, mt: 3 }}>
                      {[['RA (°)', formatValue(selectedObject?.RA, 5)], ['DEC (°)', formatValue(selectedObject?.DEC, 5)], ['Lens z', formatValue(selectedObject?.z_L, 3)], ['Source z', formatValue(selectedObject?.z_S, 3)]].map(([label, value]) => (
                        <Box key={label}>
                          <Typography variant="caption" color="text.secondary">{label}</Typography>
                          <Typography variant="body2" sx={{ fontFamily: 'monospace', mt: 0.5, overflowWrap: 'anywhere' }}>{value}</Typography>
                        </Box>
                      ))}
                    </Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>Consolidated values. See the tables below for every reported value.</Typography>
                  </Box>
                  <Divider />
                  <Tabs value={tab} onChange={(_, value: number) => setTab(value)} variant="scrollable" sx={{ px: { xs: 2, md: 3 } }}>
                    <Tab label={`Records (${selectedObject?.recordCount ?? details.database.length})`} {...tabProps(0)} />
                    <Tab label={`Images (${selectedObject?.imageCount ?? details.cutouts.length})`} {...tabProps(1)} />
                  </Tabs>
                  {anyLoading && <LinearProgress />}
                  <Box role="tabpanel" id={`tabpanel-${tab}`} aria-labelledby={`tab-${tab}`} sx={{ p: { xs: 2, md: 3 } }}>
                    <Suspense fallback={<Typography variant="body2" color="text.secondary">Loading details…</Typography>}>
                      {detailsLoading ? <Typography variant="body2" color="text.secondary">Loading details…</Typography> : <>
                        {tab === 0 && <DataTables database={details.database} consolidated={details.consolidated} />}
                        {tab === 1 && (details.cutouts.length ? surveyImages.map(({ survey, images }) =>
                          <CutoutGrid key={survey} survey={survey} cutouts={images} />
                        ) : <Typography variant="body2" color="text.secondary">No cutout images available for this object.</Typography>)}
                      </>}
                    </Suspense>
                  </Box>
                </>
              ) : (
                <Box sx={{ minHeight: { xs: 240, md: panelHeight }, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: 3, textAlign: 'center' }}>
                  <SearchIcon sx={{ color: 'text.secondary', fontSize: 32, mb: 2 }} />
                  <Typography variant="h6" sx={{ mb: 1 }}>Explore an object</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 360 }}>Search by JNAME, any catalog name or reference, or open Filters for a cone search around RA/Dec. Select a result to view its records and survey images.</Typography>
                </Box>
              )}
            </Paper>
          </Box>
        )}
      </Container>
      {surpriseOpen && <Suspense fallback={<CircularProgress size={24} />}><ObservatorySurprise open onClose={() => setSurpriseOpen(false)} /></Suspense>}
      <FiltersDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} facets={facets} numericFields={NUMERIC_FIELDS} domain={domain} value={filters} onChange={setFilters} onReset={resetFilters} selectedPosition={selectedPosition} totalCount={objects.length} filteredCount={results.length} />
    </Box>
  );
};

export default App;
