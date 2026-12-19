'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil, Trash2 } from 'lucide-react';

import type { CustomerAddress } from '@/lib/customer/queries';
import {
  deleteCustomerAddressAction,
  upsertCustomerAddressAction,
} from '@/app/e/[publicId]/cuenta/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

type AddressDraft = {
  label: string;
  line1: string;
  line2: string;
  postalCode: string;
  city: string;
  province: string;
  isDefault: boolean;
};

const EMPTY_DRAFT: AddressDraft = {
  label: '',
  line1: '',
  line2: '',
  postalCode: '',
  city: '',
  province: '',
  isDefault: false,
};

function draftFromAddress(address: CustomerAddress): AddressDraft {
  return {
    label: address.label ?? '',
    line1: address.line1,
    line2: address.line2 ?? '',
    postalCode: address.postalCode,
    city: address.city,
    province: address.province ?? '',
    isDefault: address.isDefault,
  };
}

export function CustomerAddressesPanel({
  publicId,
  addresses,
}: {
  publicId: string;
  addresses: CustomerAddress[];
}) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<AddressDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  function resetForm() {
    setDraft(EMPTY_DRAFT);
    setEditingId(null);
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await upsertCustomerAddressAction({
        id: editingId,
        line1: draft.line1,
        line2: draft.line2,
        postalCode: draft.postalCode,
        city: draft.city,
        province: draft.province,
        label: draft.label,
        isDefault: draft.isDefault,
        publicId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessage(
        editingId ? 'Dirección actualizada.' : 'Dirección guardada.'
      );
      resetForm();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteCustomerAddressAction({ id, publicId });
      if (editingId === id) resetForm();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Las direcciones son opcionales y solo se usan para pedidos con envío. No
        son necesarias para crear la cuenta. Editar una dirección no cambia los
        pedidos ya realizados.
      </p>

      {addresses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          Aún no tienes direcciones guardadas.
        </p>
      ) : (
        <ul className="space-y-2">
          {addresses.map((a) => (
            <li
              key={a.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4"
            >
              <div className="text-sm">
                {a.label ? (
                  <p className="font-medium text-foreground">{a.label}</p>
                ) : null}
                <p>{a.line1}</p>
                {a.line2 ? <p>{a.line2}</p> : null}
                <p>
                  {a.postalCode} {a.city}
                  {a.province ? ` · ${a.province}` : ''}
                </p>
                {a.isDefault ? (
                  <p className="mt-1 text-xs text-primary">Predeterminada</p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setEditingId(a.id);
                    setDraft(draftFromAddress(a));
                    setError(null);
                    setMessage(null);
                  }}
                  aria-label="Editar dirección"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void onDelete(a.id)}
                  aria-label="Eliminar dirección"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={onSave}
        className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft"
      >
        <h3 className="text-sm font-semibold">
          {editingId ? 'Editar dirección' : 'Añadir dirección'}
        </h3>
        <div className="space-y-1.5">
          <Label>Etiqueta (opcional)</Label>
          <Input
            value={draft.label}
            onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
            placeholder="Casa, trabajo…"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Dirección</Label>
          <Input
            value={draft.line1}
            onChange={(e) => setDraft((d) => ({ ...d, line1: e.target.value }))}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Complemento</Label>
          <Input
            value={draft.line2}
            onChange={(e) => setDraft((d) => ({ ...d, line2: e.target.value }))}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Código postal</Label>
            <Input
              value={draft.postalCode}
              onChange={(e) =>
                setDraft((d) => ({ ...d, postalCode: e.target.value }))
              }
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Ciudad</Label>
            <Input
              value={draft.city}
              onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))}
              required
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Provincia</Label>
          <Input
            value={draft.province}
            onChange={(e) =>
              setDraft((d) => ({ ...d, province: e.target.value }))
            }
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={draft.isDefault}
            onCheckedChange={(v) =>
              setDraft((d) => ({ ...d, isDefault: v === true }))
            }
          />
          Usar como predeterminada
        </label>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Guardando…
              </>
            ) : editingId ? (
              'Guardar cambios'
            ) : (
              'Guardar dirección'
            )}
          </Button>
          {editingId ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={busy}
              onClick={() => {
                resetForm();
                setError(null);
                setMessage(null);
              }}
            >
              Cancelar
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
