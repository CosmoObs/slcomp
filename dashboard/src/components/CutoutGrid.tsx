import React, { memo, useState } from 'react';
import { Box, Grid, Typography, Paper, Skeleton, Link } from '@mui/material';
import { buildCutoutUrl } from '../api';
import type { CutoutRecord } from '../types';

interface Props {
  survey: string;
  cutouts: CutoutRecord[];
}

const BAND_LABELS: Record<string, string> = { trilogy: 'Trilogy RGB', lsb: 'DESI Legacy Sky Browser' };

export const CutoutGrid: React.FC<Props> = memo(({ survey, cutouts }) => (
  <Box sx={{ mt: 2 }}>
    <Typography variant="h6" gutterBottom>{survey}</Typography>
    <Grid container spacing={2}>
      {cutouts.map(c => (
        <Grid key={c.file_path} size={{ xs: 6, sm: 4, lg: 3 }}>
          <CutoutCard record={c} />
        </Grid>
      ))}
    </Grid>
  </Box>
));

CutoutGrid.displayName = 'CutoutGrid';

// Native lazy loading defers off-screen images; the browser HTTP cache serves repeats.
const CutoutCard: React.FC<{ record: CutoutRecord }> = memo(({ record }) => {
  const url = buildCutoutUrl(record.file_path);
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
  return (
    <Paper sx={{ p: 0, textAlign: 'center' }}>
      <Typography variant="caption" sx={{ fontWeight: 700, letterSpacing: 0.5 }}>{BAND_LABELS[record.band] ?? record.band}</Typography>
      <Box sx={{ mt: 1, position: 'relative', width: '100%', maxWidth: 220, mx: 'auto', pt: '100%', overflow: 'hidden' }}>
        {state === 'loading' && <Skeleton variant="rectangular" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />}
        {state !== 'error' && (
          <Link href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${record.survey} ${record.band} image in a new tab`}>
            <img
              src={url}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              alt={`${record.JNAME} · ${record.survey} · ${record.band}`}
              onLoad={() => setState('loaded')}
              onError={() => setState('error')}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: state === 'loaded' ? 1 : 0 }}
            />
          </Link>
        )}
        {state === 'error' && (
          <Typography variant="caption" color="error" sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', px: 0.5 }}>
            Image unavailable
          </Typography>
        )}
      </Box>
    </Paper>
  );
});

CutoutCard.displayName = 'CutoutCard';
