-- NO_TRANSACTION
-- PostgreSQL enum additions cannot execute inside an explicit transaction block.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'hod';
