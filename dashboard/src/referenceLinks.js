const IDENTIFIER = /\b(doi|adsabs):(\S+)/g;

const doiUrl = doi => `https://doi.org/${encodeURI(doi).replace(/[?#]/g, encodeURIComponent)}`;
const adsUrl = bibcode => `https://ui.adsabs.harvard.edu/abs/${encodeURIComponent(bibcode)}/abstract`;

/** Split text into plain parts and {text, href} parts for each doi:/adsabs: identifier. */
export function referenceParts(text) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(IDENTIFIER)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const [whole, scheme, id] = match;
    parts.push({ text: whole, href: scheme === 'doi' ? doiUrl(id) : adsUrl(id) });
    last = match.index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
