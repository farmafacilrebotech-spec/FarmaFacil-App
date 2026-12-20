'use client';

import type { PharmacyProduct } from '@/lib/pharmacies/products-types';
import { formatCatalogPriceLabel } from '@/lib/catalog/price-display';
import { formatCurrency, formatNumber } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ProductCatalogHistoryPanel } from '@/components/pharmacy-catalog/product-catalog-history-panel';
import type { CatalogHistorySurface } from '@/lib/pharmacies/catalog-history-paths';

function availabilityLabel(
  status: PharmacyProduct['availabilityStatus']
): string {
  if (status === 'available') return 'En stock';
  if (status === 'on_request') return 'Disponible bajo pedido';
  if (status === 'confirm_with_pharmacy') return 'Consultar disponibilidad';
  if (status === 'unavailable') return 'No disponible';
  return '—';
}

function Field({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="text-sm text-foreground">{value?.trim() ? value : '—'}</p>
    </div>
  );
}

function ProductInfo({
  product,
  isGeneric,
}: {
  product: PharmacyProduct;
  isGeneric: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={product.isActive ? 'secondary' : 'outline'}>
          {product.isActive ? 'Activo' : 'Archivado'}
        </Badge>
        <Badge variant="outline">Solo lectura</Badge>
      </div>
      <Field label="Nombre" value={product.name} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Código Nacional" value={product.nationalCode} />
        <Field label="SKU" value={product.sku} />
        <Field label="EAN" value={product.ean} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Marca" value={product.brand} />
        <Field label="Categoría" value={product.category} />
      </div>
      <Field label="Familia de origen" value={product.sourceFamily} />
      {product.subcategory ? (
        <Field label="Subcategoría" value={product.subcategory} />
      ) : null}
      <Field label="Descripción" value={product.description} />
      {!isGeneric ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field
            label="PVP"
            value={
              product.price === 0
                ? formatCatalogPriceLabel(0)
                : formatCurrency(product.price)
            }
          />
          <Field label="Stock" value={formatNumber(product.stock)} />
          <Field
            label="Stock mínimo"
            value={formatNumber(product.minStock)}
          />
        </div>
      ) : (
        <Field
          label="Disponibilidad"
          value={availabilityLabel(product.availabilityStatus)}
        />
      )}
      {!isGeneric ? (
        <Field
          label="Disponibilidad"
          value={availabilityLabel(product.availabilityStatus)}
        />
      ) : null}
      <p className="text-xs text-muted-foreground">
        Esta ficha es de consulta. Editar y Archivar están en acciones
        separadas.
      </p>
    </div>
  );
}

export function ProductViewDialog({
  open,
  onOpenChange,
  product,
  catalogMode = 'own',
  loading = false,
  pharmacyId,
  canViewHistory = false,
  historySurface = 'tenant',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: PharmacyProduct | null;
  catalogMode?: 'generic' | 'own';
  loading?: boolean;
  pharmacyId?: string;
  canViewHistory?: boolean;
  historySurface?: CatalogHistorySurface;
}) {
  const isGeneric = catalogMode === 'generic';
  const showHistory = Boolean(canViewHistory && pharmacyId && product);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Consultar producto</DialogTitle>
        </DialogHeader>
        {loading && !product ? (
          <p className="text-sm text-muted-foreground">Cargando ficha…</p>
        ) : product ? (
          showHistory ? (
            <Tabs defaultValue="info">
              <TabsList>
                <TabsTrigger value="info">Información</TabsTrigger>
                <TabsTrigger value="history">Historial</TabsTrigger>
              </TabsList>
              <TabsContent value="info">
                <ProductInfo product={product} isGeneric={isGeneric} />
              </TabsContent>
              <TabsContent value="history">
                <ProductCatalogHistoryPanel
                  pharmacyId={pharmacyId!}
                  productId={product.id}
                  historySurface={historySurface}
                />
              </TabsContent>
            </Tabs>
          ) : (
            <ProductInfo product={product} isGeneric={isGeneric} />
          )
        ) : (
          <p className="text-sm text-muted-foreground">
            No se ha podido cargar la ficha del producto.
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
