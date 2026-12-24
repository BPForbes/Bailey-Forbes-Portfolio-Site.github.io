/**
 * One Turnstile widget for every email form on the page.
 *
 * The contact form and the "Email updates" sign-up share a single widget, rendered
 * once into the page's one `[data-turnstile]` container. Both Workers accept its action,
 * `contact` (the contact Worker's own, so that Worker needs no change). A token is
 * single-use, so `take()` hands one out, resets the widget straight away and the next
 * token arrives on its own, usually without the visitor doing anything. A contact
 * message with the project-updates box ticked spends two tokens, one per Worker.
 */
export type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
};

export const TURNSTILE_SITE_KEY = '0x4AAAAAAE5IcjrbA8vViJbC';

/** The action of the shared widget. Both Workers check it. */
export const EMAIL_ACTION = 'contact';

/**
 * `loading`: no token yet. `ready`: a token is waiting. `pending`: one was just spent and
 * the next is on its way. `expired`: the token ran out and the widget is renewing it.
 * `unavailable`: Turnstile could not load or failed.
 */
export type VerificationState = 'loading' | 'ready' | 'pending' | 'expired' | 'unavailable';

export type Verification = {
  readonly state: VerificationState;
  /** Spend a token. Resolves with `undefined` when none comes within `timeoutMs`. */
  take: (timeoutMs?: number) => Promise<string | undefined>;
  /** Called on every state change. */
  onChange: (listener: (state: VerificationState) => void) => void;
};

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

/** Render one widget into `element` once `start` gives the Turnstile API, and hand out its tokens for `action`. */
export function createVerification(start: Promise<Turnstile>, element: HTMLElement, action: string = EMAIL_ACTION): Verification {
  let state: VerificationState = 'loading';
  let token = '';
  let api: Turnstile | undefined;
  let widget = '';
  const listeners: Array<(next: VerificationState) => void> = [];
  const waiters: Array<(value: string | undefined) => void> = [];

  const set = (next: VerificationState) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener(state);
  };
  const renew = () => { if (api && widget) api.reset(widget); };

  start.then(loaded => {
    api = loaded;
    widget = loaded.render(element, {
      sitekey: TURNSTILE_SITE_KEY, action, size: 'flexible', theme: 'auto',
      callback: (value: string) => {
        const waiter = waiters.shift();
        if (waiter) { waiter(value); renew(); set('pending'); return; }
        token = value;
        set('ready');
      },
      'expired-callback': () => { token = ''; set('expired'); },
      'error-callback': () => {
        token = '';
        for (const waiter of waiters.splice(0)) waiter(undefined);
        set('unavailable');
      },
    });
  }).catch(() => {
    // Also reached when render() throws (an empty or refused site key), not only when
    // the script fails to load, so waiting submissions are not left until their timeout.
    for (const waiter of waiters.splice(0)) waiter(undefined);
    set('unavailable');
  });

  return {
    get state() { return state; },
    take(timeoutMs = 60000) {
      if (token) {
        const value = token;
        token = '';
        renew();
        set('pending');
        return Promise.resolve(value);
      }
      if (state === 'unavailable') return Promise.resolve(undefined);
      return new Promise<string | undefined>(resolve => {
        const waiter = (value: string | undefined) => { clearTimeout(timer); resolve(value); };
        const timer = setTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          resolve(undefined);
        }, timeoutMs);
        waiters.push(waiter);
      });
    },
    onChange(listener) { listeners.push(listener); },
  };
}

let shared: Verification | undefined;

/** The page's one widget, rendered on first use. `undefined` when the page has no container. */
export function sharedVerification(): Verification | undefined {
  if (shared) return shared;
  const element = document.querySelector<HTMLElement>('[data-turnstile]');
  if (!element) return undefined;
  shared = createVerification(loadTurnstile(), element);
  return shared;
}
