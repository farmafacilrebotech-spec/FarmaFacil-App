/**
 * Reasociación de un KSK ya asignado tras revocar o reinstalar el dispositivo.
 * El activo y el código KSK no cambian.
 */

export function kioskAssetNeedsReassociation(input: {
  assetAssignedToPharmacy: boolean;
  pairedDeviceId: string | null | undefined;
  activeDeviceId: string | null | undefined;
}): boolean {
  if (!input.assetAssignedToPharmacy || !input.activeDeviceId) return false;
  return input.pairedDeviceId !== input.activeDeviceId;
}

export function kioskAssetLinkedToActiveDevice(input: {
  assetAssignedToPharmacy: boolean;
  pairedDeviceId: string | null | undefined;
  activeDeviceId: string | null | undefined;
}): boolean {
  return (
    input.assetAssignedToPharmacy &&
    Boolean(input.activeDeviceId) &&
    input.pairedDeviceId === input.activeDeviceId
  );
}
