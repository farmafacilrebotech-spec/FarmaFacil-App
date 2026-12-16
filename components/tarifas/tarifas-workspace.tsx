'use client';

import * as React from 'react';

import {
  withoutInternalCosts,
  type CommercialTariffConfig,
} from '@/lib/tarifas';
import type {
  CommercialPilotRow,
  PilotKpis,
} from '@/lib/commercial/pilots-queries';
import type {
  CommercialQuoteListItem,
  QuotePharmacyOption,
} from '@/lib/commercial/quote-types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PlansTariffsPanel } from './plans-tariffs-panel';
import { SimulatorPanel } from './simulator-panel';
import { QuotesPanel } from './quotes-panel';
import { PilotsPanel } from './pilots-panel';
import { PlanAssignmentPanel } from './plan-assignment-panel';

export type TarifasWorkspaceProps = {
  canManageTrials: boolean;
  canWriteMaster: boolean;
  canManageQuotes: boolean;
  canViewInternalCosts: boolean;
  /** Configuración ya filtrada en servidor (sin costes si no hay write). */
  initialConfig: CommercialTariffConfig;
  pilots: {
    rows: CommercialPilotRow[];
    kpis: PilotKpis;
    error: string | null;
  };
  quotes: {
    rows: CommercialQuoteListItem[];
    error: string | null;
  };
  quotePharmacies: QuotePharmacyOption[];
  emailReady: boolean;
  emailMissing: string[];
  emailDryRun?: boolean;
  /** SKUs activos con plan técnico (null = sin filtrar). */
  availableSkuKeys?: string[] | null;
  /** Pestaña inicial (query `tab`). */
  initialTab?: string;
  /** Farmacia preseleccionada en el simulador (query `pharmacyId`). */
  initialPharmacyId?: string | null;
  /** Presupuesto a editar/revisar (query `editQuoteId`, ya resuelto en servidor). */
  editQuote?: CommercialQuoteListItem | null;
};

export const TARIFAS_TABS = [
  'planes',
  'contratacion',
  'simulador',
  'presupuestos',
  'pilotos',
] as const;

function normalizeTab(tab: string | undefined | null): string {
  return (TARIFAS_TABS as readonly string[]).includes(tab ?? '')
    ? (tab as string)
    : 'planes';
}

export function TarifasWorkspace({
  canManageTrials,
  canWriteMaster,
  canManageQuotes,
  canViewInternalCosts,
  initialConfig,
  pilots,
  quotes,
  quotePharmacies,
  emailReady,
  emailMissing,
  emailDryRun = false,
  availableSkuKeys = null,
  initialTab,
  initialPharmacyId = null,
  editQuote = null,
}: TarifasWorkspaceProps) {
  const [config, setConfig] = React.useState<CommercialTariffConfig>(() =>
    canViewInternalCosts ? initialConfig : withoutInternalCosts(initialConfig)
  );
  const startTab = editQuote ? 'simulador' : normalizeTab(initialTab);
  const [tab, setTab] = React.useState(startTab);
  // Cada alta/edición nueva reinicia el formulario del simulador.
  const [simulatorNonce, setSimulatorNonce] = React.useState(0);
  const navKey = `${startTab}|${initialPharmacyId ?? ''}|${editQuote?.id ?? ''}`;
  const lastNavKey = React.useRef(navKey);
  React.useEffect(() => {
    if (lastNavKey.current === navKey) return;
    lastNavKey.current = navKey;
    setTab(startTab);
    setSimulatorNonce((n) => n + 1);
  }, [navKey, startTab]);

  function onConfigChange(next: CommercialTariffConfig) {
    setConfig(canViewInternalCosts ? next : withoutInternalCosts(next));
  }

  return (
    <Tabs value={tab} onValueChange={setTab} className="space-y-6">
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1">
        <TabsTrigger value="planes" className="flex-none">
          Planes y tarifas
        </TabsTrigger>
        <TabsTrigger value="contratacion" className="flex-none">
          Contratación
        </TabsTrigger>
        <TabsTrigger value="simulador" className="flex-none">
          Simulador
        </TabsTrigger>
        <TabsTrigger value="presupuestos" className="flex-none">
          Presupuestos
        </TabsTrigger>
        <TabsTrigger value="pilotos" className="flex-none">
          Gestión de pilotos
        </TabsTrigger>
      </TabsList>

      <TabsContent value="planes" className="mt-0 focus-visible:outline-none">
        <PlansTariffsPanel
          config={config}
          onChange={onConfigChange}
          canViewInternalCosts={canViewInternalCosts}
        />
      </TabsContent>
      <TabsContent
        value="contratacion"
        className="mt-0 focus-visible:outline-none"
      >
        <PlanAssignmentPanel
          canManage={canManageTrials || canWriteMaster}
          pharmacies={quotePharmacies}
          initialPharmacyId={null}
          availableSkuKeys={availableSkuKeys}
        />
      </TabsContent>
      <TabsContent
        value="simulador"
        className="mt-0 focus-visible:outline-none"
      >
        <SimulatorPanel
          key={`${editQuote?.id ?? 'new'}|${initialPharmacyId ?? ''}|${simulatorNonce}`}
          config={config}
          pharmacies={quotePharmacies}
          canSaveQuotes={canManageQuotes}
          initialPharmacyId={initialPharmacyId}
          editQuote={editQuote}
          onQuoteSaved={() => {
            setTab('presupuestos');
            setSimulatorNonce((n) => n + 1);
          }}
        />
      </TabsContent>
      <TabsContent
        value="presupuestos"
        className="mt-0 focus-visible:outline-none"
      >
        <QuotesPanel
          quotes={quotes.rows}
          loadError={quotes.error}
          emailReady={emailReady}
          emailMissing={emailMissing}
        />
      </TabsContent>
      <TabsContent value="pilotos" className="mt-0 focus-visible:outline-none">
        <PilotsPanel
          initialRows={pilots.rows}
          initialKpis={pilots.kpis}
          loadError={pilots.error}
          canManage={canManageTrials}
          availableSkuKeys={availableSkuKeys}
          pharmacies={quotePharmacies}
          quotes={quotes.rows}
          initialPharmacyId={initialPharmacyId}
          autoOpenPrep={
            Boolean(initialPharmacyId) && normalizeTab(initialTab) === 'pilotos'
          }
        />
      </TabsContent>
    </Tabs>
  );
}
