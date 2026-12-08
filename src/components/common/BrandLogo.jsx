import React from 'react';
import { useStore } from '../../context/StoreContext';
import SafeImage from './SafeImage';

/**
 * BrandLogo: renders the dynamic store logo uploaded in Admin Settings,
 * or a clean CSS gold monogram (`✦`) when no logo is configured.
 */
export default function BrandLogo({ style = {}, className = '' }) {
  const { storeLogo, storeName } = useStore();

  return (
    <span className={`logo ${className}`.trim()} style={style}>
      {storeLogo ? (
        <SafeImage
          src={storeLogo}
          alt={storeName || 'Store logo'}
          objectFit="contain"
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <span className="vwl-logo-monogram" aria-hidden="true">✦</span>
      )}
    </span>
  );
}
