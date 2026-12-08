'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Opens a dialog when a query-param flag is present (e.g. `?new=1`),
 * then strips the flag from the URL so a refresh / back navigation
 * doesn't re-open it.
 *
 * This is what makes the command-palette Quick Actions ("New Risk",
 * "Upload Evidence", …) work: they deep-link to a list page with the
 * flag, and the list page opens its existing create/upload dialog
 * instead of routing to a non-existent `/new` page.
 *
 * The flag is read from `window.location` inside an effect (not via
 * `useSearchParams`) so callers don't have to wrap their page in a
 * Suspense boundary just to support the deep-link.
 *
 * @param param  query-param name to watch (`new`, `upload`, …)
 * @param open   callback that opens the dialog (e.g. `() => setOpen(true)`)
 */
export function useOpenOnParam(param: string, open: () => void): void {
  const router = useRouter();
  const pathname = usePathname();
  // Guard so the effect only fires once even though `open` is usually
  // an inline arrow whose identity changes on every render.
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    if (params.get(param) !== '1') return;

    handled.current = true;
    open();

    // Drop the flag from the URL, preserving any other query params.
    params.delete(param);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [param, open, router, pathname]);
}
