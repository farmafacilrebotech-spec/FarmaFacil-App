-- Demostración STAGING de Cartera. Datos ficticios. No crea farmacias operativas.
-- Idempotente: sustituye solo las fichas DEMO-FAR-* y oportunidades DEMO-OPP-*.

BEGIN;

DELETE FROM public.commercial_portfolio_followups
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_surveys
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_emails
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_demos
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_pilots
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_opportunities
WHERE external_id LIKE 'DEMO-OPP-%';
DELETE FROM public.commercial_portfolio_events
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_consents
WHERE contact_id IN (
  SELECT c.id
  FROM public.commercial_portfolio_contacts c
  JOIN public.commercial_portfolio_accounts a ON a.id = c.account_id
  WHERE a.external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_requests
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_contacts
WHERE account_id IN (
  SELECT id FROM public.commercial_portfolio_accounts WHERE external_id LIKE 'DEMO-FAR-%'
);
DELETE FROM public.commercial_portfolio_accounts
WHERE external_id LIKE 'DEMO-FAR-%';

INSERT INTO public.commercial_portfolio_accounts (
  id, external_id, display_name, legal_name, tax_id, city, province, postal_code, address,
  stage, source, priority, owner_label, survey_done, pilot_interest, trial_30d,
  commercial_consent, management_software, employee_count, counter_count, main_problems,
  priority_solution, first_email_sent_on, last_contact_on, next_action, next_action_at,
  notes, origin_signup, pharmacy_id
) VALUES
('16000000-0000-4000-8000-000000000001','DEMO-FAR-001','Farmacia El Laurel','El Laurel C.B.','B90000001','Madrid','Madrid','28013','Calle del Laurel 12','contacted','encuesta','Alta','Lucía Martín',true,'Sí','Sí',true,'Farmatic',6,3,'Colas en mostrador y poco control de encargos','Agenda de pedidos y avisos al cliente','2026-11-18','2026-12-12','Llamar para concertar demostración','2026-12-22 09:00:00+01','Interés claro tras la encuesta.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000002','DEMO-FAR-002','Farmacia Plaza Mayor','Plaza Mayor S.L.','B90000002','Valladolid','Valladolid','47001','Plaza Mayor 4','prospect','web','Media','Diego Ruiz',false,NULL,NULL,NULL,'Nixfarma',4,2,NULL,NULL,NULL,NULL,'Enviar presentación inicial','2026-12-23 09:00:00+01','Aún no ha respondido.','Alta manual',NULL),
('16000000-0000-4000-8000-000000000003','DEMO-FAR-003','Farmacia del Puerto','Puerto Salud S.L.','B90000003','Valencia','Valencia','46011','Avenida del Puerto 88','demo','encuesta','Alta','Lucía Martín',true,'Sí','Sí',true,'Unycop',8,4,'Dificultad para informar de faltas','Consulta rápida de catálogo y avisos','2026-11-20','2026-12-16','Realizar demostración en sala','2026-12-21 09:00:00+01','Demostración prevista esta semana.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000004','DEMO-FAR-004','Farmacia Santa Clara','Santa Clara Farm.','B90000004','Sevilla','Sevilla','41002','Calle Santa Clara 19','proposal','referido','Alta','Ana Torres',true,'Sí','No',true,'Farmatic',7,3,'Presupuestos internos lentos','Propuesta de implantación por fases','2026-11-12','2026-12-15','Revisar propuesta comercial','2026-12-22 09:00:00+01','Pide desglose de implantación.','Referido',NULL),
('16000000-0000-4000-8000-000000000005','DEMO-FAR-005','Farmacia Ribera','Ribera Farmacia S.L.','B90000005','Zaragoza','Zaragoza','50003','Paseo de la Ribera 7','negotiation','encuesta','Alta','Ana Torres',true,'Sí','Sí',true,'Nixfarma',9,4,'Necesita acuerdo de calendario','Cerrar condiciones de arranque','2026-11-08','2026-12-18','Negociar fecha de inicio','2026-12-21 09:00:00+01','Conversación avanzada, sin alta operativa.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000006','DEMO-FAR-006','Farmacia Monte Alto','Monte Alto C.B.','B90000006','A Coruña','A Coruña','15001','Calle Real 41','won','encuesta','Media','Diego Ruiz',true,'Sí','Sí',true,'Farmatic',5,2,'Quería un canal de encargos','Seguimiento comercial cerrado en cartera','2026-10-30','2026-12-10','Preparar conversión operativa cuando se autorice','2026-12-28 09:00:00+01','Ganada en cartera. Sigue sin farmacia operativa.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000007','DEMO-FAR-007','Farmacia Camino Viejo','Camino Viejo S.L.','B90000007','León','León','24001','Calle Ancha 3','lost','web','Baja','Lucía Martín',true,'No','No',false,'Otro',3,1,'No ve encaje ahora','Archivo comercial','2026-11-02','2026-12-04',NULL,NULL,'Descartada por falta de interés.','Formulario web',NULL),
('16000000-0000-4000-8000-000000000008','DEMO-FAR-008','Farmacia Los Olivos','Los Olivos Farm.','B90000008','Jaén','Jaén','23001','Calle Bernabé Soriano 15','on_hold','encuesta','Media','Diego Ruiz',true,'Dudoso','No',true,'Unycop',4,2,'Están de inventario anual','Retomar en enero','2026-11-25','2026-12-09','Retomar contacto en enero','2027-01-12 09:00:00+01','Pausa pedida por la farmacia.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000009','DEMO-FAR-009','Farmacia Alameda','Alameda Salud S.L.','B90000009','Málaga','Málaga','29005','Alameda Principal 22','contacted','referido','Media','Ana Torres',false,'Sí',NULL,NULL,'Farmatic',6,3,'Quiere ver el kiosco','Enviar casos de uso','2026-12-01','2026-12-14','Enviar dossier de demostración','2026-12-22 09:00:00+01','Contacto inicial correcto.','Referido',NULL),
('16000000-0000-4000-8000-000000000010','DEMO-FAR-010','Farmacia Río Duero','Duero Farm. S.L.','B90000010','Soria','Soria','42001','Calle El Collado 9','prospect','web','Baja','Lucía Martín',false,NULL,NULL,NULL,NULL,2,1,NULL,NULL,NULL,NULL,'Primer intento de llamada','2026-12-21 09:00:00+01','Sin respuesta todavía.','Alta manual',NULL),
('16000000-0000-4000-8000-000000000011','DEMO-FAR-011','Farmacia Mercado Central','Mercado Central C.B.','B90000011','Alicante','Alicante','03001','Avenida Alfonso X 5','demo','encuesta','Alta','Ana Torres',true,'Sí','Sí',true,'Nixfarma',10,5,'Mucho paso de clientes','Demostración de kiosco y encargos','2026-11-16','2026-12-17','Confirmar asistentes a la demo','2026-12-21 09:00:00+01','Demo realizada, pendiente de valoración.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000012','DEMO-FAR-012','Farmacia San Miguel','San Miguel Farm.','B90000012','Murcia','Murcia','30001','Gran Vía 18','proposal','encuesta','Media','Diego Ruiz',true,'Sí','No',true,'Farmatic',5,2,'Quiere números cerrados','Preparar propuesta','2026-11-21','2026-12-13','Enviar propuesta revisada','2026-12-23 09:00:00+01','La propuesta real se gestiona en Presupuestos.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000013','DEMO-FAR-013','Farmacia La Estación','Estación Salud S.L.','B90000013','Burgos','Burgos','09003','Calle Vitoria 60','contacted','web','Media','Lucía Martín',true,'No','No',true,'Unycop',4,2,'Solo quiere catálogo informativo','Aclarar alcance','2026-12-03','2026-12-11','Llamar para aclarar alcance','2026-12-22 09:00:00+01','Interés limitado a información.','Formulario web',NULL),
('16000000-0000-4000-8000-000000000014','DEMO-FAR-014','Farmacia Mirador','Mirador C.B.','B90000014','Santander','Cantabria','39001','Paseo de Pereda 11','negotiation','referido','Alta','Ana Torres',true,'Sí','Sí',true,'Farmatic',7,3,'Pide acompañamiento en el arranque','Cerrar calendario de implantación','2026-11-10','2026-12-19','Enviar calendario propuesto','2026-12-22 09:00:00+01','Negociación de calendario, sin alta.','Referido',NULL),
('16000000-0000-4000-8000-000000000015','DEMO-FAR-015','Farmacia Huerta Nueva','Huerta Nueva S.L.','B90000015','Logroño','La Rioja','26001','Calle Portales 27','prospect','encuesta','Media','Diego Ruiz',true,'Sí','Sí',true,'Nixfarma',4,2,'Poco tiempo del titular','Llamada de cualificación','2026-12-05',NULL,'Cualificar interés de piloto','2026-12-23 09:00:00+01','Encuesta recibida, falta llamada.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000016','DEMO-FAR-016','Farmacia del Carmen','Carmen Farm. S.L.','B90000016','Granada','Granada','18001','Calle Recogidas 14','contacted','encuesta','Alta','Lucía Martín',true,'Sí','Sí',true,'Farmatic',8,3,'Saturación en campañas','Proponer demostración','2026-11-28','2026-12-15','Proponer fecha de demostración','2026-12-22 09:00:00+01','Buena disposición.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000017','DEMO-FAR-017','Farmacia Norte','Norte Salud S.L.','B90000017','Bilbao','Bizkaia','48001','Gran Vía 33','on_hold','web','Baja','Diego Ruiz',false,'Dudoso',NULL,false,'Otro',3,1,'Cambio de titular en curso','Esperar confirmación del nuevo titular','2026-11-29','2026-12-06','Esperar confirmación del titular','2027-01-08 09:00:00+01','En pausa por relevo.','Formulario web',NULL),
('16000000-0000-4000-8000-000000000018','DEMO-FAR-018','Farmacia Parque Sur','Parque Sur C.B.','B90000018','Getafe','Madrid','28901','Avenida de las Ciudades 2','demo','encuesta','Media','Ana Torres',true,'Sí','Sí',true,'Unycop',6,3,'Quieren ver el flujo de encargos','Demostración práctica','2026-11-19','2026-12-18','Recoger impresiones de la demo','2026-12-22 09:00:00+01','Demo prevista.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000019','DEMO-FAR-019','Farmacia Ronda','Ronda Farm. S.L.','B90000019','Toledo','Toledo','45001','Calle Comercio 8','proposal','referido','Alta','Lucía Martín',true,'Sí','No',true,'Farmatic',5,2,'Necesita visto bueno del titular','Reunión de propuesta','2026-11-14','2026-12-16','Reunión de propuesta','2026-12-22 09:00:00+01','Propuesta comercial en revisión.','Referido',NULL),
('16000000-0000-4000-8000-000000000020','DEMO-FAR-020','Farmacia Isla','Isla Salud S.L.','B90000020','Palma','Illes Balears','07001','Passeig del Born 6','lost','encuesta','Baja','Diego Ruiz',true,'No','No',false,'Nixfarma',4,2,'Presupuesto interno congelado','Cerrar como perdida','2026-10-22','2026-11-30',NULL,NULL,'No seguirán este año.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000021','DEMO-FAR-021','Farmacia Catedral','Catedral C.B.','B90000021','Salamanca','Salamanca','37001','Rúa Mayor 10','contacted','web','Media','Ana Torres',false,'Sí',NULL,NULL,'Farmatic',5,2,'Preguntan por kiosco','Enviar información de kiosco','2026-12-08','2026-12-12','Enviar información de kiosco','2026-12-21 09:00:00+01','Primer contacto hecho.','Formulario web',NULL),
('16000000-0000-4000-8000-000000000022','DEMO-FAR-022','Farmacia Valle Verde','Valle Verde S.L.','B90000022','Oviedo','Asturias','33001','Calle Uría 21','prospect','encuesta','Alta','Lucía Martín',true,'Sí','Sí',true,'Unycop',6,3,'Quieren piloto acotado','Cualificar piloto','2026-12-07',NULL,'Llamada de cualificación de piloto','2026-12-22 09:00:00+01','Encuesta con interés alto.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000023','DEMO-FAR-023','Farmacia Marina','Marina Farm. S.L.','B90000023','Cádiz','Cádiz','11001','Calle Ancha 16','negotiation','encuesta','Alta','Ana Torres',true,'Sí','Sí',true,'Farmatic',7,3,'Piden prueba acompañada','Cerrar condiciones de prueba comercial','2026-11-06','2026-12-17','Cerrar condiciones de prueba','2026-12-21 09:00:00+01','La prueba operativa no se activa desde Cartera.','Encuesta piloto',NULL),
('16000000-0000-4000-8000-000000000024','DEMO-FAR-024','Farmacia Prado','Prado Salud C.B.','B90000024','Ciudad Real','Ciudad Real','13001','Calle Postas 5','won','referido','Media','Diego Ruiz',true,'Sí','No',true,'Nixfarma',4,2,'Acuerdo comercial de cartera','Documentar conversión futura','2026-10-18','2026-12-08','Esperar autorización de conversión','2026-12-29 09:00:00+01','Ganada en cartera, sin tenant.','Referido',NULL),
('16000000-0000-4000-8000-000000000025','DEMO-FAR-025','Farmacia Horizonte','Horizonte Farm.','B90000025','Pamplona','Navarra','31001','Avenida Carlos III 12','demo','encuesta','Media','Lucía Martín',true,'Sí','Sí',true,'Farmatic',5,2,'Quieren ver avisos a clientes','Demostración de avisos','2026-11-23','2026-12-14','Realizar demostración','2026-12-22 09:00:00+01','Demo acordada.','Encuesta piloto',NULL);

INSERT INTO public.commercial_portfolio_contacts (
  id, account_id, external_id, full_name, role_label, email, phone, whatsapp, origin, notes, is_primary
)
SELECT
  ('16000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
  ('16000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
  'DEMO-CON-' || lpad(n::text, 3, '0'),
  CASE n
    WHEN 1 THEN 'Marta Soler' WHEN 2 THEN 'Javier Peña' WHEN 3 THEN 'Elena Marín'
    WHEN 4 THEN 'Pablo Cano' WHEN 5 THEN 'Rosa Vidal' WHEN 6 THEN 'Hugo Lamas'
    WHEN 7 THEN 'Nuria Gil' WHEN 8 THEN 'Iván Romero' WHEN 9 THEN 'Carmen Ortiz'
    WHEN 10 THEN 'Luis Navas' WHEN 11 THEN 'Sofía Bernal' WHEN 12 THEN 'Andrés Pina'
    WHEN 13 THEN 'Laura Saez' WHEN 14 THEN 'Mario Crespo' WHEN 15 THEN 'Irene Blanco'
    WHEN 16 THEN 'Teresa Mora' WHEN 17 THEN 'Aitor Etxe' WHEN 18 THEN 'Beatriz León'
    WHEN 19 THEN 'Raúl Jiménez' WHEN 20 THEN 'Inés Ferrer' WHEN 21 THEN 'Clara Núñez'
    WHEN 22 THEN 'Óscar Prieto' WHEN 23 THEN 'Natalia Ríos' WHEN 24 THEN 'Sergio Campos'
    ELSE 'Patricia Vega'
  END,
  'Titular',
  'demo.cartera.' || lpad(n::text, 3, '0') || '@farmafacil.test',
  '600100' || lpad(n::text, 3, '0'),
  CASE WHEN n % 3 = 0 THEN '600100' || lpad(n::text, 3, '0') ELSE NULL END,
  'Demostración STAGING',
  'Contacto de demostración.',
  true
FROM generate_series(1, 25) AS n;

INSERT INTO public.commercial_portfolio_surveys (
  external_id, account_id, answered_on, declared_name, owner_name, email, province, city,
  pilot_interest, trial_30d, commercial_consent, management_software, main_problems,
  priority_solution, review_status, internal_notes, source
)
SELECT
  'DEMO-ENC-' || right(a.external_id, 3),
  a.id,
  coalesce(a.last_contact_on, DATE '2026-12-05'),
  a.display_name,
  c.full_name,
  c.email,
  a.province,
  a.city,
  a.pilot_interest,
  a.trial_30d,
  a.commercial_consent,
  a.management_software,
  a.main_problems,
  a.priority_solution,
  'Revisada',
  'Encuesta de demostración coherente con la ficha.',
  'demostracion'
FROM public.commercial_portfolio_accounts a
JOIN public.commercial_portfolio_contacts c ON c.account_id = a.id AND c.is_primary
WHERE a.external_id LIKE 'DEMO-FAR-%' AND a.survey_done;

INSERT INTO public.commercial_portfolio_followups (
  external_id, account_id, happened_on, action_type, owner_label, result, next_action, next_action_on, notes
)
SELECT
  'DEMO-SEG-' || right(a.external_id, 3) || '-1',
  a.id,
  coalesce(a.last_contact_on, DATE '2026-12-10'),
  CASE a.stage
    WHEN 'prospect' THEN 'Intento de contacto'
    WHEN 'contacted' THEN 'Llamada'
    WHEN 'demo' THEN 'Demostración'
    WHEN 'proposal' THEN 'Envío de propuesta'
    WHEN 'negotiation' THEN 'Reunión'
    WHEN 'won' THEN 'Cierre comercial'
    WHEN 'lost' THEN 'Cierre sin interés'
    ELSE 'Seguimiento'
  END,
  a.owner_label,
  CASE a.stage
    WHEN 'prospect' THEN 'Sin respuesta útil todavía'
    WHEN 'contacted' THEN 'Conversación mantenida'
    WHEN 'demo' THEN 'Demostración acordada o realizada'
    WHEN 'proposal' THEN 'Propuesta en revisión'
    WHEN 'negotiation' THEN 'Condiciones en discusión'
    WHEN 'won' THEN 'Acuerdo comercial de cartera'
    WHEN 'lost' THEN 'La farmacia no continúa'
    ELSE 'Queda aplazado'
  END,
  a.next_action,
  a.next_action_at::date,
  'Seguimiento comercial de demostración.'
FROM public.commercial_portfolio_accounts a
WHERE a.external_id LIKE 'DEMO-FAR-%';

INSERT INTO public.commercial_portfolio_followups (
  external_id, account_id, happened_on, action_type, owner_label, result, next_action, next_action_on, notes
)
SELECT
  'DEMO-SEG-' || right(a.external_id, 3) || '-2',
  a.id,
  DATE '2026-11-28',
  'Email registrado',
  a.owner_label,
  'Presentación enviada por canal externo o dejada registrada',
  'Esperar respuesta',
  DATE '2026-12-05',
  'No implica envío automático desde Cartera.'
FROM public.commercial_portfolio_accounts a
WHERE a.external_id LIKE 'DEMO-FAR-%'
  AND a.stage NOT IN ('prospect');

INSERT INTO public.commercial_portfolio_emails (
  account_id, happened_on, subject, recipient, status, notes
)
SELECT
  a.id,
  coalesce(a.first_email_sent_on, DATE '2026-12-01'),
  'Presentación FarmaFácil · ' || a.display_name,
  c.email,
  'registrado',
  'Registro de demostración. El envío desde Cartera no está operativo.'
FROM public.commercial_portfolio_accounts a
JOIN public.commercial_portfolio_contacts c ON c.account_id = a.id AND c.is_primary
WHERE a.external_id LIKE 'DEMO-FAR-%' AND a.first_email_sent_on IS NOT NULL;

INSERT INTO public.commercial_portfolio_demos (
  account_id, scheduled_on, status, format, notes
)
SELECT
  a.id,
  coalesce(a.next_action_at::date, DATE '2026-12-21'),
  CASE WHEN a.external_id IN ('DEMO-FAR-011') THEN 'realizada' ELSE 'prevista' END,
  'Videollamada',
  'Demostración comercial. No activa un piloto.'
FROM public.commercial_portfolio_accounts a
WHERE a.external_id LIKE 'DEMO-FAR-%'
  AND a.stage IN ('demo', 'proposal', 'negotiation', 'won');

INSERT INTO public.commercial_portfolio_pilots (
  account_id, interest, trial_30d, campaign_type, send_eligible, block_reason, send_status, notes
)
SELECT
  a.id,
  a.pilot_interest,
  a.trial_30d,
  'Campaña piloto comercial',
  coalesce(a.commercial_consent, false) AND coalesce(a.pilot_interest, '') ILIKE 's%',
  CASE
    WHEN coalesce(a.commercial_consent, false) THEN NULL
    ELSE 'Sin consentimiento comercial'
  END,
  'no_enviado',
  'Interés registrado. El envío de campaña y el piloto operativo siguen pendientes.'
FROM public.commercial_portfolio_accounts a
WHERE a.external_id LIKE 'DEMO-FAR-%'
  AND a.pilot_interest IS NOT NULL;

INSERT INTO public.commercial_portfolio_events (account_id, kind, summary)
SELECT a.id, 'created', 'Ficha ficticia de demostración STAGING. No es una farmacia operativa.'
FROM public.commercial_portfolio_accounts a
WHERE a.external_id LIKE 'DEMO-FAR-%';

INSERT INTO public.commercial_portfolio_opportunities (
  id, external_id, account_id, received_at, person_name, email, phone, pharmacy_text,
  message, interest, priority, status, origin, follow_up_on, request_type, owner_label, notes, source, is_demo
) VALUES
('16000000-0000-4000-8000-000000000201','DEMO-OPP-001',NULL,'2026-12-18 10:15:00+01','Alba Serrano','alba.serrano.demo@farmafacil.test','600200001','Farmacia Nueva Alameda','Quiero información sobre encargos y avisos.','Información comercial','Media','Nueva','Formulario web','2026-12-22','Consulta','Lucía Martín','Pendiente de identificar la farmacia.','demostracion',true),
('16000000-0000-4000-8000-000000000202','DEMO-OPP-002',NULL,'2026-12-17 16:40:00+01','Mario Quiles','mario.quiles.demo@farmafacil.test','600200002',NULL,'Me interesa una demostración, trabajo en una farmacia de barrio.','Demostración','Alta','Nueva','Referido','2026-12-21','Demostración','Ana Torres','No indicó el nombre de la farmacia.','demostracion',true),
('16000000-0000-4000-8000-000000000203','DEMO-OPP-003',NULL,'2026-12-16 09:05:00+01','Celia Herrero','celia.herrero.demo@farmafacil.test','600200003','Farmacia Herrero','¿Podemos ver el kiosco la semana que viene?','Kiosco','Alta','En revisión','Formulario web','2026-12-22','Demostración','Diego Ruiz','Hay que vincularla a una ficha existente o crear una nueva.','demostracion',true),
('16000000-0000-4000-8000-000000000204','DEMO-OPP-004',NULL,'2026-12-15 12:20:00+01','Noa Pascual','noa.pascual.demo@farmafacil.test','600200004','Botica del Ensanche','Pedimos propuesta orientativa.','Propuesta','Media','Nueva','Email comercial','2026-12-23','Propuesta','Lucía Martín','Pendiente de vincular.','demostracion',true);

COMMIT;
