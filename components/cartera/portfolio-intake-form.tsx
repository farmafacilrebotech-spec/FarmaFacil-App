'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { ingestPortfolioRequestAction } from '@/app/(app)/cartera/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function PortfolioIntakeForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setPending(true);
        setError(null);
        const result = await ingestPortfolioRequestAction({
          nombre: String(form.get('nombre') ?? ''),
          farmacia: String(form.get('farmacia') ?? ''),
          email: String(form.get('email') ?? ''),
          telefono: String(form.get('telefono') ?? ''),
          mensaje: String(form.get('mensaje') ?? ''),
          taxId: String(form.get('taxId') ?? ''),
          formulario: String(form.get('formulario') ?? 'contacto'),
          aceptaInformacion: form.get('aceptaInformacion') === 'on',
          consentimientoPromocional: form.get('consentimientoPromocional') === 'on',
          source: 'staging_validacion',
          origen: String(form.get('origen') ?? ''),
          submittedAt: new Date().toISOString(),
        });
        setPending(false);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.push(`/cartera/${result.accountId}`);
        router.refresh();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="nombre">Nombre</Label>
        <Input id="nombre" name="nombre" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="farmacia">Farmacia</Label>
        <Input id="farmacia" name="farmacia" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="telefono">Teléfono</Label>
        <Input id="telefono" name="telefono" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="taxId">CIF / NIF</Label>
        <Input id="taxId" name="taxId" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="origen">Origen</Label>
        <Input id="origen" name="origen" placeholder="contacto, landing…" />
      </div>
      <div className="space-y-2 md:col-span-2">
        <Label htmlFor="formulario">Formulario</Label>
        <select
          id="formulario"
          name="formulario"
          defaultValue="contacto"
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="contacto">Contacto general</option>
          <option value="comercial">Solicitud comercial</option>
        </select>
      </div>
      <div className="space-y-2 md:col-span-2">
        <Label htmlFor="mensaje">Mensaje</Label>
        <Textarea id="mensaje" name="mensaje" required rows={4} />
      </div>
      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input type="checkbox" name="aceptaInformacion" defaultChecked />
        Acepta la información de privacidad
      </label>
      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input type="checkbox" name="consentimientoPromocional" />
        Consentimiento promocional
      </label>
      {error ? <p className="text-sm text-destructive md:col-span-2">{error}</p> : null}
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Registrando…' : 'Registrar solicitud de prueba'}
        </Button>
      </div>
    </form>
  );
}
