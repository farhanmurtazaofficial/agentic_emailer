-- Run this ONCE in Supabase -> SQL Editor -> New Query -> Run
-- Safe to re-run (uses IF NOT EXISTS and ADD COLUMN IF NOT EXISTS)

create table if not exists public.app_users (
  id bigserial primary key,
  username text not null unique,
  email text not null unique,
  password_hash text not null,
  role text not null default 'user' check (role in ('admin', 'user')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  approved_at timestamptz
);

create table if not exists public.campaigns (
  id integer primary key default 1,
  target_country text not null default 'China',
  target_count integer not null default 36,
  research_field text not null default 'AI, Computer Vision, Autonomous Robotics & Medical Imaging',
  degree_program text not null default 'Master''s — CSC Scholarship',
  intake_term text not null default 'Fall 2027',
  email_tone text not null default 'Formal & Academic / Respectful & Focused (Recommended)',
  professor_type text not null default 'New / Early-Career Professor (Active hiring, new labs)',
  targeting_notes text not null default '',
  sender_name text not null default 'Farhan Murtaza',
  sender_email text not null default '',
  sender_phone text not null default '+92-349-0410754',
  notify_same_email boolean not null default false,
  notify_email text not null default 'farhanmurtaza54@gmail.com',
  test_mode boolean not null default true,
  test_email text not null default 'farhanmurtaza54@gmail.com',
  cv_filename text,
  cv_drive_url text,
  cv_base64 text,
  daily_send_limit integer not null default 6,
  followup_after_days integer not null default 6,
  max_followups integer not null default 1,
  setup_completed boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Upgrade older v2 campaigns table safely if it already exists
alter table public.campaigns add column if not exists email_tone text not null default 'Formal & Academic / Respectful & Focused (Recommended)';
alter table public.campaigns add column if not exists professor_type text not null default 'New / Early-Career Professor (Active hiring, new labs)';
alter table public.campaigns add column if not exists targeting_notes text not null default '';
alter table public.campaigns add column if not exists test_mode boolean not null default true;
alter table public.campaigns add column if not exists test_email text not null default 'farhanmurtaza54@gmail.com';

create table if not exists public.professors (
  id integer primary key,
  track text not null default 'General',
  country text not null default 'China',
  university text not null,
  tier_city text not null default '',
  department text not null default '',
  name text not null,
  designation text not null default 'Professor',
  email text not null,
  faculty_url text,
  scholar_url text,
  match text,
  paper text,
  paper_url text,
  limitation text,
  subject text not null,
  body text not null,
  notes text,
  attachments jsonb not null default '[]'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'draft', 'scheduled', 'sent', 'replied', 'followup_sent', 'interview', 'accepted', 'skipped', 'use_online_form')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  replied_at timestamptz,
  reply_snippet text,
  followup_count integer not null default 0,
  last_followup_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Upgrade older v2 professors table safely if it already exists
alter table public.professors add column if not exists country text not null default 'China';
alter table public.professors add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.professors add column if not exists scheduled_at timestamptz;
alter table public.professors drop constraint if exists professors_status_check;
alter table public.professors add constraint professors_status_check
  check (status in ('pending', 'draft', 'scheduled', 'sent', 'replied', 'followup_sent', 'interview', 'accepted', 'skipped', 'use_online_form'));

create unique index if not exists idx_professors_unique_email on public.professors (lower(email));
create index if not exists idx_professors_status on public.professors(status);
create index if not exists idx_professors_country on public.professors(country);
create index if not exists idx_professors_scheduled_at on public.professors(scheduled_at);

create table if not exists public.mail_logs (
  id bigserial primary key,
  professor_id integer references public.professors(id) on delete set null,
  action text not null,
  summary text not null,
  status text not null default 'ok',
  created_at timestamptz not null default now()
);

create index if not exists idx_mail_logs_created_at on public.mail_logs(created_at desc);

alter table public.app_users enable row level security;
alter table public.campaigns enable row level security;
alter table public.professors enable row level security;
alter table public.mail_logs enable row level security;

-- Explicit grants for Supabase service_role (prevents 42501 permission denied error)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.app_users TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.campaigns TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.professors TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.mail_logs TO service_role;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;
