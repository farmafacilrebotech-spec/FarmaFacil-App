'use client';

import * as React from 'react';

import { CustomerAssistantSheet } from '@/components/customer/customer-assistant-sheet';
import { isAssistantVoiceDictationEnabled } from '@/lib/assistant/channels';

export const FF_OPEN_ASSISTANT_EVENT = 'ff-open-assistant';

export type OpenAssistantDetail = {
  consult?: boolean;
  publicId?: string;
};

type AssistantHostValue = {
  openAssistant: (opts?: { consult?: boolean }) => void;
  closeAssistant: () => void;
  isOpen: boolean;
};

const CustomerAssistantHostContext =
  React.createContext<AssistantHostValue | null>(null);

/** Dispara la apertura aunque el consumidor esté fuera del Provider. */
export function dispatchOpenAssistant(detail: OpenAssistantDetail = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OpenAssistantDetail>(FF_OPEN_ASSISTANT_EVENT, {
      detail,
    })
  );
}

export function useCustomerAssistantHost(): AssistantHostValue {
  const ctx = React.useContext(CustomerAssistantHostContext);
  if (ctx) return ctx;
  // Fallback: el Host en CustomerAppShell escucha el evento global.
  return {
    openAssistant: (opts) => dispatchOpenAssistant(opts ?? {}),
    closeAssistant: () => undefined,
    isOpen: false,
  };
}

/**
 * Un solo host del asistente / consulta farmacéutico por farmacia (publicId).
 * Escucha también el evento global para la barra inferior y Mis consultas.
 */
export function CustomerAssistantHost({
  publicId,
  children,
}: {
  publicId: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [openConsult, setOpenConsult] = React.useState(false);

  const openAssistant = React.useCallback((opts?: { consult?: boolean }) => {
    setOpenConsult(Boolean(opts?.consult));
    setOpen(true);
  }, []);

  const closeAssistant = React.useCallback(() => {
    setOpen(false);
    setOpenConsult(false);
  }, []);

  React.useEffect(() => {
    function onOpen(ev: Event) {
      const detail = (ev as CustomEvent<OpenAssistantDetail>).detail ?? {};
      if (detail.publicId && detail.publicId !== publicId) return;
      setOpenConsult(Boolean(detail.consult));
      setOpen(true);
    }
    window.addEventListener(FF_OPEN_ASSISTANT_EVENT, onOpen);
    return () => window.removeEventListener(FF_OPEN_ASSISTANT_EVENT, onOpen);
  }, [publicId]);

  const value = React.useMemo<AssistantHostValue>(
    () => ({
      openAssistant,
      closeAssistant,
      isOpen: open,
    }),
    [open, openAssistant, closeAssistant]
  );

  return (
    <CustomerAssistantHostContext.Provider value={value}>
      {children}
      <CustomerAssistantSheet
        publicId={publicId}
        voiceEnabled={isAssistantVoiceDictationEnabled()}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setOpenConsult(false);
        }}
        preferConsultForm={openConsult}
        hideFab
      />
    </CustomerAssistantHostContext.Provider>
  );
}
