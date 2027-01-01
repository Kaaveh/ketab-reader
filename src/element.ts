import { mountReader } from './reader';
import type { ReaderInstance, ThemeId } from './types';

const OBSERVED_ATTRS = ['src', 'default-theme', 'back-url', 'storage-prefix'] as const;
const VALID_THEMES = new Set<ThemeId>(['white', 'cream', 'gray', 'black']);

const BaseHTMLElement: typeof HTMLElement =
  typeof globalThis.HTMLElement === 'function'
    ? globalThis.HTMLElement
    : (class {} as typeof HTMLElement);

export class KetabReaderElement extends BaseHTMLElement {
  static observedAttributes: readonly string[] = OBSERVED_ATTRS;

  private instance: ReaderInstance | null = null;
  private mountSeq = 0;

  get reader(): ReaderInstance | null {
    return this.instance;
  }

  connectedCallback(): void {
    void this.remount();
  }

  disconnectedCallback(): void {
    this.mountSeq++;
    this.instance?.destroy();
    this.instance = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) {
      void this.remount();
    }
  }

  private async remount(): Promise<void> {
    const src = this.getAttribute('src');
    const seq = ++this.mountSeq;
    this.instance?.destroy();
    this.instance = null;
    if (!src) return;

    const themeAttr = this.getAttribute('default-theme') as ThemeId | null;
    const defaultTheme = themeAttr && VALID_THEMES.has(themeAttr) ? themeAttr : undefined;
    const backUrl = this.getAttribute('back-url') ?? undefined;
    const storagePrefix = this.getAttribute('storage-prefix') ?? undefined;

    try {
      const mounted = await mountReader(this, {
        src,
        defaultTheme,
        backUrl,
        storagePrefix,
      });
      if (seq !== this.mountSeq || !this.isConnected) {
        mounted.destroy();
        return;
      }
      this.instance = mounted;
      this.dispatchEvent(new CustomEvent('ketab-ready', { detail: mounted }));
    } catch (err) {
      if (seq !== this.mountSeq || !this.isConnected) return;
      this.dispatchEvent(new CustomEvent('ketab-error', { detail: err }));
    }
  }
}

export function registerCustomElement(tagName = 'ketab-reader'): void {
  if (typeof globalThis.customElements === 'undefined') return;
  if (!globalThis.customElements.get(tagName)) {
    globalThis.customElements.define(tagName, KetabReaderElement);
  }
}
