import { Overlay } from './Overlay';
import type { OverlayProps } from './Overlay';

/** Side panel over the page (the shop on narrow screens). */
export function Drawer({ side = 'left', ...props }: OverlayProps & { side?: 'left' | 'right' }) {
  return <Overlay {...props} placement={side} />;
}

/** Bottom sheet (results on phones). */
export function Sheet(props: OverlayProps) {
  return <Overlay {...props} placement="bottom" />;
}
