'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';

import { useCustomerAssistantHost } from '@/components/customer/customer-assistant-host';

/**
 * Abre el asistente (o el formulario de consulta) si la URL trae ?asistente=1
 * o ?consulta=1. Una sola vez por montaje.
 */
export function CustomerAssistantDeeplink() {
  const params = useSearchParams();
  const assistant = useCustomerAssistantHost();
  const opened = React.useRef(false);

  React.useEffect(() => {
    if (opened.current) return;
    const openAssistant = params.get('asistente') === '1';
    const openConsult = params.get('consulta') === '1';
    if (!openAssistant && !openConsult) return;
    opened.current = true;
    assistant.openAssistant({ consult: openConsult });
  }, [params, assistant]);

  return null;
}
