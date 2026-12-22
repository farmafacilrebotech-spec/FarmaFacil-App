import { Badge } from '@/components/ui/badge';
import { CARTERA_INTEGRATIONS } from '@/lib/cartera/integrations';

export function CarteraIntegrationStatus() {
  return (
    <section className="rounded-lg border p-4">
      <h2 className="text-sm font-semibold">Integraciones</h2>
      <ul className="mt-3 grid gap-2 md:grid-cols-2">
        {CARTERA_INTEGRATIONS.map((item) => (
          <li key={item.id} className="rounded-md border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{item.label}</span>
              <Badge variant={item.state === 'operativa' ? 'secondary' : 'outline'}>
                {item.state === 'operativa' ? 'Operativa' : 'Pendiente'}
              </Badge>
            </div>
            <p className="mt-1 text-muted-foreground">{item.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
