const SVG_NS = 'http://www.w3.org/2000/svg';

export type IconName =
  | 'contents'
  | 'settings'
  | 'chevronLeft'
  | 'chevronRight'
  | 'backLeft'
  | 'backRight'
  | 'close';

const ICON_PATHS: Record<IconName, string> = {
  contents: 'M4 6h16M4 12h16M4 18h10',
  settings: 'M4 7h10M18 7h2M14 7a2 2 0 1 0 0 .01M4 12h4M12 12h8M10 12a2 2 0 1 0 0 .01M4 17h12M20 17h0M18 17a2 2 0 1 0 0 .01',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  backLeft: 'M19 12H5M11 6l-6 6 6 6',
  backRight: 'M5 12h14M13 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
};

export function createIcon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'kr-icon');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICON_PATHS[name]);
  svg.append(path);
  return svg;
}
