
-- 1. Add deadline to fees table
ALTER TABLE public.fees ADD COLUMN IF NOT EXISTS deadline date;

-- 2. Add waiver & restriction fields to student_fees
ALTER TABLE public.student_fees ADD COLUMN IF NOT EXISTS waiver_percentage numeric DEFAULT 0;
ALTER TABLE public.student_fees ADD COLUMN IF NOT EXISTS original_amount numeric DEFAULT 0;
ALTER TABLE public.student_fees ADD COLUMN IF NOT EXISTS is_restricted boolean DEFAULT false;

-- 3. Create ledger_entries table for revenue/expense tracking
CREATE TABLE public.ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  entry_type text NOT NULL,
  category text NOT NULL,
  description text,
  amount numeric NOT NULL DEFAULT 0,
  reference_id uuid,
  reference_type text,
  recorded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Validation trigger for entry_type
CREATE OR REPLACE FUNCTION public.validate_ledger_entry_type()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.entry_type NOT IN ('revenue', 'expense') THEN
    RAISE EXCEPTION 'entry_type must be revenue or expense';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_ledger_entry_type_trigger
BEFORE INSERT OR UPDATE ON public.ledger_entries
FOR EACH ROW EXECUTE FUNCTION public.validate_ledger_entry_type();

-- Auto-update timestamp
CREATE TRIGGER update_ledger_entries_updated_at
BEFORE UPDATE ON public.ledger_entries
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Enable RLS
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;

-- RLS policies for ledger
CREATE POLICY "Admin and accountant can manage ledger"
ON public.ledger_entries FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'accountant'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'accountant'::app_role));

CREATE POLICY "Admin and accountant can view ledger"
ON public.ledger_entries FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'accountant'::app_role));
