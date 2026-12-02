export function buildDefaultAssistantName(displayName: string): string {
  const name = displayName.trim() || 'tu farmacia';
  return `Asistente de ${name}`.slice(0, 80);
}

export function buildDefaultAssistantWelcome(displayName: string): string {
  const name = displayName.trim() || 'tu farmacia';
  return `¡Hola! Bienvenido a ${name}. Estoy aquí para ayudarte a encontrar productos, conocer nuestros servicios y resolver tus dudas. ¿En qué puedo ayudarte?`.slice(
    0,
    800
  );
}
