import type { KeyboardEvent, MouseEvent } from 'react';
import { useRouter, type NextRouter } from 'next/router';

const INTERACTIVE = 'a, button, select, input, textarea, label, audio, [role="menu"]';

/** Props that make a whole row/card open `href`, without hijacking clicks on controls inside it. */
export function rowNavProps(router: NextRouter, href: string) {
  return {
    className: 'row-nav',
    role: 'link' as const,
    tabIndex: 0,
    onMouseEnter: () => {
      void router.prefetch(href);
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
      if (e.metaKey || e.ctrlKey) window.open(href, '_blank');
      else void router.push(href);
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.target === e.currentTarget && e.key === 'Enter') void router.push(href);
    },
  };
}

export function useRowNav(href: string) {
  return rowNavProps(useRouter(), href);
}
