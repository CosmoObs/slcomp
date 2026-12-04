import React, { useState, useEffect } from 'react';
import { Drawer, Box, IconButton, Typography, Divider, Slider, ButtonBase, Chip, Stack, Button, Collapse, TextField, MenuItem, Tooltip } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CloseIcon from '@mui/icons-material/Close';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import { parseAngle, RADIUS_UNITS } from '../catalogSearch';
import type { CatalogFilters, FacetCount, RadiusUnit } from '../catalogSearch';

export interface NumericFilterConfig {
  key: string;
  label: string;
}

export interface ReferenceFacet extends FacetCount<number> { label: string; title: string }

export interface Facets {
  systemClasses: FacetCount[];
  lensTypes: FacetCount[];
  sourceTypes: FacetCount[];
  surveys: FacetCount[];
  references: ReferenceFacet[];
}

type ListKey = 'systemClasses' | 'lensTypes' | 'sourceTypes' | 'surveys';

interface Props {
  open: boolean;
  onClose: () => void;
  facets: Facets;
  numericFields: readonly NumericFilterConfig[];
  domain: Record<string, { min: number; max: number }>;
  value: CatalogFilters;
  onChange: (v: CatalogFilters) => void;
  onReset: () => void;
  selectedPosition: { ra: number; dec: number } | null;
  totalCount: number;
  filteredCount: number;
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Box>
    <Typography variant="subtitle2" sx={{ mb: 1 }}>{title}</Typography>
    {children}
  </Box>
);

const ChipFacet: React.FC<{ options: FacetCount[]; selected: string[]; onToggle: (value: string) => void }> = ({ options, selected, onToggle }) => (
  <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
    {options.map(({ value, count }) => {
      const active = selected.includes(value);
      return <Chip key={value} label={`${value} (${count.toLocaleString()})`} size="small" color={active ? 'primary' : 'default'} variant={active ? 'filled' : 'outlined'} onClick={() => onToggle(value)} aria-pressed={active} />;
    })}
  </Stack>
);

const formatDegrees = (value: number) => String(Number(value.toFixed(6)));

const ConeSearch: React.FC<{ value: CatalogFilters['cone']; onApply: (cone: CatalogFilters['cone']) => void; selectedPosition: Props['selectedPosition'] }> = ({ value, onApply, selectedPosition }) => {
  const [ra, setRa] = useState('');
  const [dec, setDec] = useState('');
  const [radius, setRadius] = useState('60');
  const [unit, setUnit] = useState<RadiusUnit>('arcsec');

  // Mirror a cone set elsewhere (e.g. "Search around this object") into the inputs.
  useEffect(() => {
    if (!value) return;
    setRa(formatDegrees(value.ra));
    setDec(formatDegrees(value.dec));
    const bestUnit: RadiusUnit = value.radiusArcsec >= 3600 ? 'deg' : value.radiusArcsec >= 60 && value.radiusArcsec % 60 === 0 ? 'arcmin' : 'arcsec';
    setUnit(bestUnit);
    setRadius(String(Number((value.radiusArcsec / RADIUS_UNITS[bestUnit]).toFixed(4))));
  }, [value]);

  const raDeg = parseAngle(ra, 'ra');
  const decDeg = parseAngle(dec, 'dec');
  const radiusValue = Number(radius);
  const radiusOk = radius.trim() !== '' && Number.isFinite(radiusValue) && radiusValue > 0 && radiusValue * RADIUS_UNITS[unit] <= 180 * 3600;
  const valid = raDeg !== null && decDeg !== null && radiusOk;
  const apply = () => { if (valid) onApply({ ra: raDeg, dec: decDeg, radiusArcsec: radiusValue * RADIUS_UNITS[unit] }); };
  const onKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Enter') apply(); };

  return (
    <Section title="Cone search">
      <Stack spacing={1.5}>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <TextField size="small" label="RA" placeholder="150.1191 or 10:00:28.6" value={ra} onChange={e => setRa(e.target.value)} onKeyDown={onKeyDown}
            error={!!ra && raDeg === null} helperText={ra && raDeg !== null ? `${formatDegrees(raDeg)}°` : ra ? 'Invalid RA' : 'deg or h:m:s'} />
          <TextField size="small" label="Dec" placeholder="2.2058 or +02:12:21" value={dec} onChange={e => setDec(e.target.value)} onKeyDown={onKeyDown}
            error={!!dec && decDeg === null} helperText={dec && decDeg !== null ? `${formatDegrees(decDeg)}°` : dec ? 'Invalid Dec' : 'deg or d:m:s'} />
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <TextField size="small" label="Radius" type="number" value={radius} onChange={e => setRadius(e.target.value)} onKeyDown={onKeyDown} error={!radiusOk} sx={{ flex: 1 }}
            slotProps={{ htmlInput: { min: 0, step: 'any' } }} />
          <TextField size="small" select label="Unit" value={unit} onChange={e => setUnit(e.target.value as RadiusUnit)} sx={{ width: 110 }}>
            <MenuItem value="arcsec">arcsec</MenuItem>
            <MenuItem value="arcmin">arcmin</MenuItem>
            <MenuItem value="deg">deg</MenuItem>
          </TextField>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button size="small" variant="contained" onClick={apply} disabled={!valid}>Apply</Button>
          <Tooltip title={selectedPosition ? '' : 'Select an object first'}>
            <span>
              <Button size="small" startIcon={<MyLocationIcon />} disabled={!selectedPosition}
                onClick={() => { if (selectedPosition) { setRa(formatDegrees(selectedPosition.ra)); setDec(formatDegrees(selectedPosition.dec)); } }}>
                Use selected object
              </Button>
            </span>
          </Tooltip>
          {value && <Button size="small" onClick={() => onApply(null)}>Clear</Button>}
        </Box>
      </Stack>
    </Section>
  );
};

export const FiltersDrawer: React.FC<Props> = ({ open, onClose, facets, numericFields, domain, value, onChange, onReset, selectedPosition, totalCount, filteredCount }) => {
  // Local slider state keeps dragging smooth; filters update on commit.
  const [localNumeric, setLocalNumeric] = useState<Record<string, [number, number]>>({});
  const [refsCollapsed, setRefsCollapsed] = useState(true);

  useEffect(() => {
    const init: Record<string, [number, number]> = {};
    numericFields.forEach(f => {
      const dom = domain[f.key];
      if (dom) init[f.key] = value.numeric[f.key] || [dom.min, dom.max];
    });
    setLocalNumeric(init);
  }, [domain, numericFields, value.numeric]);

  const toggle = (key: ListKey, item: string) => {
    const current = value[key];
    onChange({ ...value, [key]: current.includes(item) ? current.filter(v => v !== item) : [...current, item] });
  };
  const toggleReference = (index: number) => {
    const current = value.references;
    onChange({ ...value, references: current.includes(index) ? current.filter(v => v !== index) : [...current, index] });
  };

  return (
    <Drawer anchor="right" open={open} onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: 380, md: 420 }, maxWidth: '100%', display: 'flex', flexDirection: 'column' } } }}>
      <Box sx={{ p: 2, pb: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="h6">Refine results</Typography>
          <IconButton size="small" onClick={onClose} aria-label="Close filters"><CloseIcon fontSize="small" /></IconButton>
        </Box>
        <Typography variant="caption" color="text.secondary" aria-live="polite">{filteredCount.toLocaleString()} of {totalCount.toLocaleString()} objects</Typography>
      </Box>
      <Divider sx={{ opacity: 0.3 }} />
      <Box sx={{ flex: 1, overflowY: 'auto', p: 2 }}>
        <Stack spacing={2.5}>
          <ConeSearch value={value.cone} onApply={cone => onChange({ ...value, cone })} selectedPosition={selectedPosition} />
          <Divider sx={{ opacity: 0.3 }} />
          <Section title="System class"><ChipFacet options={facets.systemClasses} selected={value.systemClasses} onToggle={v => toggle('systemClasses', v)} /></Section>
          <Section title="Lens type"><ChipFacet options={facets.lensTypes} selected={value.lensTypes} onToggle={v => toggle('lensTypes', v)} /></Section>
          <Section title="Source type"><ChipFacet options={facets.sourceTypes} selected={value.sourceTypes} onToggle={v => toggle('sourceTypes', v)} /></Section>
          <Section title="Images from survey"><ChipFacet options={facets.surveys} selected={value.surveys} onToggle={v => toggle('surveys', v)} /></Section>
          <Box>
            <ButtonBase onClick={() => setRefsCollapsed(c => !c)} aria-expanded={!refsCollapsed} aria-controls="reference-filters" sx={{ width: '100%', display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
              <Typography variant="subtitle2">Reference catalogs{value.references.length ? ` (${value.references.length})` : ''}</Typography>
              {refsCollapsed ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
            </ButtonBase>
            <Collapse id="reference-filters" in={!refsCollapsed} timeout="auto" unmountOnExit>
              <Box sx={{ maxHeight: 260, overflowY: 'auto', mt: 1, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 1, p: 1, background: 'rgba(255,255,255,0.04)' }}>
                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                  {facets.references.map(r => {
                    const active = value.references.includes(r.value);
                    return (
                      <Tooltip key={r.value} title={r.title}>
                        <Chip label={`${r.label} (${r.count.toLocaleString()})`} size="small" color={active ? 'primary' : 'default'} variant={active ? 'filled' : 'outlined'} onClick={() => toggleReference(r.value)} aria-pressed={active} />
                      </Tooltip>
                    );
                  })}
                </Stack>
              </Box>
            </Collapse>
          </Box>
          <Divider sx={{ opacity: 0.3 }} />
          {numericFields.map(f => {
            const dom = domain[f.key];
            if (!dom) return null;
            const current = localNumeric[f.key] || [dom.min, dom.max];
            return (
              <Box key={f.key}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography variant="caption" sx={{ fontWeight: 600, letterSpacing: 0.4 }}>{f.label}</Typography>
                  {value.numeric[f.key] != null && <Button size="small" onClick={() => onChange({ ...value, numeric: { ...value.numeric, [f.key]: null } })} sx={{ fontSize: 10, minWidth: 'auto', p: 0.5, lineHeight: 1 }}>reset</Button>}
                </Box>
                <Slider size="small" value={current} min={dom.min} max={dom.max} step={(dom.max - dom.min) / 1000}
                  onChange={(_, val) => setLocalNumeric(prev => ({ ...prev, [f.key]: val as [number, number] }))}
                  onChangeCommitted={(_, val) => onChange({ ...value, numeric: { ...value.numeric, [f.key]: val as [number, number] } })}
                  getAriaLabel={() => f.label} valueLabelDisplay="auto" sx={{ mt: 1 }} />
                <Typography variant="caption" color="text.secondary">{Number(current[0].toFixed(4))} – {Number(current[1].toFixed(4))}</Typography>
              </Box>
            );
          })}
        </Stack>
      </Box>
      <Divider sx={{ mx: 2, my: 1, opacity: 0.3 }} />
      <Box sx={{ display: 'flex', gap: 1, p: 2, pt: 1 }}>
        <Button fullWidth size="small" variant="outlined" onClick={onReset}>Reset filters</Button>
        <Button fullWidth size="small" variant="contained" onClick={onClose}>Show results</Button>
      </Box>
    </Drawer>
  );
};
