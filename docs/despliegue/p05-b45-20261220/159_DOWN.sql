-- Recuperación P05: el Empleado vuelve a solo ver pedidos.
-- No borra columnas ni historial de asignación B45.
-- No toca pedidos #0005 ni #0011.

DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.key = 'STAFF'
  AND p.key = 'orders.manage';
