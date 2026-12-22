import {
  LayoutDashboard,
  Store,
  Users,
  Pill,
  Tags,
  Tag,
  FileText,
  Settings,
  UserCog,
  LifeBuoy,
  Calculator,
  MonitorSmartphone,
  Mail,
  Truck,
  FileStack,
  Briefcase,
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

export const navGroups: NavGroup[] = [
  {
    id: 'general',
    label: 'Gestión general',
    items: [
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
    ],
  },
  {
    id: 'comercial',
    label: 'Gestión comercial',
    items: [
      {
        label: 'Cartera',
        href: '/cartera',
        icon: Briefcase,
        description: 'Farmacias comerciales, sin crear farmacias operativas',
      },
      {
        label: 'Presupuestos',
        href: '/presupuestos',
        icon: FileStack,
        description: 'Presupuestos comerciales y su ficha',
      },
      {
        label: 'Tarifas y simulador',
        href: '/tarifas',
        icon: Calculator,
        description: 'General / Personalizado / IA + simulador',
      },
      {
        label: 'Contratos',
        href: '/contratos',
        icon: FileText,
        description: 'Contratos desde presupuestos aceptados',
      },
    ],
  },
  {
    id: 'productos',
    label: 'Productos y proveedores',
    items: [
      {
        label: 'Catálogo',
        href: '/catalogo',
        icon: Pill,
        description: 'Maestro de productos FarmaFácil',
      },
      {
        label: 'Categorías',
        href: '/catalogo/taxonomia',
        icon: Tags,
        description: 'Categorías globales FarmaFácil',
        superAdminOnly: true,
      },
      {
        label: 'Proveedores',
        href: '/proveedores',
        icon: Truck,
        description: 'Directorio, presupuestos y compras',
        superAdminOnly: true,
      },
    ],
  },
  {
    id: 'operaciones',
    label: 'Operaciones',
    items: [
      {
        label: 'Inventario kioskos',
        href: '/inventario-kioskos',
        icon: MonitorSmartphone,
        description: 'Activos físicos KSK-…',
        supportVisible: true,
      },
    ],
  },
  {
    id: 'comunicacion',
    label: 'Comunicación y análisis',
    items: [
      {
        label: 'Clientes',
        href: '/clientes',
        icon: Users,
        description: 'Cuentas cliente PWA (solo lectura)',
        superAdminOnly: true,
      },
      {
        label: 'Emails',
        href: '/emails',
        icon: Mail,
        description: 'Plantillas, borradores y redacción (envío bloqueado)',
        superAdminOnly: true,
      },
      {
        label: 'Promociones',
        href: '/promociones',
        icon: Tag,
        description: 'Pendiente de esquema propio',
      },
    ],
  },
  {
    id: 'sistema',
    label: 'Sistema',
    items: [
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
    ],
  },
];

/** Lista plana derivada de los grupos (compatibilidad). */
export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** Nav agrupado del shell según alcance de plataforma. */
export function navGroupsForPlatformScope(
  scope: 'superadmin' | 'support'
): NavGroup[] {
  if (scope === 'support') {
    return navGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => item.supportVisible),
      }))
      .filter((g) => g.items.length > 0);
  }
  // SuperAdmin: menú completo (incl. entradas superAdminOnly).
  return navGroups;
}

/** Nav plano según alcance (compatibilidad). */
export function navItemsForPlatformScope(
  scope: 'superadmin' | 'support'
): NavItem[] {
  return navGroupsForPlatformScope(scope).flatMap((g) => g.items);
}

export const helpItems: NavItem[] = [
  {
    label: 'Centro de ayuda',
    href: '/ayuda',
    icon: LifeBuoy,
  },
];
