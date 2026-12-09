'use client';

import { useEffect } from 'react';

/**
 * Publica la altura del banner STAGING en `--ff-staging-offset`
 * para que las cabeceras sticky del área cliente se fijen debajo.
 */
export function StagingStickyOffset() {
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-staging-banner]');
    if (!el) return;

    const apply = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty(
        '--ff-staging-offset',
        `${h}px`
      );
      document.documentElement.dataset.ffStagingBanner = '1';
    };

    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener('orientationchange', apply);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', apply);
      document.documentElement.style.removeProperty('--ff-staging-offset');
      delete document.documentElement.dataset.ffStagingBanner;
    };
  }, []);

  return null;
}
