import type { LocaleStrings } from './types';

export const faStrings: LocaleStrings = {
  settings: 'تنظیمات',
  toc: 'فهرست',
  bookmarks: 'نشانک‌ها',
  notes: 'یادداشت‌ها',
  search: 'جستجو',
  back: 'بازگشت',
  of: 'از',
  prevPage: 'صفحه قبل',
  nextPage: 'صفحه بعد',
  resetSettings: 'بازنشانی تنظیمات',
  fontSize: 'اندازه قلم',
  lineSpacing: 'فاصله خطوط',
  fontFamily: 'قلم',
  alignStart: 'راست‌چین',
  alignJustify: 'هم‌تراز',
  singlePage: 'تک‌صفحه',
  doublePage: 'دوصفحه',
  save: 'ثبت',
  cancel: 'انصراف',
  delete: 'حذف',
  notePlaceholder: 'متن یادداشت',
  emptyNoteLabel: 'بدون یادداشت',
  eraseConfirmText: 'با پاک کردن علامت، یادداشت همراه آن نیز حذف می‌شود.',
  noBookmarks: 'هنوز نشانکی ثبت نشده است.',
  noNotes: 'هنوز یادداشتی ثبت نشده است.',
  searchPlaceholder: 'جستجو در کتاب...',
  noSearchResults: 'نتیجه‌ای یافت نشد.',
  addBookmark: 'افزودن نشانک',
  removeBookmark: 'حذف نشانک',
  exportNotes: 'خروجی JSON',
  importNotes: 'ورود JSON',
  loadError: 'خطا در بارگذاری فصل.',
  retry: 'تلاش مجدد',
  pageLabel: 'صفحه',
  close: 'بستن',
};

export const enStrings: LocaleStrings = {
  settings: 'Settings',
  toc: 'Contents',
  bookmarks: 'Bookmarks',
  notes: 'Notes',
  search: 'Search',
  back: 'Back',
  of: 'of',
  prevPage: 'Previous page',
  nextPage: 'Next page',
  resetSettings: 'Reset settings',
  fontSize: 'Font size',
  lineSpacing: 'Line spacing',
  fontFamily: 'Font',
  alignStart: 'Start aligned',
  alignJustify: 'Justified',
  singlePage: 'Single page',
  doublePage: 'Two pages',
  save: 'Save',
  cancel: 'Cancel',
  delete: 'Delete',
  notePlaceholder: 'Write a note…',
  emptyNoteLabel: 'No note',
  eraseConfirmText: 'Removing this highlight will also delete its attached note.',
  noBookmarks: 'No bookmarks yet.',
  noNotes: 'No notes yet.',
  searchPlaceholder: 'Search in book...',
  noSearchResults: 'No results found.',
  addBookmark: 'Add bookmark',
  removeBookmark: 'Remove bookmark',
  exportNotes: 'Export JSON',
  importNotes: 'Import JSON',
  loadError: 'Failed to load chapter.',
  retry: 'Retry',
  pageLabel: 'Page',
  close: 'Close',
};

export function resolveStrings(
  lang: string,
  overrides?: Partial<LocaleStrings>,
): LocaleStrings {
  const base = lang.toLowerCase().startsWith('fa') ? faStrings : enStrings;
  return overrides ? { ...base, ...overrides } : base;
}

export function formatNumber(n: number, lang: string): string {
  const locale = lang.toLowerCase().startsWith('fa') ? 'fa-IR' : lang || 'en';
  return new Intl.NumberFormat(locale, { useGrouping: false }).format(n);
}

export function formatDate(
  timestamp: number,
  lang: string,
  style: 'long' | 'numeric' = 'long',
): string {
  const isFa = lang.toLowerCase().startsWith('fa');
  const locale = isFa ? 'fa-IR-u-ca-persian' : lang || 'en';
  const options: Intl.DateTimeFormatOptions =
    style === 'numeric'
      ? { year: 'numeric', month: '2-digit', day: '2-digit' }
      : { year: 'numeric', month: 'long', day: 'numeric' };
  return new Intl.DateTimeFormat(locale, options).format(new Date(timestamp));
}
