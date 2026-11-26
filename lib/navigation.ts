import {
  LayoutDashboard,
  Store,
  Users,
  Pill,
  ShoppingCart,
  Tag,
  FileText,
  Settings,
  UserCog,
  LifeBuoy,
  Calculator,
  MonitorSmartphone,
  Mail,
  Truck,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description?: string;
  superAdminOnly?: boolean;
  /** Visible para rol soporte (inventario técnico). */
  supportVisible?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const generalItems: NavItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    description: 'Resumen general',
  },
  {
    label: 'Farmacias',
    href: '/farmacias',
    icon: Store,
    description: 'Gestión de farmacias',
    supportVisible: true,
  },
  {
    label: 'Inventario de kioskos',
    href: '/inventario-kioskos',
    icon: MonitorSmartphone,
    description: 'Activos físicos KSK-…',
    supportVisible: true,
  },
  {
    label: 'Clientes',
    href: '/clientes',
    icon: Users,
    description: 'Cuentas cliente PWA (solo lectura)',
    superAdminOnly: true,
  },
];

const productItems: NavItem[] = [
  {
    label: 'Maestro de productos',
    href: '/catalogo',
    icon: Pill,
    description: 'Referencias, tipos genéricos y fuentes',
    superAdminOnly: true,
  },
  {
    label: 'Proveedores',
    href: '/proveedores',
    icon: Truck,
    description: 'Directorio, presupuestos y compras',
    superAdminOnly: true,
  },
];

const commercialItems: NavItem[] = [
  {
    label: 'Pedidos',
    href: '/pedidos',
    icon: ShoppingCart,
    description: 'Pedidos de farmacias (solo lectura)',
  },
  {
    label: 'Promociones',
    href: '/promociones',
    icon: Tag,
    description: 'Pendiente de esquema propio',
  },
  {
    label: 'Contratos',
    href: '/contratos',
    icon: FileText,
    description: 'Suscripciones; contratos PDF pendientes 069',
  },
  {
    label: 'Tarifas y simulador',
    href: '/tarifas',
    icon: Calculator,
    description: 'General / Personalizado / IA + presupuestos',
  },
];

const communicationItems: NavItem[] = [
  {
    label: 'Emails',
    href: '/emails',
    icon: Mail,
    description: 'Plantillas, borradores y redacción (envío bloqueado)',
    superAdminOnly: true,
  },
];

const systemItems: NavItem[] = [
  {
    label: 'Usuarios',
    href: '/usuarios',
    icon: UserCog,
    description: 'Gestión de usuarios',
    superAdminOnly: true,
  },
  {
    label: 'Configuración',
    href: '/configuracion',
    icon: Settings,
    description: 'Mapa global / farmacia / comercial / seguridad',
  },
];

/**
 * Grupos con ruta real. No incluye Facturación, Tesorería, Estadísticas,
 * Calendario ni Historial de incidencias: no tienen pantalla en esta rama.
 * Taxonomía sigue en /catalogo/taxonomia y como pestaña del maestro.
 */
export const navGroups: NavGroup[] = [
  { id: 'general', label: 'Gestión general', items: generalItems },
  { id: 'productos', label: 'Productos y proveedores', items: productItems },
  { id: 'comercial', label: 'Gestión comercial', items: commercialItems },
  { id: 'comunicacion', label: 'Comunicación y análisis', items: communicationItems },
  { id: 'sistema', label: 'Sistema', items: systemItems },
];

export const navItems: NavItem[] = navGroups.flatMap((group) => group.items);

export const helpItems: NavItem[] = [
  {
    label: 'Centro de ayuda',
    href: '/ayuda',
    icon: LifeBuoy,
  },
];

function visibleItems(items: NavItem[], scope: 'superadmin' | 'support'): NavItem[] {
  if (scope === 'support') return items.filter((item) => item.supportVisible);
  return items;
}

/** Grupos del shell. Omite los que quedarían vacíos para el alcance. */
export function navGroupsForPlatformScope(
  scope: 'superadmin' | 'support'
): NavGroup[] {
  return navGroups
    .map((group) => {
      const items = visibleItems(group.items, scope);
      if (group.id === 'sistema') return { ...group, items: [...items, ...helpItems] };
      return { ...group, items };
    })
    .filter((group) => group.items.length > 0);
}

/** Lista plana derivada de los grupos visibles. */
export function navItemsForPlatformScope(
  scope: 'superadmin' | 'support'
): NavItem[] {
  return navGroupsForPlatformScope(scope).flatMap((group) => group.items);
}
