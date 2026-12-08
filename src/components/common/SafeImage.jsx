import React, { useState, useEffect } from 'react';
import { getSafeImageUrl, handleImageError } from '../../utils/imageUrl';

/**
 * SafeImage component: renders dynamic images from the backend API/DB.
 * When `src` is missing or fails to load, displays a clean neutral CSS placeholder
 * instead of any hardcoded business/jewellery fallback image.
 */
export default function SafeImage({
  src,
  alt = '',
  className = '',
  variant = '',
  style = {},
  fallback = null,
  placeholderText = '',
  objectFit = 'contain',
  objectPosition = 'center',
  ...props
}) {
  const resolvedSrc = getSafeImageUrl(src, fallback);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || broken || (typeof resolvedSrc === 'string' && resolvedSrc.startsWith('var('))) {
    return (
      <div
        className={`vwl-img-placeholder ${className}`.trim()}
        style={style}
        role="img"
        aria-label={alt || 'Image placeholder'}
      >
        {placeholderText ? <span>{placeholderText}</span> : null}
      </div>
    );
  }

  const variantClass = variant ? `vwl-img vwl-img--${variant}` : 'vwl-img';

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={`${variantClass} ${className}`.trim()}
      style={{ width: '100%', height: '100%', objectFit, objectPosition, display: 'block', ...style }}
      onError={(e) => handleImageError(e, () => setBroken(true))}
      {...props}
    />
  );
}
