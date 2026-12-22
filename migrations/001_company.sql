create table if not exists companies (
  id text primary key,
  name text not null,
  location_word text not null default 'Yard',
  address text not null default '',
  inspector_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists users (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  email text not null unique,
  name text not null,
  role text not null,
  password_hash text not null,
  reset_token_hash text,
  reset_expires timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists invites (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  email text not null,
  role text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz
);

create table if not exists subscriptions (
  company_id text primary key references companies(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  plan text not null default 'none',
  status text not null default 'none',
  period_end timestamptz,
  pilot_report_type text,
  updated_at timestamptz not null default now()
);

create table if not exists billing_prices (
  lookup_key text primary key,
  stripe_price_id text not null
);

create table if not exists clients (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists locations (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  location_type text not null,
  location_name text not null,
  address text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists projects (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  client_id text,
  location_id text,
  name text not null,
  code text not null,
  created_at timestamptz not null default now()
);

create table if not exists assignees (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  name text not null,
  company text not null default '',
  role_title text not null default '',
  email text not null default '',
  phone text not null default ''
);

create table if not exists inspections (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  location_id text,
  project_id text,
  type_id text not null,
  report_number text not null,
  status text not null,
  reference text not null default '',
  area text not null default '',
  document_ref text not null default '',
  inspector_name text not null default '',
  manager_name text not null default '',
  inspection_date text not null default '',
  responses jsonb not null default '[]',
  inspector_signature text,
  client_signature text,
  created_by text,
  signed_by text,
  signed_at timestamptz,
  client_signed_by text,
  client_signed_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists ncrs (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  inspection_id text,
  number text not null,
  item_code text not null default '',
  item_title text not null default '',
  description text not null default '',
  priority text not null default 'Medium',
  severity text not null default 'Major',
  status text not null default 'Open',
  assignee_id text,
  due_date text,
  close_note text not null default '',
  close_photo_id text,
  created_by text,
  closed_by text,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists photos (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  inspection_id text,
  ncr_id text,
  name text not null default 'photo.jpg',
  content_type text not null default 'image/jpeg',
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists audit_events (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  actor_id text,
  actor_name text not null default '',
  action text not null,
  entity_type text not null,
  entity_id text not null,
  at timestamptz not null default now(),
  detail jsonb not null default '{}'
);

create table if not exists counters (
  company_id text primary key references companies(id) on delete cascade,
  next_report integer not null default 1,
  next_ncr integer not null default 1
);

create index if not exists users_company_idx on users (company_id);
create index if not exists inspections_company_idx on inspections (company_id);
create index if not exists ncrs_company_idx on ncrs (company_id);
create index if not exists locations_company_idx on locations (company_id);
create index if not exists audit_company_idx on audit_events (company_id, at);
