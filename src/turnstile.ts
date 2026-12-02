/**
 * One Turnstile script for every form on the page. The contact and newsletter
 * forms each render their own widget, with their own action, from the same
 * explicit-render script, so it is loaded once.
 */
export type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
};

export const TURNSTILE_SITE_KEY = '0x4AAAAAAE5IcjrbA8vViJbC';

let loading: Promise<Turnstile> | undefined;

export function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      const api = (window as Window & { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api); else reject(new Error('Turnstile did not start'));
    };
    script.onerror = () => reject(new Error('Turnstile could not load'));
    document.head.append(script);
  });
  return loading;
}
