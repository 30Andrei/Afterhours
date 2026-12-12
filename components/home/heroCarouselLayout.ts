import { useWindowDimensions } from 'react-native';

/**
 * Geometry shared by the hero carousel and its loading skeleton, so the skeleton occupies
 * exactly the same space as the real cards and the page doesn't shift when events arrive.
 */
export const MAX_CONTAINER_WIDTH = 460;
// Card width as a fraction of the container (bigger = larger cards)
export const CARD_WIDTH_RATIO = 0.84;
// Snap distance as a fraction of card width. Below 1 means neighbours overlap and peek out
export const SNAP_RATIO = 0.78;
export const SIDE_ROTATION = 40; // degrees
export const PERSPECTIVE = 1200;
// Vertical padding around the cards so tilted side cards aren't clipped
export const LIST_VERTICAL_PADDING = 16;
// Height of the artwork area of a hero card
export const CARD_MEDIA_HEIGHT = 464;
export const DOTS_MARGIN_TOP = 12;

export function useHeroCarouselLayout() {
  const { width: windowWidth } = useWindowDimensions();
  const containerWidth = Math.min(windowWidth, MAX_CONTAINER_WIDTH);
  const cardWidth = Math.round(containerWidth * CARD_WIDTH_RATIO);
  const snapInterval = Math.round(cardWidth * SNAP_RATIO);
  const sideInset = Math.max(0, Math.round((containerWidth - snapInterval) / 2));
  return { containerWidth, cardWidth, snapInterval, sideInset };
}
