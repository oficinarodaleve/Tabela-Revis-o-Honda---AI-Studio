export const MAX_MODEL_360_FRAMES = 72;

const DANGEROUS_SCHEME_RE = /^(?:javascript|vbscript|data|file|blob):/i;

export function sanitizeModel360Url(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (DANGEROUS_SCHEME_RE.test(trimmed)) return '';
  if (/[<>`"'\\]/.test(trimmed)) return '';

  // Allow safe root-relative paths like /uploads/pop-110i-360/01.png
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  // Normalize bare uploads/... path to /uploads/...
  if (/^uploads\//i.test(trimmed)) {
    return `/${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function splitRawEntries(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((entry) => (typeof entry === 'string' ? entry.trim() : '')).filter(Boolean);
  }
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((entry) => (typeof entry === 'string' ? entry.trim() : '')).filter(Boolean);
      }
    } catch {
      // Fallback to newline/comma splitting
    }
  }
  return trimmed
    .split(/[\r\n,;]+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function parseModel360Images(raw: unknown): string[] {
  const entries = splitRawEntries(raw);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of entries) {
    const clean = sanitizeModel360Url(entry);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
    if (result.length >= MAX_MODEL_360_FRAMES) break;
  }

  return result;
}

export function findInvalidModel360Entries(raw: unknown): string[] {
  const entries = splitRawEntries(raw);
  const invalid: string[] = [];
  for (const entry of entries) {
    if (!sanitizeModel360Url(entry)) {
      invalid.push(entry);
    }
  }
  return invalid;
}

export function isValidModel360Input(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'string' && !raw.trim()) return true;
  if (Array.isArray(raw) && raw.length === 0) return true;
  return findInvalidModel360Entries(raw).length === 0;
}

export function serializeModel360Images(raw: unknown): string {
  return JSON.stringify(parseModel360Images(raw));
}

export function formatModel360InputText(images: unknown): string {
  return parseModel360Images(images).join('\n');
}

export function sortFilesNaturallyByName(files: File[]): File[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}
