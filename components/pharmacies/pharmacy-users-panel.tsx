'use client';

import * as React from 'react';
import {
  Plus,
  Mail,
  MoreHorizontal,
  Ban,
  RotateCcw,
  UserX,
  Send,
  Pencil,
  KeyRound,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';

import type { PharmacyMember, PharmacyRoleOption } from '@/lib/pharmacies/types';
import {
  canShowDestructiveAction,
  canShowMemberActions,
  rolesForMemberEdit,
  type PharmacyUsersCapabilities,
} from '@/lib/pharmacies/membership-capabilities';
import { formatDateTime, initials } from '@/lib/format';
import {
  interpretMembershipActionResult,
  type MembershipLifecycleLike,
} from '@/lib/pharmacies/membership-ui-feedback';
import {
  formatMembershipListSummary,
  membershipStatusLabel,
  membershipStatusTone,
  reinviteConfirmDescription,
  summarizeMembershipList,
} from '@/lib/pharmacies/membership-invite-state';
import {
  cancelPharmacyInvitationAction,
  reactivatePharmacyMembershipAction,
  reinvitePharmacyMembershipAction,
  resendPharmacyInvitationAction,
  revokePharmacyMembershipAction,
  sendPasswordResetForMembershipAction,
  suspendPharmacyMembershipAction,
} from '@/app/(app)/farmacias/membership-actions';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/shared/status-badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { InviteUserDialog } from '@/components/pharmacies/invite-user-dialog';
import { EditPharmacyUserDialog } from '@/components/pharmacies/edit-pharmacy-user-dialog';
import { OwnerInviteCard } from '@/components/pharmacies/owner-invite-card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type ConfirmAction =
  | 'suspend'
  | 'reactivate'
  | 'revoke'
  | 'cancel_invitation'
  | 'reinvite'
  | 'send_password_reset';

type PanelFeedback =
  | { tone: 'success' | 'warning' | 'error'; message: string }
  | null;

const CONFIRM_COPY: Record<
  Exclude<ConfirmAction, 'reinvite'>,
  {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
  }
> = {
  suspend: {
    title: '¿Suspender acceso?',
    description:
      'El usuario perderá de inmediato el acceso a esta farmacia. Podrás reactivarlo más adelante.',
    confirmLabel: 'Suspender acceso',
    destructive: true,
  },
  reactivate: {
    title: '¿Reactivar acceso?',
    description:
      'El usuario recuperará el acceso a esta farmacia de inmediato.',
    confirmLabel: 'Reactivar acceso',
  },
  revoke: {
    title: '¿Revocar acceso?',
    description:
      'El usuario dejará de pertenecer a esta farmacia. No se borrará su cuenta. Podrás volver a invitarlo más adelante.',
    confirmLabel: 'Revocar acceso',
    destructive: true,
  },
  cancel_invitation: {
    title: '¿Cancelar invitación?',
    description:
      'La invitación dejará de ser válida para completar el acceso a esta farmacia.',
    confirmLabel: 'Cancelar invitación',
    destructive: true,
  },
  send_password_reset: {
    title: '¿Enviar acceso / Restablecer contraseña?',
    description:
      'Se enviará un enlace de recuperación al email actual del usuario. No se modifica su estado ni su membresía en esta farmacia.',
    confirmLabel: 'Enviar enlace',
  },
};

function PanelFeedbackBanner({ feedback }: { feedback: PanelFeedback }) {
  if (!feedback) return null;

  const Icon =
    feedback.tone === 'success'
      ? CheckCircle2
      : feedback.tone === 'warning'
        ? AlertTriangle
        : AlertCircle;

  const styles =
    feedback.tone === 'success'
      ? 'border-success/30 bg-success/10 text-success'
      : feedback.tone === 'warning'
        ? 'border-warning/40 bg-warning/10 text-foreground'
        : 'border-destructive/30 bg-destructive/10 text-destructive';

  return (
    <div
      role="status"
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${styles}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 leading-snug">{feedback.message}</p>
    </div>
  );
}

/**
 * Menú de acciones por fila: estado y membershipId solo de `member` de esta celda.
 * No comparte estado con otras filas.
 */
function MemberActionsCell({
  pharmacyId,
  member,
  roles,
  capabilities,
  onResult,
}: {
  pharmacyId: string;
  member: PharmacyMember;
  roles: PharmacyRoleOption[];
  capabilities: PharmacyUsersCapabilities;
  onResult: (result: MembershipLifecycleLike) => void;
}) {
  const membershipId = member.id;
  const status = member.status;
  const actor = capabilities.actor;
  const canManage = canShowMemberActions(actor, member);
  const canSuspend = canShowDestructiveAction(actor, member, 'suspend');
  const canRevoke = canShowDestructiveAction(actor, member, 'revoke');
  const canCancel = canShowDestructiveAction(actor, member, 'cancel_invitation');

  // Hooks antes de cualquier return: orden estable en cada render.
  const [confirm, setConfirm] = React.useState<ConfirmAction | null>(null);
  const [pending, setPending] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);

  if (!canManage) {
    return (
      <span className="text-xs text-muted-foreground" title="Sin permiso para gestionar este usuario">
        —
      </span>
    );
  }

  function openConfirm(action: ConfirmAction) {
    window.setTimeout(() => setConfirm(action), 0);
  }

  async function runConfirmed() {
    if (!confirm || pending) return;
    setPending(true);

    const input = { pharmacyId, membershipId };
    try {
      let result: MembershipLifecycleLike;
      switch (confirm) {
        case 'suspend':
          result = await suspendPharmacyMembershipAction(input);
          break;
        case 'reactivate':
          result = await reactivatePharmacyMembershipAction(input);
          break;
        case 'revoke':
          result = await revokePharmacyMembershipAction(input);
          break;
        case 'cancel_invitation':
          result = await cancelPharmacyInvitationAction(input);
          break;
        case 'reinvite':
          result = await reinvitePharmacyMembershipAction(input);
          break;
        case 'send_password_reset':
          result = await sendPasswordResetForMembershipAction(input);
          break;
      }

      onResult(result);
      if (result.ok) {
        setConfirm(null);
      }
    } catch (err) {
      console.error('[users-panel] action', confirm, err);
      onResult({
        ok: false,
        error:
          'No se ha podido completar la acción. Inténtalo de nuevo o recarga la página.',
      });
    } finally {
      setPending(false);
    }
  }

  async function handleResend() {
    if (resending) return;
    setResending(true);
    try {
      const result = await resendPharmacyInvitationAction({
        pharmacyId,
        membershipId,
      });
      onResult(result);
    } catch (err) {
      console.error('[users-panel] resend', err);
      onResult({
        ok: false,
        error:
          'No se ha podido reenviar la invitación. Inténtalo de nuevo o recarga la página.',
      });
    } finally {
      setResending(false);
    }
  }

  const copy =
    confirm === 'reinvite'
      ? {
          title: '¿Volver a invitar?',
          description: reinviteConfirmDescription(member.accepted_at),
          confirmLabel: 'Volver a invitar',
        }
      : confirm
        ? CONFIRM_COPY[confirm]
        : null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground"
            aria-label="Acciones"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil className="mr-2 h-4 w-4" />
            Editar usuario
          </DropdownMenuItem>
          <DropdownMenuSeparator />

          {status === 'invited' ? (
            <>
              <DropdownMenuItem
                disabled={resending}
                onSelect={(e) => {
                  e.preventDefault();
                  void handleResend();
                }}
              >
                <Send className="mr-2 h-4 w-4" />
                {resending ? 'Reenviando…' : 'Reenviar invitación'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {canCancel ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    openConfirm('cancel_invitation');
                  }}
                >
                  <Ban className="mr-2 h-4 w-4" />
                  Cancelar invitación
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}

          {status === 'active' ? (
            <>
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  openConfirm('send_password_reset');
                }}
              >
                <KeyRound className="mr-2 h-4 w-4" />
                Enviar acceso / Restablecer contraseña
              </DropdownMenuItem>
              {canSuspend ? (
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    openConfirm('suspend');
                  }}
                >
                  <Ban className="mr-2 h-4 w-4" />
                  Suspender acceso
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              {canRevoke ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    openConfirm('revoke');
                  }}
                >
                  <UserX className="mr-2 h-4 w-4" />
                  Revocar acceso
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}

          {status === 'suspended' ? (
            <>
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  openConfirm('send_password_reset');
                }}
              >
                <KeyRound className="mr-2 h-4 w-4" />
                Enviar acceso / Restablecer contraseña
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  openConfirm('reactivate');
                }}
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                Reactivar acceso
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {canRevoke ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    openConfirm('revoke');
                  }}
                >
                  <UserX className="mr-2 h-4 w-4" />
                  Revocar acceso
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}

          {status === 'revoked' ? (
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                openConfirm('reinvite');
              }}
            >
              <UserPlus className="mr-2 h-4 w-4" />
              Volver a invitar
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={confirm != null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Volver</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              className={
                copy?.destructive
                  ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                  : undefined
              }
              onClick={(e) => {
                e.preventDefault();
                void runConfirmed();
              }}
            >
              {pending ? 'Aplicando…' : copy?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EditPharmacyUserDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        pharmacyId={pharmacyId}
        member={member}
        roles={rolesForMemberEdit(actor, member, roles)}
        onSuccess={(message, meta) => {
          const suffix = meta?.suggestResendInvitation
            ? ' Usa «Reenviar invitación» en Acciones para el email corregido.'
            : '';
          onResult({ ok: true, message: `${message}${suffix}` });
        }}
      />
    </>
  );
}

export function PharmacyUsersPanel({
  pharmacyId,
  pharmacyName = '',
  suggestedFullName = '',
  suggestedAccessEmail = '',
  publicEmail = null,
  billingEmail = null,
  members: initialMembers,
  roles,
  capabilities,
  onSuccessMessage: _onSuccessMessage,
}: {
  pharmacyId: string;
  /** Nombre de la farmacia (tarjeta de titular). */
  pharmacyName?: string;
  /** Representante de Facturación (nunca admin_contact_name). */
  suggestedFullName?: string;
  /** Email de la farmacia sugerido como acceso; editable. */
  suggestedAccessEmail?: string;
  publicEmail?: string | null;
  billingEmail?: string | null;
  members: PharmacyMember[];
  roles: PharmacyRoleOption[];
  capabilities: PharmacyUsersCapabilities;
  /** Conservado por compatibilidad; el feedback vive solo en este panel. */
  onSuccessMessage?: (message: string) => void;
}) {
  const router = useRouter();
  const [members, setMembers] = React.useState(initialMembers);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<PanelFeedback>(null);

  React.useEffect(() => {
    setMembers(initialMembers);
  }, [initialMembers]);

  // Propietario vigente (invitado/activo/suspendido). Revocado → se puede reinvitar.
  const existingOwnerMember =
    members.find(
      (m) => m.role.key === 'PHARMACY_OWNER' && m.status !== 'revoked'
    ) ?? null;

  const listCounts = summarizeMembershipList(members);
  const listSummary = formatMembershipListSummary(listCounts);

  function handleActionResult(result: MembershipLifecycleLike) {
    // Un solo mensaje junto al panel Usuarios (sin toast ni banner padre).
    const interpreted = interpretMembershipActionResult(result);

    if (interpreted.kind === 'error') {
      setFeedback({ tone: 'error', message: interpreted.message });
      return;
    }

    if (interpreted.kind === 'partial_success') {
      setFeedback({ tone: 'warning', message: interpreted.message });
      router.refresh();
      return;
    }

    setFeedback({ tone: 'success', message: interpreted.message });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <OwnerInviteCard
        key={pharmacyId}
        pharmacyId={pharmacyId}
        pharmacyName={pharmacyName}
        suggestedFullName={suggestedFullName}
        suggestedAccessEmail={suggestedAccessEmail}
        publicEmail={publicEmail}
        billingEmail={billingEmail}
        existingOwnerMember={existingOwnerMember}
        canInvite={capabilities.canInvite}
        roles={capabilities.assignableRoles}
        onResult={handleActionResult}
      />

      <PanelFeedbackBanner feedback={feedback} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Usuarios con acceso
          </h3>
          <p className="text-sm text-muted-foreground">{listSummary}</p>
        </div>
        {capabilities.canInvite ? (
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => setInviteOpen(true)}
          >
            <Plus className="h-4 w-4" /> Invitar usuario
          </Button>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
        {members.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Mail className="mx-auto h-8 w-8 text-muted-foreground/60" />
            <p className="mt-3 text-sm font-medium text-foreground">
              Sin usuarios todavía
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Invita al propietario o administrador de esta farmacia.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Usuario
                  </th>
                  <th className="hidden px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground md:table-cell">
                    Email
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Rol
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Estado
                  </th>
                  <th className="hidden px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground lg:table-cell">
                    Invitación
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const displayName =
                    m.profile.full_name?.trim() || m.profile.email;
                  return (
                    <tr
                      key={m.id}
                      className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-8 w-8 border border-border">
                            <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                              {initials(displayName)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="font-medium text-foreground">
                            {displayName}
                          </span>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3.5 text-muted-foreground md:table-cell">
                        {m.profile.email}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                          {m.role.name}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          tone={membershipStatusTone(m.status, m.accepted_at)}
                        >
                          {membershipStatusLabel(m.status, m.accepted_at)}
                        </StatusBadge>
                      </td>
                      <td className="hidden px-4 py-3.5 text-muted-foreground lg:table-cell">
                        {m.invited_at ? formatDateTime(m.invited_at) : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <MemberActionsCell
                          key={m.id}
                          pharmacyId={pharmacyId}
                          member={m}
                          roles={capabilities.assignableRoles}
                          capabilities={capabilities}
                          onResult={handleActionResult}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {capabilities.canInvite ? (
        <InviteUserDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          pharmacyId={pharmacyId}
          roles={capabilities.assignableRoles}
          onSuccess={(message) => {
            handleActionResult({ ok: true, message });
          }}
        />
      ) : null}
    </div>
  );
}
