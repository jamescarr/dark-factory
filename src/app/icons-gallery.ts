/** The icon gallery page: every registered icon at 16, 24 and 48 px, with its name. */
import { iconSvg } from './icon-draw';
import { ICONS } from './icons';

const SIZES = [16, 24, 48];

const list = document.getElementById('icons');
if (!list) throw new Error('the gallery has no list');
for (const icon of ICONS) {
  const item = document.createElement('li');
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = icon.name;
  item.append(...SIZES.map(size => iconSvg(icon, size)), name);
  list.append(item);
}
