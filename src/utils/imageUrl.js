// Utility for normalizing dynamic image URLs without hardcoded business image fallbacks
export const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL
    ? import.meta.env.VITE_BACKEND_URL.replace(/\/+$/, '')
    : import.meta.env.VITE_API_URL
      ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
      : import.meta.env.PROD
        ? ''
        : 'http://127.0.0.1:5001';

export const DEFAULT_PLACEHOLDER = null;

/**
 * Resolves a dynamic image path or URL. Returns `fallback` (default `null`) when
 * empty or when a legacy CSS variable (`var(--i-...)`) is passed.
 */
export function getSafeImageUrl(img, fallback = null) {
  if (!img || typeof img !== 'string') return fallback;
  const trimmed = img.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return fallback;
  if (trimmed.startsWith('var(')) return fallback;

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    // Strip hardcoded localhost / 127.0.0.1 origin from legacy DB records so production resolves via current origin/proxy
    const localMatch = trimmed.match(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/uploads\/.+)$/i);
    if (localMatch) {
      return localMatch[1];
    }
    return trimmed;
  }

  if (trimmed.startsWith('/uploads/')) {
    return trimmed;
  }

  if (trimmed.startsWith('uploads/')) {
    return `/${trimmed}`;
  }

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  return `/${trimmed}`;
}

export const getImageUrl = getSafeImageUrl;

/**
 * Handles broken `<img>` loads:
 * 1. Retries once against BACKEND_URL when a `/uploads/...` path fails on the current origin.
 * 2. Invokes `onBrokenOrFallback` callback (used by SafeImage to render neutral placeholder)
 *    or hides the broken image element cleanly.
 */
export function handleImageError(e, onBrokenOrFallback = null) {
  const target = e?.currentTarget || e?.target;
  if (!target) return;

  if (!target.dataset.retriedBackend && BACKEND_URL) {
    const currentSrc = target.getAttribute('src') || '';
    if (currentSrc.startsWith('/uploads/')) {
      target.dataset.retriedBackend = 'true';
      target.src = `${BACKEND_URL}${currentSrc}`;
      return;
    }
  }

  target.onerror = null;

  if (typeof onBrokenOrFallback === 'function') {
    onBrokenOrFallback();
    return;
  }

  if (typeof onBrokenOrFallback === 'string' && onBrokenOrFallback.trim()) {
    target.src = onBrokenOrFallback;
    return;
  }

  target.style.display = 'none';
}
