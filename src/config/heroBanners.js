import heroBanner1 from '../assets/banners/hero-banner-1.jpg';
import heroBanner2 from '../assets/banners/hero-banner-2.jpg';
import heroBanner3 from '../assets/banners/hero-banner-3.jpg';
import { getSafeImageUrl } from '../utils/imageUrl';

/**
 * Single source of truth for the 3 hero banner slides using the Vite-bundled
 * assets in `frontend/src/assets/banners/` so local and production builds
 * always render the exact same 3 slides with zero missing or blank frames.
 */
export const HERO_BANNERS = [
  {
    id: 'hero-1',
    kick: 'Vwalah',
    eyebrow: 'Vwalah',
    title: 'Tradition, Beautifully Curated.',
    subtitle: 'Timeless jewellery for every celebration, crafted with elegance.',
    button_text: 'Explore Collection',
    button_link: '#collections',
    cta_text: 'Explore Collection',
    cta_link: '#collections',
    show_button: true,
    desktop_image: heroBanner1,
    mobile_image: heroBanner1,
    object_position: 'center 18%',
    display_order: 1
  },
  {
    id: 'hero-2',
    kick: 'Celebrate Tradition',
    eyebrow: 'Celebrate Tradition',
    title: 'In Every Detail.',
    subtitle: 'Discover the perfect piece for your special moments.',
    button_text: 'Shop the Collection',
    button_link: '/shop',
    cta_text: 'Shop the Collection',
    cta_link: '/shop',
    show_button: true,
    desktop_image: heroBanner2,
    mobile_image: heroBanner2,
    object_position: 'center center',
    display_order: 2
  },
  {
    id: 'hero-3',
    kick: 'Heirloom Collections',
    eyebrow: 'Heirloom Collections',
    title: 'Crafted with elegance.',
    subtitle: 'From necklaces to waist belts, find the piece that tells your story.',
    button_text: '',
    button_link: '',
    cta_text: '',
    cta_link: '',
    show_button: false,
    desktop_image: heroBanner3,
    mobile_image: heroBanner3,
    object_position: 'center center',
    display_order: 3
  }
];

/**
 * Resolves the active mid-page promotional banner (`type === 'promo'`).
 */
export function resolvePromoBanner(apiBanners) {
  const remoteList = Array.isArray(apiBanners) ? apiBanners : [];
  const promo = remoteList
    .filter(
      (b) =>
        b &&
        b.type === 'promo' &&
        (b.is_active === undefined || b.is_active === true || b.is_active === 1)
    )
    .sort((a, b) => (Number(a.display_order) || 0) - (Number(b.display_order) || 0))[0];

  if (!promo) return null;

  const desktopSrc = getSafeImageUrl(promo.desktop_image, null);
  return {
    id: promo.id,
    title: promo.title || '',
    subtitle: promo.subtitle || '',
    kick: promo.kick || '',
    button_text: promo.button_text ?? '',
    button_link: promo.button_link ?? '/shop',
    show_button: promo.show_button === undefined ? true : Boolean(promo.show_button),
    desktop_image: desktopSrc
  };
}
