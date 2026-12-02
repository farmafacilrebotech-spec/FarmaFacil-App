import {
  LayoutDashboard,
  ShoppingCart,
  Pill,
  Users,
  Tag,
  Bot,
  Settings,
  UserCog,
  MonitorSmartphone,
  QrCode,
  LifeBuoy,
  MessageSquarePlus,
  type LucideIcon,
} from 'lucide-react';

import { isTenantNavSegmentVisible } from '@/lib/pharmacies/pharmacy-clients-roles';

export type TenantNavItem = {
  label: string;
  /** Segmento bajo /f/[pharmacyId]/ */
  segment: string;
  icon: LucideIcon;
  description?: string;
};

export const tenantNavItems: TenantNavItem[] = [
  {
    label: 'Dashboard',
    segment: 'dashboard',
    icon: LayoutDashboard,
    description: 'Resumen de tu farmacia',
  },
  {
    label: 'Pedidos',
    segment: 'pedidos',
    icon: ShoppingCart,
    description: 'Pedidos y estados',
  },
  {
    label: 'Consultas al farmacéutico',
    segment: 'consultas',
    icon: MessageSquarePlus,
    description: 'Bandeja de consultas de clientes',
  },
  {
    label: 'Catálogo',
    segment: 'catalogo',
    icon: Pill,
    description: 'Productos y stock',
  },
  {
    label: 'Clientes',
    segment: 'clientes',
    icon: Users,
    description: 'Clientes con pedidos vinculados',
  },
  {
    label: 'QR de mi farmacia',
    segment: 'qr',
    icon: QrCode,
    description: 'Código público (descarga PNG y SVG)',
  },
  {
    label: 'Promociones',
    segment: 'promociones',
    icon: Tag,
    description: 'Campañas y descuentos',
  },
  {
    label: 'Asistente virtual',
    segment: 'asistente',
    icon: Bot,
    description: 'Configuración, FAQs y consumo del asistente',
  },
  {
    label: 'Usuarios y accesos',
    segment: 'usuarios',
    icon: UserCog,
    description: 'Invitaciones y roles de la farmacia',
  },
  {
    label: 'Kiosko',
    segment: 'dispositivos',
    icon: MonitorSmartphone,
    description: 'Dispositivos tablet vinculados',
  },
  {
    label: 'Configuración',
    segment: 'configuracion',
    icon: Settings,
    description: 'Ajustes de la farmacia',
  },
  {
    label: 'Ayuda',
    segment: 'ayuda',
    icon: LifeBuoy,
    description: 'Manuales, primeros pasos y soporte',
  },
];

export function tenantNavItemsForRole(roleKey: string): TenantNavItem[] {
  return tenantNavItems.filter((item) =>
    isTenantNavSegmentVisible(item.segment, roleKey)
  );
}

export function tenantHref(pharmacyId: string, segment: string): string {
  return `/f/${pharmacyId}/${segment}`;
}
