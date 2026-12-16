'use client';

import * as React from 'react';
import { toast } from 'sonner';

import type { PharmacyProduct } from '@/lib/pharmacies/products-types';
import type { CatalogWriteCapability } from '@/lib/pharmacies/catalog-permissions';
import {
  createPharmacyProductAction,
  updatePharmacyProductAction,
} from '@/app/f/[pharmacyId]/catalogo/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  PENDING_CLASSIFICATION_NAME,
  listCommercialCategories,
} from '@/lib/catalog/taxonomy';

type FormState = {
  name: string;
  sku: string;
  ean: string;
  nationalCode: string;
  brand: string;
  category: string;
  sourceFamily: string;
  description: string;
  price: string;
  stock: string;
  minStock: string;
  isActive: boolean;
  isFeatured: boolean;
};

function fromProduct(product: PharmacyProduct | null): FormState {
  if (!product) {
    return {
      name: '',
      sku: '',
      ean: '',
      nationalCode: '',
      brand: '',
      category: '',
      sourceFamily: '',
      description: '',
      // Vacío = PVP no informado (se guardará como 0 técnico / pendiente).
      price: '',
      stock: '0',
      minStock: '0',
      isActive: true,
      isFeatured: false,
    };
  }
  return {
    name: product.name,
    sku: product.sku ?? '',
    ean: product.ean ?? '',
    nationalCode: product.nationalCode ?? '',
    brand: product.brand ?? '',
    category: product.category ?? '',
    sourceFamily: product.sourceFamily ?? '',
    description: product.description ?? '',
    price: String(product.price),
    stock: String(product.stock),
    minStock: String(product.minStock),
    isActive: product.isActive,
    isFeatured: product.isFeatured,
  };
}

export function ProductFormDialog({
  open,
  onOpenChange,
  pharmacyId,
  product,
  writeCapability = 'manage',
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pharmacyId: string;
  product: PharmacyProduct | null;
  writeCapability?: CatalogWriteCapability;
  /** Refresco inmediato del listado (conserva filtros). */
  onSaved?: () => void;
}) {
  const stockOnly = writeCapability === 'stock';
  const [form, setForm] = React.useState<FormState>(() => fromProduct(product));
  const [saving, setSaving] = React.useState(false);
  const taxonomyCats = React.useMemo(() => listCommercialCategories(), []);

  React.useEffect(() => {
    if (open) setForm(fromProduct(product));
  }, [open, product]);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: form.name,
      sku: form.sku || null,
      ean: form.ean || null,
      nationalCode: form.nationalCode || null,
      brand: form.brand || null,
      category: form.category || null,
      sourceFamily: form.sourceFamily || null,
      description: form.description || null,
      // Vacío o no numérico → 0 técnico = pendiente de valoración (no «gratis»).
      price: (() => {
        const raw = form.price.replace(',', '.').trim();
        if (!raw) return 0;
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      })(),
      stock: Number(form.stock),
      minStock: Number(form.minStock),
      isActive: form.isActive,
      isFeatured: form.isFeatured,
    };

    const result = product
      ? await updatePharmacyProductAction(pharmacyId, product.id, payload)
      : await createPharmacyProductAction(pharmacyId, payload);

    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(product ? 'Producto actualizado.' : 'Producto creado.');
    onSaved?.();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {stockOnly
              ? 'Actualizar stock'
              : product
                ? 'Editar producto'
                : 'Añadir producto'}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          {!stockOnly ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="name">Nombre *</Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => setField('name', e.target.value)}
                  required
                  maxLength={200}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="nationalCode">Código Nacional</Label>
                  <Input
                    id="nationalCode"
                    value={form.nationalCode}
                    onChange={(e) => setField('nationalCode', e.target.value)}
                    maxLength={200}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sku">SKU</Label>
                  <Input
                    id="sku"
                    value={form.sku}
                    onChange={(e) => setField('sku', e.target.value)}
                    maxLength={200}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ean">EAN</Label>
                  <Input
                    id="ean"
                    value={form.ean}
                    onChange={(e) => setField('ean', e.target.value)}
                    maxLength={200}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="brand">Marca</Label>
                  <Input
                    id="brand"
                    value={form.brand}
                    onChange={(e) => setField('brand', e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sourceFamily">Familia de origen</Label>
                  <Input
                    id="sourceFamily"
                    value={form.sourceFamily}
                    onChange={(e) => setField('sourceFamily', e.target.value)}
                    placeholder="Grupo del fichero (opcional)"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Categoría FarmaFácil</Label>
                  <Select
                    value={form.category || '__none__'}
                    onValueChange={(v) =>
                      setField('category', v === '__none__' ? '' : v)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Sin categoría —</SelectItem>
                      <SelectItem value={PENDING_CLASSIFICATION_NAME}>
                        {PENDING_CLASSIFICATION_NAME}
                      </SelectItem>
                      {taxonomyCats.map((c) => (
                        <SelectItem key={c.slug} value={c.name}>
                          {c.name}
                        </SelectItem>
                      ))}
                      {form.category &&
                      form.category !== PENDING_CLASSIFICATION_NAME &&
                      !taxonomyCats.some((c) => c.name === form.category) ? (
                        <SelectItem value={form.category}>
                          {form.category} (legacy)
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="description">Descripción</Label>
                <Textarea
                  id="description"
                  value={form.description}
                  onChange={(e) => setField('description', e.target.value)}
                  rows={3}
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {form.name || 'Producto'} · solo stock y disponibilidad. El precio
              no se puede modificar con tu rol.
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {!stockOnly ? (
              <div className="space-y-1.5">
                <Label htmlFor="price">PVP (€)</Label>
                <Input
                  id="price"
                  inputMode="decimal"
                  value={form.price}
                  onChange={(e) => setField('price', e.target.value)}
                  placeholder="Vacío = pendiente de valoración"
                />
                <p className="text-xs text-muted-foreground">
                  Déjalo vacío si aún no hay precio. El 0 no significa gratis.
                </p>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="stock">
                Stock{' '}
                <span className="font-normal text-muted-foreground">
                  (opcional · no bloquea ventas)
                </span>
              </Label>
              <Input
                id="stock"
                inputMode="numeric"
                value={form.stock}
                onChange={(e) => setField('stock', e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Stock &gt; 0 → En stock. Stock 0 → Disponible bajo pedido. No
                oculta ni desactiva el producto automáticamente.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="minStock">
                Stock mín.{' '}
                <span className="font-normal text-muted-foreground">
                  (opcional)
                </span>
              </Label>
              <Input
                id="minStock"
                inputMode="numeric"
                value={form.minStock}
                onChange={(e) => setField('minStock', e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Switch
                checked={form.isActive}
                onCheckedChange={(v) => setField('isActive', v)}
                id="isActive"
              />
              <Label htmlFor="isActive">Activo</Label>
            </div>
            {!stockOnly ? (
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.isFeatured}
                  onCheckedChange={(v) => setField('isFeatured', v)}
                  id="isFeatured"
                />
                <Label htmlFor="isFeatured">Destacado</Label>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Guardando…' : product ? 'Guardar cambios' : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
