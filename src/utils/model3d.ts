export type Model3dSource =
  | { kind: 'gltf'; src: string }
  | { kind: 'embed'; src: string };

const DANGEROUS_SCHEME_RE = /^(?:javascript|vbscript|data|file|blob):/i;
const GLTF_EXTENSION_RE = /\.(?:glb|gltf)(?:[?#]|$)/i;

function extractIframeSrc(input: string): string {
  const trimmed = input.trim();
  if (!/^<iframe\b/i.test(trimmed)) return trimmed;
  const doubleMatch = /\bsrc\s*=\s*"([^"]+)"/i.exec(trimmed);
  if (doubleMatch?.[1]) return doubleMatch[1].trim();
  const singleMatch = /\bsrc\s*=\s*'([^']+)'/i.exec(trimmed);
  if (singleMatch?.[1]) return singleMatch[1].trim();
  const unquotedMatch = /\bsrc\s*=\s*([^\s"'<>`]+)/i.exec(trimmed);
  if (unquotedMatch?.[1]) return unquotedMatch[1].trim();
  return '';
}

export function normalizeModel3dInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const extracted = extractIframeSrc(raw).trim();
  if (!extracted) return '';
  if (DANGEROUS_SCHEME_RE.test(extracted)) return '';

  // Allow safe root-relative paths like /uploads/modelo.glb
  if (extracted.startsWith('/') && !extracted.startsWith('//')) {
    return extracted;
  }

  try {
    const parsed = new URL(extracted);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function isValidModel3dInput(raw: unknown): boolean {
  if (typeof raw !== 'string') return raw === undefined || raw === null;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return normalizeModel3dInput(trimmed) !== '';
}

function toSketchfabEmbedUrl(parsed: URL): string {
  const path = parsed.pathname.replace(/\/+$/, '');
  if (/\/models\/[a-z0-9]+\/embed$/i.test(path)) {
    return parsed.toString();
  }

  // Matches /3d-models/<slug>-<32hex> or /models/<id>
  const modelsMatch = /^\/models\/([a-z0-9]+)$/i.exec(path);
  const slugMatch = /^\/3d-models\/(?:.+-)?([a-f0-9]{16,64})$/i.exec(path);
  const modelId = modelsMatch?.[1] || slugMatch?.[1];
  if (modelId) {
    const embedUrl = new URL(`https://sketchfab.com/models/${modelId}/embed`);
    embedUrl.searchParams.set('autostart', '1');
    embedUrl.searchParams.set('ui_controls', '1');
    embedUrl.searchParams.set('ui_infos', '0');
    embedUrl.searchParams.set('ui_watermark', '0');
    embedUrl.searchParams.set('ui_theme', 'light');
    return embedUrl.toString();
  }

  return parsed.toString();
}

export function classifyModel3dSource(raw: unknown): Model3dSource | null {
  const normalized = normalizeModel3dInput(raw);
  if (!normalized) return null;

  if (GLTF_EXTENSION_RE.test(normalized)) {
    return { kind: 'gltf', src: normalized };
  }

  if (normalized.startsWith('/')) {
    return { kind: 'embed', src: normalized };
  }

  try {
    const parsed = new URL(normalized);
    if (/(?:^|\.)sketchfab\.com$/i.test(parsed.hostname)) {
      return { kind: 'embed', src: toSketchfabEmbedUrl(parsed) };
    }
    return { kind: 'embed', src: parsed.toString() };
  } catch {
    return null;
  }
}
