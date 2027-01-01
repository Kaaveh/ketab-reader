import { mountReader } from '../src/index';

const params = new URLSearchParams(window.location.search);
const bookKey = params.get('book') === 'en' ? 'en' : 'fa';

const src =
  bookKey === 'en'
    ? '/demo/fixtures/en-book/book.json'
    : '/demo/fixtures/fa-book/book.json';

document.documentElement.lang = bookKey;
document.documentElement.dir = bookKey === 'en' ? 'ltr' : 'rtl';
document.getElementById(bookKey === 'en' ? 'link-en' : 'link-fa')?.setAttribute('aria-current', 'page');

const chapter = params.get('ch');
const pageParam = params.get('p');
const initialLocation = chapter
  ? { chapterId: chapter, page: pageParam ? Number(pageParam) : undefined }
  : undefined;

const container = document.getElementById('app');
if (container) {
  void mountReader(container, {
    src,
    initialLocation,
    brand: {
      label: bookKey === 'en' ? 'ketab-reader' : 'کتاب‌خوان',
      href: `?book=${bookKey}`,
    },
    onLocationChange(loc) {
      const next = new URL(window.location.href);
      next.searchParams.set('book', bookKey);
      next.searchParams.set('ch', loc.chapterId);
      next.searchParams.set('p', String(loc.pageInChapter));
      window.history.replaceState(null, '', next.toString());
    },
  });
}
