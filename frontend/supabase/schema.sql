-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.profiles (
  id uuid NOT NULL,
  full_name text,
  phone text,
  role text NOT NULL DEFAULT 'user'::text CHECK (role = ANY (ARRAY['user'::text, 'admin'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  email text,
  last_seen_at timestamp with time zone,
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id)
);
CREATE TABLE public.blocks (
  id text NOT NULL,
  name text NOT NULL,
  lawn_name text,
  has_grid boolean NOT NULL DEFAULT false,
  max_lot integer,
  grid_cols integer,
  classifications ARRAY NOT NULL DEFAULT '{}'::text[],
  sub_areas ARRAY,
  batches ARRAY,
  counts jsonb,
  label_x numeric NOT NULL,
  label_y numeric NOT NULL,
  hotspot jsonb NOT NULL,
  CONSTRAINT blocks_pkey PRIMARY KEY (id)
);
CREATE TABLE public.lots (
  id text NOT NULL,
  block_id text NOT NULL,
  lot_no integer,
  classification text NOT NULL,
  status text NOT NULL DEFAULT 'available'::text CHECK (status = ANY (ARRAY['available'::text, 'sold'::text, 'with_interment'::text, 'reserve_lot'::text, 'not_for_sale'::text, 'delinquent'::text, 'trees'::text, 'lamp_post'::text, 'block_off'::text])),
  interment_count integer NOT NULL DEFAULT 0,
  verified boolean NOT NULL DEFAULT false,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  deceased_names ARRAY NOT NULL DEFAULT '{}'::text[],
  deceased_records jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT lots_pkey PRIMARY KEY (id),
  CONSTRAINT lots_block_id_fkey FOREIGN KEY (block_id) REFERENCES public.blocks(id)
);
CREATE TABLE public.memorials (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  emoji text NOT NULL DEFAULT '🕊️'::text,
  name text NOT NULL,
  dates text,
  quote text,
  likes integer NOT NULL DEFAULT 0,
  comments integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'featured'::text, 'rejected'::text])),
  birth_date date,
  death_date date,
  block_id text,
  lot_no integer,
  submitted_by text,
  CONSTRAINT memorials_pkey PRIMARY KEY (id),
  CONSTRAINT memorials_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id),
  CONSTRAINT memorials_block_id_fkey FOREIGN KEY (block_id) REFERENCES public.blocks(id)
);
CREATE TABLE public.reservations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  applicant_name text NOT NULL,
  email text,
  contact_number text,
  block_id text,
  block_name text,
  lawn_name text,
  lot_id text,
  lot_no integer,
  classification text,
  price numeric,
  reservation_date date,
  payment_option text CHECK (payment_option = ANY (ARRAY['cash'::text, 'installment'::text, 'gcash'::text])),
  notes text,
  status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'rejected'::text, 'cancelled'::text, 'completed'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  receipt_path text,
  payment_status text NOT NULL DEFAULT 'not_required'::text CHECK (payment_status = ANY (ARRAY['not_required'::text, 'pending_verification'::text, 'verified'::text, 'rejected'::text])),
  payment_method text NOT NULL DEFAULT 'cash'::text CHECK (payment_method = ANY (ARRAY['cash'::text, 'gcash'::text])),
  installment_term text CHECK (installment_term IS NULL OR (installment_term = ANY (ARRAY['1yr'::text, '2yr'::text, '3yr'::text]))),
  down_payment numeric,
  mcf numeric,
  monthly_amount numeric,
  balance numeric,
  due_now_amount numeric,
  due_now_received_on date,
  due_now_note text,
  CONSTRAINT reservations_pkey PRIMARY KEY (id),
  CONSTRAINT reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id),
  CONSTRAINT reservations_block_id_fkey FOREIGN KEY (block_id) REFERENCES public.blocks(id)
);
CREATE TABLE public.payment_settings (
  id integer NOT NULL DEFAULT 1 CHECK (id = 1),
  gcash_name text,
  gcash_number text,
  gcash_instructions text,
  gcash_qr_path text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT payment_settings_pkey PRIMARY KEY (id)
);
CREATE TABLE public.installment_payments (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'monthly'::text CHECK (kind = ANY (ARRAY['monthly'::text, 'adjustment'::text])),
  amount numeric NOT NULL,
  method text CHECK (method = ANY (ARRAY['cash'::text, 'gcash'::text])),
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text, 'voided'::text])),
  receipt_path text,
  note text,
  recorded_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT installment_payments_pkey PRIMARY KEY (id),
  CONSTRAINT installment_payments_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.reservations(id)
);