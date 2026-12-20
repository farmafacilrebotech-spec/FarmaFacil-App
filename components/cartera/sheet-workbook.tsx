'use client';

import { useMemo, useState } from 'react';

import { CARTERA_SHEETS, sheetByName } from '@/lib/cartera/sheet-schema';
import { buildSimulatedWorkbook } from '@/lib/cartera/simulated-workbook';
import {
  rowKeyFor,
  validateSheetRows,
  type SheetRow,
} from '@/lib/cartera/sheet-validate';

const EDITABLE = CARTERA_SHEETS.filter((sheet) => sheet.uso !== 'informe');

export function CarteraSheetWorkbook() {
  const [sheetName, setSheetName] = useState(EDITABLE[0]?.pestana ?? 'Cartera_Farmacias');
  const [workbook, setWorkbook] = useState(() => buildSimulatedWorkbook());
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');

  const sheet = sheetByName(sheetName);
  const rows = workbook[sheetName] ?? [];
  const issues = sheet ? validateSheetRows(sheet, rows) : [];

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      const hay = Object.values(row).join(' ').toLowerCase();
      if (needle && !hay.includes(needle)) return false;
      if (!status) return true;
      const estado = row.estado || row.Estado || row['Estado revisión'] || '';
      return estado === status;
    });
  }, [rows, query, status]);

  const statuses = useMemo(() => {
    const values = new Set<string>();
    for (const row of rows) {
      const estado = row.estado || row.Estado || row['Estado revisión'] || '';
      if (estado) values.add(estado);
    }
    return Array.from(values);
  }, [rows]);

  function updateCell(rowIndex: number, header: string, value: string) {
    setWorkbook((current) => {
      const nextRows = (current[sheetName] ?? []).map((row, index) =>
        index === rowIndex ? { ...row, [header]: value } : row
      );
      return { ...current, [sheetName]: nextRows };
    });
  }

  function addFollowUp() {
    const follow = sheetByName('Seguimientos');
    if (!follow) return;
    const blank = Object.fromEntries(follow.headers.map((header) => [header, '']));
    const stamp = String(Date.now());
    blank['ID actividad'] = `SIM-SEG-${stamp}`;
    blank.Fecha = new Date().toISOString().slice(0, 10);
    blank['Tipo acción'] = 'Seguimiento';
    blank.Responsable = 'Comercial demo';
    blank.Resultado = 'Pendiente';
    setWorkbook((current) => ({
      ...current,
      Seguimientos: [...(current.Seguimientos ?? []), blank],
    }));
    setSheetName('Seguimientos');
  }

  if (!sheet) return null;

  return (
    <section className="space-y-4 rounded-lg border p-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">Libro simulado de Cartera</h2>
        <p className="text-sm text-muted-foreground">
          Cabeceras literales y datos ficticios. No lee ni escribe los Sheets
          originales. Las oportunidades pueden no tener farmacia_id. Los cambios
          quedan en esta sesión de STAGING.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {EDITABLE.map((item) => (
          <button
            key={item.pestana}
            type="button"
            onClick={() => setSheetName(item.pestana)}
            className={`rounded-md border px-3 py-1 text-sm ${
              item.pestana === sheetName ? 'bg-primary text-primary-foreground' : ''
            }`}
          >
            {item.pestana}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar en la pestaña"
          className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Todos los estados</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={addFollowUp}
          className="h-10 rounded-md border px-3 text-sm"
        >
          Añadir seguimiento
        </button>
      </div>

      {issues.length > 0 ? (
        <ul className="space-y-1 text-sm text-destructive">
          {issues.map((issue) => (
            <li key={`${issue.rowKey}-${issue.message}`}>
              {issue.rowKey}: {issue.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Identificadores válidos y sin duplicados.</p>
      )}

      <div className="overflow-auto rounded-md border">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-muted/50">
            <tr>
              {sheet.headers.map((header) => (
                <th key={header} className="whitespace-nowrap px-2 py-2 font-medium">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const rowIndex = rows.indexOf(row);
              const key = rowKeyFor(sheet, row) || `sim-${rowIndex}`;
              return (
                <tr key={key} className="border-t align-top">
                  {sheet.headers.map((header) => (
                    <td key={header} className="px-1 py-1">
                      <input
                        value={row[header] ?? ''}
                        onChange={(event) =>
                          updateCell(rowIndex, header, event.target.value)
                        }
                        className="h-8 min-w-28 rounded border border-input bg-background px-2"
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
