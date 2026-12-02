/** Elige la opción de menú que corresponde a la ruta, sin depender de la consulta. */
export function platformPath(value: string): string {
  const path = value.split('?')[0]?.split('#')[0] ?? '';
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1);
  return path || '/';
}

export function platformNavActive(pathname: string, href: string): boolean {
  const path = platformPath(pathname);
  const target = platformPath(href);
  if (target === '/') return path === '/';
  return path === target || path.startsWith(`${target}/`);
}

export function activePlatformHref(pathname: string, hrefs: readonly string[]): string | null {
  const matches = hrefs.filter((href) => platformNavActive(pathname, href));
  matches.sort((left, right) => platformPath(right).length - platformPath(left).length);
  return matches[0] ?? null;
}
