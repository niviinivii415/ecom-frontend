import React from 'react';
import { Heart } from 'lucide-react';
import SafeImage from '../common/SafeImage';

const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

export default function ProductCard({
  product,
  onClick,
  onAddToCart,
  onToggleWishlist,
  isWishlisted = false,
  categoryLabel,
  addLabel = 'Add to Bag',
  showWishlist = false,
  className = ''
}) {
  if (!product) return null;

  const img = product.image_url || product.images?.[0]?.image_url || product.i;
  const price = parseFloat(product.selling_price || product.price || 0);
  const originalPrice = parseFloat(product.original_price || 0);
  const discountPct = originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;
  const badgeText = product.badge || (product.is_new ? 'New' : discountPct >= 10 ? `${discountPct}% Off` : '');

  return (
    <article
      className={`pc vwl-card ${className}`}
      onClick={() => onClick && onClick(product)}
      style={{ cursor: 'pointer', position: 'relative' }}
    >
      {/* Top-Left Badge */}
      {badgeText && (
        <div
          style={{
            position: 'absolute',
            top: '8px',
            left: '8px',
            zIndex: 2,
            background: 'linear-gradient(135deg, #f6dda0, #d4af37)',
            color: '#1a0418',
            fontSize: '9.5px',
            fontWeight: 700,
            padding: '2.5px 8px',
            borderRadius: '999px',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            boxShadow: '0 2px 8px rgba(0,0,0,0.35)'
          }}
        >
          {badgeText}
        </div>
      )}

      {/* Optional Wishlist Heart */}
      {showWishlist && onToggleWishlist && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product);
          }}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            zIndex: 2,
            background: 'rgba(20, 2, 16, 0.78)',
            border: '1px solid var(--line)',
            borderRadius: '50%',
            width: '28px',
            height: '28px',
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
            color: isWishlisted ? '#f87171' : 'var(--gold)'
          }}
        >
          <Heart size={13} fill={isWishlisted ? '#f87171' : 'none'} />
        </button>
      )}

      {/* Standardized 1:1 Square Image Container */}
      <div className="wr product-image-container" style={{ background: 'radial-gradient(circle, #2b0722 0%, #170213 100%)' }}>
        <div className="im">
          <SafeImage
            src={img}
            alt={product.name}
            objectFit="contain"
            objectPosition="center"
            loading="lazy"
          />
        </div>
      </div>

      {/* Compact Content Body */}
      <div className="in">
        <small>{categoryLabel || product.category?.name || product.c || 'Jewellery'}</small>
        <h3 title={product.name}>{product.name}</h3>
        <div className="row">
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span className="pr">{inr(price)}</span>
            {originalPrice > price && (
              <span style={{ fontSize: '10.5px', textDecoration: 'line-through', opacity: 0.5, lineHeight: 1.1 }}>
                {inr(originalPrice)}
              </span>
            )}
          </div>
          {onAddToCart && (
            <button
              type="button"
              className="add"
              onClick={(e) => {
                e.stopPropagation();
                onAddToCart(e, product);
              }}
              title="Add to shopping bag"
            >
              {addLabel}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
