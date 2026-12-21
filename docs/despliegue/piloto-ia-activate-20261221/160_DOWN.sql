-- Revierte 160 restaurando la definición previa de activate.
-- No concede EXECUTE del helper interno a roles de aplicación.
-- No usar si el piloto ya depende de consultas habilitadas, salvo autorización.

-- Restaurar desde backup tomado antes de aplicar 160:
--   docs/despliegue/piloto-ia-activate-20261221/backup/ff_commercial_trial_activate_v1.sql
