alter table projects add column if not exists location_type text not null default '';
alter table projects add column if not exists location_name text not null default '';
alter table projects add column if not exists address text not null default '';
alter table projects add column if not exists start_date text not null default '';
alter table projects add column if not exists assignee_name text not null default '';
alter table projects add column if not exists status text not null default 'active';

alter table photos add column if not exists project_id text;
alter table photos add column if not exists item_id text not null default '';
alter table photos add column if not exists caption text not null default '';
alter table photos add column if not exists taken_at timestamptz not null default now();
