'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  addPortfolioEmailLogAction,
  addPortfolioFollowupAction,
  savePortfolioAccountDetailsAction,
} from '@/app/(app)/cartera/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  COMMERCIAL_QUOTE_STATUS_LABELS,
  type CommercialQuoteStatus,
} from '@/lib/commercial/quote-types';
import {
  DEMO_STATUS_LABELS,
  EMAIL_STATUS_LABELS,
} from '@/lib/cartera/ui-labels';
import {
  PORTFOLIO_PRIORITIES,
  PORTFOLIO_STAGES,
  PORTFOLIO_STAGE_LABELS,
  type PortfolioAccountDetail,
  type PortfolioStage,
} from '@/lib/cartera/types';

function quoteStatusLabel(status: string): string {
  return (
    COMMERCIAL_QUOTE_STATUS_LABELS[status as CommercialQuoteStatus] ?? status
  );
}

export function PortfolioAccountRecord({
  account,
}: {
  account: PortfolioAccountDetail;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{PORTFOLIO_STAGE_LABELS[account.stage]}</Badge>
        {account.priority ? <Badge variant="outline">{account.priority}</Badge> : null}
        <Badge variant="outline">
          {account.pharmacyId
            ? 'Vinculada a una farmacia operativa'
            : 'Separada de las farmacias operativas'}
        </Badge>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Tabs defaultValue="general">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="general">Datos generales</TabsTrigger>
          <TabsTrigger value="contacts">Contactos</TabsTrigger>
          <TabsTrigger value="surveys">Encuestas</TabsTrigger>
          <TabsTrigger value="followups">Seguimientos</TabsTrigger>
          <TabsTrigger value="emails">Emails</TabsTrigger>
          <TabsTrigger value="demos">Demostraciones</TabsTrigger>
          <TabsTrigger value="pilots">Pilotos</TabsTrigger>
          <TabsTrigger value="quotes">Presupuestos</TabsTrigger>
          <TabsTrigger value="contracts">Contratos</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="rounded-lg border p-4">
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              setPending(true);
              setError(null);
              const result = await savePortfolioAccountDetailsAction({
                accountId: account.id,
                displayName: String(form.get('displayName') ?? ''),
                legalName: String(form.get('legalName') ?? ''),
                taxId: String(form.get('taxId') ?? ''),
                city: String(form.get('city') ?? ''),
                province: String(form.get('province') ?? ''),
                postalCode: String(form.get('postalCode') ?? ''),
                address: String(form.get('address') ?? ''),
                stage: String(form.get('stage') ?? ''),
                priority: String(form.get('priority') ?? ''),
                ownerLabel: String(form.get('ownerLabel') ?? ''),
                pilotInterest: String(form.get('pilotInterest') ?? ''),
                trial30d: String(form.get('trial30d') ?? ''),
                managementSoftware: String(form.get('managementSoftware') ?? ''),
                mainProblems: String(form.get('mainProblems') ?? ''),
                prioritySolution: String(form.get('prioritySolution') ?? ''),
                nextAction: String(form.get('nextAction') ?? ''),
                nextActionAt: String(form.get('nextActionAt') ?? ''),
                notes: String(form.get('notes') ?? ''),
              });
              setPending(false);
              if (!result.ok) {
                setError(result.error);
                return;
              }
              router.refresh();
            }}
          >
            <Field label="Farmacia" name="displayName" defaultValue={account.displayName} />
            <Field label="Razón social" name="legalName" defaultValue={account.legalName ?? ''} />
            <Field label="CIF / NIF" name="taxId" defaultValue={account.taxId ?? ''} />
            <Field label="Provincia" name="province" defaultValue={account.province ?? ''} />
            <Field label="Localidad" name="city" defaultValue={account.city ?? ''} />
            <Field label="Código postal" name="postalCode" defaultValue={account.postalCode ?? ''} />
            <Field label="Dirección" name="address" defaultValue={account.address ?? ''} />
            <div className="space-y-1">
              <Label htmlFor="stage">Estado</Label>
              <select
                id="stage"
                name="stage"
                defaultValue={account.stage}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {PORTFOLIO_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {PORTFOLIO_STAGE_LABELS[stage as PortfolioStage]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="priority">Prioridad</Label>
              <select
                id="priority"
                name="priority"
                defaultValue={account.priority ?? ''}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Sin prioridad</option>
                {PORTFOLIO_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>
            <Field label="Responsable" name="ownerLabel" defaultValue={account.ownerLabel ?? ''} />
            <Field label="Interés piloto" name="pilotInterest" defaultValue={account.pilotInterest ?? ''} />
            <Field label="Prueba 30 días" name="trial30d" defaultValue={account.trial30d ?? ''} />
            <Field
              label="Software de gestión"
              name="managementSoftware"
              defaultValue={account.managementSoftware ?? ''}
            />
            <Field label="Próxima acción" name="nextAction" defaultValue={account.nextAction ?? ''} />
            <Field
              label="Fecha próxima acción"
              name="nextActionAt"
              type="date"
              defaultValue={account.nextActionAt?.slice(0, 10) ?? ''}
            />
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="mainProblems">Problemas principales</Label>
              <Textarea id="mainProblems" name="mainProblems" defaultValue={account.mainProblems ?? ''} />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="prioritySolution">Solución prioritaria</Label>
              <Textarea
                id="prioritySolution"
                name="prioritySolution"
                defaultValue={account.prioritySolution ?? ''}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="notes">Notas comerciales</Label>
              <Textarea id="notes" name="notes" defaultValue={account.notes ?? ''} />
            </div>
            <div className="md:col-span-2">
              <Button type="submit" disabled={pending}>
                Guardar datos
              </Button>
            </div>
          </form>
        </TabsContent>

        <TabsContent value="contacts" className="space-y-3 rounded-lg border p-4">
          {account.contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay contactos registrados.</p>
          ) : (
            account.contacts.map((contact) => (
              <div key={contact.id} className="rounded-md border p-3 text-sm">
                <div className="font-medium">
                  {contact.fullName}
                  {contact.isPrimary ? ' · Principal' : ''}
                </div>
                <div className="text-muted-foreground">{contact.roleLabel ?? 'Sin cargo'}</div>
                <div>{contact.email ?? 'Sin email'}</div>
                <div>{contact.phone ?? 'Sin teléfono'}</div>
                {contact.whatsapp ? <div>WhatsApp: {contact.whatsapp}</div> : null}
                {contact.notes ? <p className="mt-2">{contact.notes}</p> : null}
              </div>
            ))
          )}
          <ul className="space-y-1 text-sm">
            {account.consents.map((consent) => (
              <li key={consent.id}>
                {consent.channel === 'email' ? 'Comunicaciones' : 'Privacidad'}:{' '}
                {consent.granted ? 'concedido' : 'no concedido'}
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="surveys" className="space-y-3 rounded-lg border p-4">
          {account.surveys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay encuestas en esta ficha.</p>
          ) : (
            account.surveys.map((survey) => (
              <div key={survey.id} className="rounded-md border p-3 text-sm">
                <div className="font-medium">
                  {survey.declaredName ?? account.displayName} · {survey.answeredOn ?? 'Sin fecha'}
                </div>
                <div>Titular: {survey.ownerName ?? '—'}</div>
                <div>Interés piloto: {survey.pilotInterest ?? '—'}</div>
                <div>Prueba 30 días: {survey.trial30d ?? '—'}</div>
                <div>Software: {survey.managementSoftware ?? '—'}</div>
                <p className="mt-2">{survey.mainProblems}</p>
                <p className="text-muted-foreground">{survey.internalNotes}</p>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="followups" className="space-y-4 rounded-lg border p-4">
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              setPending(true);
              setError(null);
              const result = await addPortfolioFollowupAction({
                accountId: account.id,
                happenedOn: String(form.get('happenedOn') ?? ''),
                actionType: String(form.get('actionType') ?? ''),
                ownerLabel: String(form.get('ownerLabel') ?? ''),
                result: String(form.get('result') ?? ''),
                nextAction: String(form.get('nextAction') ?? ''),
                nextActionOn: String(form.get('nextActionOn') ?? ''),
                notes: String(form.get('notes') ?? ''),
              });
              setPending(false);
              if (!result.ok) {
                setError(result.error);
                return;
              }
              event.currentTarget.reset();
              router.refresh();
            }}
          >
            <Field label="Fecha" name="happenedOn" type="date" defaultValue="" />
            <Field label="Tipo de acción" name="actionType" defaultValue="" />
            <Field label="Responsable" name="ownerLabel" defaultValue={account.ownerLabel ?? ''} />
            <Field label="Resultado" name="result" defaultValue="" />
            <Field label="Próxima acción" name="nextAction" defaultValue="" />
            <Field label="Fecha próxima acción" name="nextActionOn" type="date" defaultValue="" />
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="followupNotes">Observaciones</Label>
              <Textarea id="followupNotes" name="notes" />
            </div>
            <div>
              <Button type="submit" disabled={pending}>
                Añadir seguimiento
              </Button>
            </div>
          </form>
          {account.followups.map((item) => (
            <div key={item.id} className="rounded-md border p-3 text-sm">
              <div className="font-medium">
                {item.happenedOn} · {item.actionType}
              </div>
              <div>Resultado: {item.result ?? '—'}</div>
              <div>
                Próxima acción: {item.nextAction ?? '—'}
                {item.nextActionOn ? ` · ${item.nextActionOn}` : ''}
              </div>
              {item.notes ? <p className="mt-1 text-muted-foreground">{item.notes}</p> : null}
            </div>
          ))}
        </TabsContent>

        <TabsContent value="emails" className="space-y-4 rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">
            El envío de correo desde Cartera está pendiente. Aquí solo se registran
            comunicaciones.
          </p>
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              setPending(true);
              setError(null);
              const result = await addPortfolioEmailLogAction({
                accountId: account.id,
                subject: String(form.get('subject') ?? ''),
                recipient: String(form.get('recipient') ?? ''),
                notes: String(form.get('notes') ?? ''),
              });
              setPending(false);
              if (!result.ok) {
                setError(result.error);
                return;
              }
              event.currentTarget.reset();
              router.refresh();
            }}
          >
            <Field label="Asunto" name="subject" defaultValue="" />
            <Field
              label="Destinatario"
              name="recipient"
              defaultValue={account.contacts[0]?.email ?? ''}
            />
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="emailNotes">Notas</Label>
              <Textarea id="emailNotes" name="notes" />
            </div>
            <div>
              <Button type="submit" disabled={pending}>
                Registrar email
              </Button>
            </div>
          </form>
          {account.emails.map((email) => (
            <div key={email.id} className="rounded-md border p-3 text-sm">
              <div className="font-medium">
                {email.happenedOn} · {email.subject}
              </div>
              <div>{email.recipient ?? 'Sin destinatario'}</div>
              <div>{EMAIL_STATUS_LABELS[email.status]}</div>
              {email.notes ? <p className="mt-1 text-muted-foreground">{email.notes}</p> : null}
            </div>
          ))}
        </TabsContent>

        <TabsContent value="demos" className="space-y-3 rounded-lg border p-4">
          {account.demos.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay demostraciones registradas.</p>
          ) : (
            account.demos.map((demo) => (
              <div key={demo.id} className="rounded-md border p-3 text-sm">
                <div className="font-medium">
                  {demo.scheduledOn ?? 'Sin fecha'} · {DEMO_STATUS_LABELS[demo.status]}
                </div>
                <div>{demo.format ?? 'Formato no indicado'}</div>
                {demo.notes ? <p className="mt-1 text-muted-foreground">{demo.notes}</p> : null}
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="pilots" className="space-y-3 rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">
            Esta pestaña recoge el interés comercial. No activa un piloto operativo.
          </p>
          {account.pilots.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay interés de piloto registrado.</p>
          ) : (
            account.pilots.map((pilot) => (
              <div key={pilot.id} className="rounded-md border p-3 text-sm">
                <div>Interés: {pilot.interest ?? '—'}</div>
                <div>Prueba 30 días: {pilot.trial30d ?? '—'}</div>
                <div>Campaña: {pilot.campaignType ?? '—'}</div>
                <div>
                  Envío de campaña:{' '}
                  {pilot.sendStatus === 'no_enviado'
                    ? 'Pendiente. El envío automático no está operativo.'
                    : pilot.sendStatus}
                </div>
                {pilot.blockReason ? <div>Bloqueo: {pilot.blockReason}</div> : null}
                {pilot.notes ? <p className="mt-1 text-muted-foreground">{pilot.notes}</p> : null}
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="quotes" className="space-y-3 rounded-lg border p-4">
          {!account.quotesReadable ? (
            <p className="text-sm text-muted-foreground">
              No hay permiso para consultar presupuestos reales.
            </p>
          ) : account.quotes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay presupuestos reales asociados a esta farmacia.
            </p>
          ) : (
            account.quotes.map((quote) => (
              <div key={quote.id} className="rounded-md border p-3 text-sm">
                <Link href={`/presupuestos/${quote.id}`} className="font-medium underline-offset-2 hover:underline">
                  {quote.referenceCode ?? 'Presupuesto'}
                </Link>
                <div>{quoteStatusLabel(quote.status)}</div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="contracts" className="space-y-3 rounded-lg border p-4">
          {!account.contractsReadable ? (
            <p className="text-sm text-muted-foreground">
              No hay permiso para consultar contratos reales.
            </p>
          ) : account.contracts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay contratos reales asociados a esta farmacia.
            </p>
          ) : (
            account.contracts.map((contract) => (
              <div key={contract.id} className="rounded-md border p-3 text-sm">
                <Link href="/contratos" className="font-medium underline-offset-2 hover:underline">
                  Contrato
                </Link>
                <div>{contract.lifecycleStatus}</div>
              </div>
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Field({
  label,
  name,
  defaultValue,
  type = 'text',
}: {
  label: string;
  name: string;
  defaultValue: string;
  type?: string;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} defaultValue={defaultValue} />
    </div>
  );
}
