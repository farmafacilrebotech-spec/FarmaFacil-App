import { imageAvailability, imageAvailabilityLabel } from '@/lib/catalog/master-labels';

/** No pinta la fotografía. El enlace oficial se abre fuera, sin copiar el archivo. */
export function ImageStatus({
  hasPhoto,
  photoAuthorized,
  officialUrl,
}: {
  hasPhoto: boolean;
  photoAuthorized: boolean;
  officialUrl?: string | null;
}) {
  const state = imageAvailability({ hasPhoto, photoAuthorized });
  const safeUrl =
    officialUrl && /^https:\/\/cima\.aemps\.es\//.test(officialUrl) ? officialUrl : null;
  return (
    <div className="space-y-1 text-sm">
      <p className="text-foreground">{imageAvailabilityLabel(state)}</p>
      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="text-primary underline underline-offset-2"
        >
          Consultar enlace oficial
        </a>
      ) : null}
    </div>
  );
}
