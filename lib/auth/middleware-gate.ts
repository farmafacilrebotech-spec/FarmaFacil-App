/**
 * El middleware solo decide si manda al login.
 * false no autoriza la petición: las páginas, acciones y API siguen
 * comprobando sesión, rol y farmacia en el servidor.
 */
export function middlewareShouldRedirectToLogin(input: {
  hasUser: boolean;
  isPublicRoute: boolean;
  sessionCheckUnavailable: boolean;
}): boolean {
  return (
    !input.hasUser &&
    !input.isPublicRoute &&
    !input.sessionCheckUnavailable
  );
}
