'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronsLeft, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import type { NavGroup, NavItem } from '@/lib/navigation';
import { BrandLogo } from '@/components/brand';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { initials } from '@/lib/format';
import { SignOutButton } from '@/components/auth/sign-out-button';
import type { ShellUser } from './app-shell';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
  user: ShellUser;
  groups: NavGroup[];
}

export function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
  user,
  groups,
}: SidebarProps) {
  const pathname = usePathname();
  const userInitials = initials(user.name || user.email);
  const activeGroupId = groups.find((group) =>
    group.items.some((item) => isItemActive(pathname, item.href))
  )?.id;
  const [openIds, setOpenIds] = React.useState<string[]>(
    activeGroupId ? [activeGroupId] : []
  );
  const restored = React.useRef(false);

  React.useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const stored = readOpenGroups();
    setOpenIds((current) => uniqueIds([...stored, ...current, ...(activeGroupId ? [activeGroupId] : [])]));
  }, [activeGroupId]);

  React.useEffect(() => {
    if (!activeGroupId) return;
    setOpenIds((current) =>
      current.includes(activeGroupId) ? current : [...current, activeGroupId]
    );
  }, [activeGroupId]);

  React.useEffect(() => {
    if (!restored.current) return;
    window.sessionStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(openIds));
  }, [openIds]);

  function toggleGroup(id: string) {
    setOpenIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-foreground/20 backdrop-blur-sm lg:hidden"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-sidebar-border bg-sidebar transition-[width,transform] duration-300 ease-out lg:translate-x-0',
          collapsed ? 'lg:w-[76px]' : 'lg:w-[256px]',
          'w-[260px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between px-4">
          <div className={cn(collapsed && 'lg:hidden')}>
            <BrandLogo size={44} />
          </div>
          <div className={cn('hidden', collapsed && 'lg:flex lg:justify-center')}>
            <BrandLogo variant="mark" size={36} />
          </div>
          <button
            onClick={onMobileClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="Navegación principal">
          <div className="space-y-3">
            {groups.map((group) => {
              const open = collapsed || openIds.includes(group.id);
              return (
                <section key={group.id}>
                  <h2 className={cn(collapsed && 'lg:hidden')}>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={`grupo-${group.id}`}
                      onClick={() => toggleGroup(group.id)}
                      className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {group.label}
                      <ChevronDown
                        aria-hidden="true"
                        className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')}
                      />
                    </button>
                  </h2>
                  <ul id={`grupo-${group.id}`} className={cn('space-y-1', !open && 'hidden')}>
                    {group.items.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
                        active={isItemActive(pathname, item.href)}
                        collapsed={collapsed}
                        onNavigate={onMobileClose}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-sidebar-border px-3 py-3">
          {/* User */}
          <div
            className={cn(
              'mt-3 flex items-center gap-3 rounded-lg px-2 py-2',
              collapsed && 'lg:justify-center lg:px-0'
            )}
          >
            <Avatar className="h-8 w-8 border border-border">
              <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
              <p className="truncate text-sm font-medium text-foreground">
                {user.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {user.email}
              </p>
            </div>
            <SignOutButton
              iconOnly
              className={cn(
                'rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground',
                collapsed && 'lg:hidden'
              )}
              aria-label="Cerrar sesión"
            />
          </div>
        </div>

        {/* Collapse toggle (desktop) */}
        <button
          onClick={onToggle}
          className="hidden h-9 items-center justify-center border-t border-sidebar-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:flex"
          aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
        >
          <ChevronsLeft
            className={cn('h-4 w-4 transition-transform', collapsed && 'rotate-180')}
          />
        </button>
      </aside>
    </>
  );
}

const OPEN_GROUPS_KEY = 'ff-sa-nav-open-groups';

function isItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function readOpenGroups(): string[] {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(OPEN_GROUPS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

function NavLink({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  return (
    <li>
      <Link
        href={item.href}
        title={collapsed ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        onClick={onNavigate}
        className={cn(
          'group relative flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
          collapsed && 'lg:justify-center lg:px-0',
          active
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-sidebar-muted hover:bg-accent/60 hover:text-sidebar-foreground'
        )}
      >
        {active ? (
          <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary" />
        ) : null}
        <Icon
          className={cn(
            'h-[18px] w-[18px] shrink-0',
            active ? 'text-primary' : 'text-sidebar-muted group-hover:text-sidebar-foreground'
          )}
        />
        <span className={cn(collapsed && 'lg:hidden')}>{item.label}</span>
      </Link>
    </li>
  );
}
