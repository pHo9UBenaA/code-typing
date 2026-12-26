import alert from '../icons/alert-16.svg?raw';
import arrowDown from '../icons/arrow-down-16.svg?raw';
import gear from '../icons/gear-16.svg?raw';
import info from '../icons/info-16.svg?raw';
import moon from '../icons/moon-16.svg?raw';
import sun from '../icons/sun-16.svg?raw';
import triangleRight from '../icons/triangle-right-16.svg?raw';
import x from '../icons/x-16.svg?raw';

const icons = { alert, arrowDown, gear, info, moon, sun, triangleRight, x };

export type IconName = keyof typeof icons;

export function octicon(name: IconName) {
  const path = icons[name].match(/<path d="([^"]+)"/)?.[1];
  return (
    <span class="octicon" aria-hidden="true">
      <svg viewBox="0 0 16 16">
        <path d={path} />
      </svg>
    </span>
  );
}
