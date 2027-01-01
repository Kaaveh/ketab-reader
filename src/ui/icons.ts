const SVG_NS = 'http://www.w3.org/2000/svg';

export type IconName =
  | 'contents'
  | 'settings'
  | 'chevronLeft'
  | 'chevronRight'
  | 'backLeft'
  | 'backRight'
  | 'close'
  | 'bookmark'
  | 'search'
  | 'note'
  | 'trash'
  | 'eraser';

const ICON_PATHS: Record<IconName, string> = {
  contents: 'M4 6h16M4 12h16M4 18h10',
  settings: 'M4 7h10M18 7h2M14 7a2 2 0 1 1 0 .01M4 12h4M12 12h8M8 12a2 2 0 1 1 0 .01M4 17h12M20 17h0M16 17a2 2 0 1 1 0 .01',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  backLeft: 'M19 12H5M11 6l-6 6 6 6',
  backRight: 'M5 12h14M13 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  bookmark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4V4z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.2-4.2',
  note: 'M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM14 15v5M14 15h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3',
  eraser: 'M20 20H7L3 16a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l6 6a1 1 0 0 1 0 1.4L13 19.4',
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
