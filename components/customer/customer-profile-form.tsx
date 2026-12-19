'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import type { CustomerProfile } from '@/lib/customer/queries';
import {
  requestCustomerEmailChangeAction,
  signOutCustomerAction,
  updateCustomerProfileAction,
} from '@/app/e/[publicId]/cuenta/actions';
import { CustomerBuildInfo } from '@/components/customer/customer-build-info';
import { InstallFarmafacilButton } from '@/components/customer/install-farmafacil-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

export function CustomerProfileForm({
  publicId,
  profile,
}: {
  publicId: string;
  profile: CustomerProfile;
}) {
  const router = useRouter();
  const [firstName, setFirstName] = React.useState(profile.firstName ?? '');
  const [lastName, setLastName] = React.useState(profile.lastName ?? '');
  const [phone, setPhone] = React.useState(profile.phone ?? '');
  const [marketingConsent, setMarketingConsent] = React.useState(
    Boolean(profile.marketingConsentAt)
  );
  const [newEmail, setNewEmail] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [emailBusy, setEmailBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [emailMessage, setEmailMessage] = React.useState<string | null>(null);
  const [emailError, setEmailError] = React.useState<string | null>(null);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await updateCustomerProfileAction({
        firstName,
        lastName,
        phone,
        marketingConsent,
        publicId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessage('Perfil actualizado.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onChangeEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailBusy(true);
    setEmailError(null);
    setEmailMessage(null);
    try {
      const result = await requestCustomerEmailChangeAction({
        email: newEmail,
        publicId,
      });
      if (!result.ok) {
        setEmailError(result.error);
        return;
      }
      setEmailMessage(
        'Te hemos enviado un email para confirmar el nuevo correo. Hasta entonces sigue vigente el actual.'
      );
      setNewEmail('');
    } finally {
      setEmailBusy(false);
    }
  }

  async function onSignOut() {
    setBusy(true);
    try {
      await signOutCustomerAction(publicId);
      router.push(`/e/${publicId}/cuenta`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={onSave}
        className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Nombre</Label>
            <Input
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Apellidos</Label>
            <Input
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Email de acceso</Label>
          <Input type="email" value={profile.email} readOnly disabled />
          <p className="text-[11px] text-muted-foreground">
            Guardar el perfil no cambia ni vuelve a confirmar este email.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label>Teléfono</Label>
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel"
            required
          />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={marketingConsent}
            onCheckedChange={(v) => setMarketingConsent(v === true)}
            className="mt-0.5"
          />
          <span>Consentimiento comercial (opcional)</span>
        </label>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : null}
        {message ? (
          <p className="text-sm text-emerald-700">{message}</p>
        ) : null}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Guardando…
            </>
          ) : (
            'Guardar cambios'
          )}
        </Button>
      </form>

      <form
        onSubmit={onChangeEmail}
        className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft"
      >
        <h2 className="text-sm font-semibold">Cambiar email de acceso</h2>
        <p className="text-[11px] text-muted-foreground">
          Este cambio pide confirmación en el nuevo correo. No forma parte de
          Guardar cambios.
        </p>
        <div className="space-y-1.5">
          <Label>Nuevo email</Label>
          <Input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </div>
        {emailError ? (
          <p className="text-sm text-destructive">{emailError}</p>
        ) : null}
        {emailMessage ? (
          <p className="text-sm text-emerald-700">{emailMessage}</p>
        ) : null}
        <Button
          type="submit"
          variant="outline"
          disabled={emailBusy}
          className="w-full"
        >
          {emailBusy ? 'Enviando…' : 'Solicitar cambio de email'}
        </Button>
      </form>

      <InstallFarmafacilButton />

      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={() => void onSignOut()}
      >
        Cerrar sesión
      </Button>
      <CustomerBuildInfo />
    </div>
  );
}
