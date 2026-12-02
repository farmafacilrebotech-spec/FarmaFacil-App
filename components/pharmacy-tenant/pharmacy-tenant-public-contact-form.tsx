'use client';

import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import { updateTenantPublicContactAction } from '@/app/f/[pharmacyId]/configuracion/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function PharmacyTenantPublicContactForm({
  pharmacyId,
  canEdit,
  initial,
}: {
  pharmacyId: string;
  canEdit: boolean;
  initial: {
    schedule: string;
    phone: string;
    whatsapp: string;
    email: string;
  };
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [schedule, setSchedule] = React.useState(initial.schedule);
  const [phone, setPhone] = React.useState(initial.phone);
  const [whatsapp, setWhatsapp] = React.useState(initial.whatsapp);
  const [email, setEmail] = React.useState(initial.email);

  React.useEffect(() => {
    setSchedule(initial.schedule);
    setPhone(initial.phone);
    setWhatsapp(initial.whatsapp);
    setEmail(initial.email);
  }, [initial.schedule, initial.phone, initial.whatsapp, initial.email]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    const result = await updateTenantPublicContactAction({
      pharmacyId,
      schedule,
      phone,
      whatsapp,
      email,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 p-6">
      <p className="text-sm text-muted-foreground">
        Horario y contacto públicos que usa el asistente y el área cliente. La
        dirección completa y el nombre comercial los gestiona FarmaFácil
        (SuperAdmin).
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="tenant-schedule">Horario</Label>
        <Textarea
          id="tenant-schedule"
          value={schedule}
          disabled={!canEdit || busy}
          onChange={(e) => setSchedule(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Ej.: L-V 9:00–21:00 · Sáb 9:00–14:00"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tenant-phone">Teléfono público</Label>
          <Input
            id="tenant-phone"
            value={phone}
            disabled={!canEdit || busy}
            onChange={(e) => setPhone(e.target.value)}
            maxLength={40}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tenant-wa">WhatsApp autorizado</Label>
          <Input
            id="tenant-wa"
            value={whatsapp}
            disabled={!canEdit || busy}
            onChange={(e) => setWhatsapp(e.target.value)}
            maxLength={40}
            placeholder="Solo si hay número autorizado"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tenant-email">Correo público</Label>
        <Input
          id="tenant-email"
          type="email"
          value={email}
          disabled={!canEdit || busy}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={120}
        />
      </div>
      {canEdit ? (
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Guardar horario y contacto
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">
          Solo el propietario o administrador pueden editar estos datos.
        </p>
      )}
    </form>
  );
}
