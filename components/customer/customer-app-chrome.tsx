'use client';

import * as React from 'react';

import { CustomerAccountBottomNav } from '@/components/customer/customer-account-bottom-nav';
import { CustomerAssistantHost } from '@/components/customer/customer-assistant-host';

/**
 * Chrome cliente: Host del asistente + barra inferior en el mismo árbol React.
 * Garantiza que el botón Asistente abre el sheet (contexto + evento global).
 */
export function CustomerAppChrome({
  publicId,
  activeNav,
  withBottom,
  voiceEnabled = false,
  children,
}: {
  publicId?: string | null;
  activeNav: 'catalogo' | 'farmacias' | 'asistente' | 'cuenta' | 'none';
  withBottom: boolean;
  voiceEnabled?: boolean;
  children: React.ReactNode;
}) {
  const navActive =
    activeNav === 'catalogo' ||
    activeNav === 'farmacias' ||
    activeNav === 'asistente' ||
    activeNav === 'cuenta'
      ? activeNav
      : 'cuenta';

  const bottom = withBottom ? (
    <CustomerAccountBottomNav publicId={publicId} active={navActive} />
  ) : null;

  if (!publicId) {
    return (
      <>
        {children}
        {bottom}
      </>
    );
  }

  return (
    <CustomerAssistantHost publicId={publicId} voiceEnabled={voiceEnabled}>
      {children}
      {bottom}
    </CustomerAssistantHost>
  );
}
