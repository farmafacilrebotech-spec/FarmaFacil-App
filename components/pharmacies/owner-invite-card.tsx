'use client';

import * as React from 'react';
import { Crown, Loader2, Send, UserPlus } from 'lucide-react';

import type { PharmacyMember, PharmacyRoleOption } from '@/lib/pharmacies/types';
import {
  membershipStatusLabel,
  membershipStatusTone,
} from '@/lib/pharmacies/membership-invite-state';
import type { MembershipLifecycleLike } from '@/lib/pharmacies/membership-ui-feedback';
import { invitePharmacyUserAction } from '@/app/(app)/farmacias/invite-actions';
import { resendPharmacyInvitationAction } from '@/app/(app)/farmacias/membership-actions';
import { formatDateTime } from '@/lib/format';
import { StatusBadge } from '@/components/shared/status-badge';
import { SuggestedField } from '@/components/pharmacies/suggested-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const OWNER_ROLE_KEY = 'PHARMACY_OWNER';

function norm(v: string | null | undefined): string {
  return (v ?? '').trim().toLowerCase();
}

/**
 * Alta del titular (PHARMACY_OWNER) desde Usuarios y accesos.
 *
 * - Reutiliza `invitePharmacyUserAction` (vincula la cuenta si el email ya existe).
 * - No activa servicios, pilotos ni suscripciones.
 * - Email de acceso ≠ email público ≠ email de facturación.
 */
export function OwnerInviteCard({
  pharmacyId,
  pharmacyName,
  suggestedFullName = '',
  suggestedAccessEmail = '',
  publicEmail = null,
  billingEmail = null,
  existingOwnerMember = null,
  canInvite,
  roles,
  onResult,
}: {
  pharmacyId: string;
  pharmacyName: string;
  suggestedFullName?: string;
  suggestedAccessEmail?: string;
  publicEmail?: string | null;
  billingEmail?: string | null;
  existingOwnerMember?: PharmacyMember | null;
  canInvite: boolean;
  roles: PharmacyRoleOption[];
  /** Feedback unificado en el panel Usuarios (banner + refresh). */
  onResult: (result: MembershipLifecycleLike) => void;
}) {
  const ownerRole = roles.find((r) => r.key === OWNER_ROLE_KEY) ?? null;
  const canCreateOwner = canInvite && ownerRole != null;

  const [fullName, setFullName] = React.useState(suggestedFullName);
  const [accessEmail, setAccessEmail] = React.useState(suggestedAccessEmail);
  const [nameTouched, setNameTouched] = React.useState(false);
  const [emailTouched, setEmailTouched] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const lock = React.useRef(false);

  // Cambio de farmacia o de sugerencias (Facturación actualizada): no pisar lo editado.
  React.useEffect(() => {
    setNameTouched(false);
    setEmailTouched(false);
  }, [pharmacyId]);
  React.useEffect(() => {
    if (!nameTouched) setFullName(suggestedFullName);
  }, [suggestedFullName, nameTouched, pharmacyId]);
  React.useEffect(() => {
    if (!emailTouched) setAccessEmail(suggestedAccessEmail);
  }, [suggestedAccessEmail, emailTouched, pharmacyId]);

  const nameIsSuggestion =
    !nameTouched && fullName.trim() !== '' && fullName === suggestedFullName;
  const emailIsSuggestion =
    !emailTouched &&
    accessEmail.trim() !== '' &&
    accessEmail === suggestedAccessEmail;

  const accessEqualsBilling =
    norm(accessEmail) !== '' && norm(accessEmail) === norm(billingEmail);
  const accessEqualsPublic =
    norm(accessEmail) !== '' && norm(accessEmail) === norm(publicEmail);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current || !canCreateOwner) return;
    lock.current = true;
    setSubmitting(true);
    try {
      const result = await invitePharmacyUserAction({
        pharmacyId,
        fullName: fullName.trim(),
        email: accessEmail.trim(),
        roleKey: OWNER_ROLE_KEY,
      });

      if (!result.ok) {
        onResult({ ok: false, error: result.error, code: result.code });
        return;
      }

      let message: string;
      if (result.reusedMembership) {
        message = result.invitationEmailSent
          ? 'Invitación del propietario reabierta. Queda pendiente de aceptar.'
          : 'Invitación del propietario reabierta, pero no se ha podido enviar el correo. Puedes volver a enviarlo desde esta tarjeta.';
      } else if (result.inviteKind === 'existing') {
        message = result.invitationEmailSent
          ? 'Ya existía una cuenta FarmaFácil con ese email: se ha vinculado como propietario de esta farmacia y se le ha enviado el aviso para aceptar.'
          : 'Cuenta FarmaFácil existente vinculada como propietario (Invitado). No se ha podido enviar el correo; puedes volver a enviarlo.';
      } else {
        message = result.invitationEmailSent
          ? 'Usuario creado e invitación enviada al propietario. Aparece como Invitado hasta que complete el acceso.'
          : 'Usuario propietario creado como Invitado, pero no se ha podido enviar el correo. Puedes volver a enviarlo.';
      }
      onResult({ ok: true, message });
    } catch (err) {
      console.error('[owner-invite-card] invite', err);
      onResult({
        ok: false,
        error:
          'No se ha podido crear la invitación del propietario. Inténtalo de nuevo.',
      });
    } finally {
      setSubmitting(false);
      lock.current = false;
    }
  }

  async function handleResend() {
    if (lock.current || !existingOwnerMember) return;
    lock.current = true;
    setResending(true);
    try {
      const result = await resendPharmacyInvitationAction({
        pharmacyId,
        membershipId: existingOwnerMember.id,
      });
      onResult(result);
    } catch (err) {
      console.error('[owner-invite-card] resend', err);
      onResult({
        ok: false,
        error:
          'No se ha podido reenviar la invitación. Inténtalo de nuevo o recarga la página.',
      });
    } finally {
      setResending(false);
      lock.current = false;
    }
  }

  const canSubmit =
    canCreateOwner &&
    fullName.trim().length > 0 &&
    accessEmail.trim().length > 0 &&
    !submitting;

  return (
    <Card className="space-y-4 border-teal-200/70 p-5 shadow-soft dark:border-teal-500/30">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300">
          <Crown className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-foreground">
            Titular / propietario de la farmacia
          </h3>
          <p className="text-sm text-muted-foreground">
            Crea el acceso del titular de {pharmacyName || 'la farmacia'} con
            rol Propietario. No activa servicios, pilotos ni suscripciones.
          </p>
        </div>
      </div>

      <div
        data-testid="owner-invite-email-note"
        className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
      >
        <p className="font-medium text-foreground">
          Tres correos distintos (no se mezclan):
        </p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>
            <strong>Email público</strong> de la farmacia (General):{' '}
            {publicEmail || 'sin indicar'}.
          </li>
          <li>
            <strong>Email de acceso</strong> del titular (el que se rellena
            aquí; recibe la invitación y entra en la aplicación).
          </li>
          <li>
            <strong>Email de facturación</strong> (Facturación y cobros):{' '}
            {billingEmail || 'sin indicar'}.
          </li>
        </ul>
      </div>

      {existingOwnerMember ? (
        <div className="space-y-3 rounded-lg border border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {existingOwnerMember.profile.full_name?.trim() ||
                  existingOwnerMember.profile.email}
              </p>
              <p className="text-xs text-muted-foreground">
                {existingOwnerMember.profile.email}
                {existingOwnerMember.invited_at
                  ? ` · invitado el ${formatDateTime(existingOwnerMember.invited_at)}`
                  : ''}
              </p>
            </div>
            <StatusBadge
              tone={membershipStatusTone(
                existingOwnerMember.status,
                existingOwnerMember.accepted_at
              )}
            >
              {membershipStatusLabel(
                existingOwnerMember.status,
                existingOwnerMember.accepted_at
              )}
            </StatusBadge>
          </div>
          <p className="text-xs text-muted-foreground">
            Esta farmacia ya tiene propietario: no se crea un duplicado.
            {existingOwnerMember.status === 'invited'
              ? ' Si aún no ha recibido el correo puedes reenviarlo.'
              : ' Gestiona el acceso desde el menú de acciones de la tabla.'}
          </p>
          {existingOwnerMember.status === 'invited' && canInvite ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={resending}
              onClick={() => void handleResend()}
            >
              {resending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {resending ? 'Reenviando…' : 'Reenviar invitación'}
            </Button>
          ) : null}
        </div>
      ) : (
        <form
          onSubmit={handleInvite}
          autoComplete="off"
          className="space-y-4"
          data-testid="owner-invite-form"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <SuggestedField
              id="owner-invite-name"
              name="owner-invite-fullname"
              label="Nombre y apellidos del titular"
              value={fullName}
              onChange={(v) => {
                setFullName(v);
                setNameTouched(true);
              }}
              placeholder="Nombre y apellidos"
              disabled={!canCreateOwner || submitting}
              suggested={nameIsSuggestion}
              sourceLabel="Sugerido desde Facturación"
              required
            />
            <SuggestedField
              id="owner-invite-email"
              name="owner-invite-access-email"
              type="email"
              label="Email de acceso del titular"
              value={accessEmail}
              onChange={(v) => {
                setAccessEmail(v);
                setEmailTouched(true);
              }}
              placeholder="titular@farmacia.es"
              disabled={!canCreateOwner || submitting}
              suggested={emailIsSuggestion}
              sourceLabel="Sugerido desde email de la farmacia"
              required
            />
          </div>

          {accessEqualsBilling || accessEqualsPublic ? (
            <p className="text-xs text-amber-800 dark:text-amber-200">
              {accessEqualsBilling && accessEqualsPublic
                ? 'Este email coincide con el público y el de facturación. Puede ser correcto, pero confirma que es donde el titular quiere recibir el acceso.'
                : accessEqualsBilling
                  ? 'Este email coincide con el de facturación. Confirma que es el que el titular usará para entrar.'
                  : 'Este email coincide con el público de la farmacia. Confirma que es el que el titular usará para entrar.'}
            </p>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Si ya existe una cuenta FarmaFácil con este email, se vinculará a
            esta farmacia sin crear otra cuenta y recibirá el aviso para
            aceptar.
          </p>

          {!canInvite ? (
            <p className="text-xs text-muted-foreground">
              No tienes permiso para invitar usuarios en esta farmacia.
            </p>
          ) : !ownerRole ? (
            <p className="text-xs text-muted-foreground">
              No puedes asignar el rol Propietario con tu nivel de acceso.
            </p>
          ) : null}

          <Button
            type="submit"
            size="sm"
            className="gap-1.5"
            disabled={!canSubmit}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            {submitting ? 'Creando…' : 'Crear usuario e invitar al propietario'}
          </Button>
        </form>
      )}
    </Card>
  );
}
