-- SpendSense AI schema.
-- Money is stored as integer minor units (cents, paise, yen).
-- Every user-owned row is keyed by (user_id, id) and protected by row-level security.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  base_currency text not null default 'USD' check (base_currency in ('USD', 'EUR', 'GBP', 'INR', 'JPY')),
  opening_balance bigint not null default 0,
  low_balance_threshold bigint not null default 0 check (low_balance_threshold >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Reference data, shared by everyone and read-only.
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind text not null check (kind in ('income', 'expense')),
  created_at timestamptz not null default now()
);
insert into public.categories (name, kind) values
  ('Food and Dining', 'expense'), ('Transport', 'expense'), ('Shopping', 'expense'), ('Education', 'expense'),
  ('Entertainment', 'expense'), ('Health', 'expense'), ('Utilities', 'expense'), ('Rent', 'expense'),
  ('Subscriptions', 'expense'), ('Travel', 'expense'), ('Personal Care', 'expense'), ('Other', 'expense'),
  ('Income', 'income');

create table public.merchant_rules (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  merchant_key text not null check (char_length(merchant_key) between 1 and 120),
  category text not null references public.categories (name) on update cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, merchant_key)
);

create table public.receipts (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) <= 200),
  thumbnail text check (char_length(thumbnail) <= 200000),
  -- Path inside the private "receipts" bucket. The first folder is always the owner's id.
  storage_path text check (storage_path is null or split_part(storage_path, '/', 1) = user_id::text),
  extraction text not null check (extraction in ('ocr', 'vision', 'sample', 'manual')),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.transactions (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  merchant text not null check (char_length(merchant) between 1 and 80),
  amount bigint not null check (amount > 0),
  currency text not null check (currency in ('USD', 'EUR', 'GBP', 'INR', 'JPY')),
  type text not null check (type in ('income', 'expense')),
  category text not null references public.categories (name) on update cascade,
  date date not null,
  payment_method text not null,
  description text not null default '' check (char_length(description) <= 300),
  tags text[] not null default '{}' check (cardinality(tags) <= 10),
  recurring boolean not null default false,
  receipt_id uuid,
  original_amount bigint check (original_amount > 0),
  original_currency text check (original_currency in ('USD', 'EUR', 'GBP', 'INR', 'JPY')),
  exchange_rate double precision check (exchange_rate > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, receipt_id) references public.receipts (user_id, id) on delete set null (receipt_id),
  check ((type = 'income') = (category = 'Income')),
  -- A converted purchase always keeps the amount, currency and rate it came from.
  check (num_nonnulls(original_amount, original_currency, exchange_rate) in (0, 3))
);
create index transactions_by_date on public.transactions (user_id, date desc);
create index transactions_by_category on public.transactions (user_id, category, date desc);
create index transactions_by_receipt on public.transactions (user_id, receipt_id) where receipt_id is not null;

create table public.budgets (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null, -- a category name, or 'Total' for all spending
  amount bigint not null check (amount > 0),
  rollover boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, scope)
);

create table public.subscriptions (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  merchant_key text not null check (char_length(merchant_key) between 1 and 120),
  status text not null check (status in ('confirmed', 'dismissed', 'canceled')),
  status_date date not null,
  -- Set only for payments the user added by hand.
  manual jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, merchant_key)
);

create table public.savings_goals (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  target bigint not null check (target > 0),
  saved bigint not null default 0 check (saved >= 0),
  start_date date not null,
  target_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (target_date > start_date)
);

create table public.scenarios (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  inputs jsonb not null,
  baseline jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Insights are recalculated from transactions, so only the user's reading state is stored.
create table public.insights (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  insight_key text not null check (char_length(insight_key) <= 200),
  position integer not null default 0,
  seen_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, insight_key)
);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'user_preferences', 'transactions', 'budgets', 'subscriptions', 'savings_goals'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;

  -- Owner-only access, for reads and writes alike.
  foreach t in array array['user_preferences', 'merchant_rules', 'receipts', 'transactions', 'budgets', 'subscriptions', 'savings_goals', 'scenarios', 'insights'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Owner only" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy "Owner only" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;

alter table public.categories enable row level security;
create policy "Anyone signed in can read" on public.categories for select to authenticated using (true);
revoke all on public.categories from anon, authenticated;
grant select on public.categories to authenticated;

-- The functions below run as the caller, so the policies above still apply inside them.

create function public.load_workspace() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with me as (select auth.uid() as id)
  select jsonb_build_object(
    'isNew', not exists (select 1 from public.user_preferences p, me where p.user_id = me.id),
    'workspace', jsonb_build_object(
      'kind', 'personal',
      'settings', jsonb_build_object(
        'displayName', coalesce((select p.display_name from public.profiles p where p.id = me.id), ''),
        'baseCurrency', coalesce(pref.base_currency, 'USD'),
        'openingBalance', coalesce(pref.opening_balance, 0),
        'lowBalanceThreshold', coalesce(pref.low_balance_threshold, 0)
      ),
      'transactions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id, 'merchant', t.merchant, 'amount', t.amount, 'currency', t.currency, 'type', t.type,
          'category', t.category, 'date', t.date, 'paymentMethod', t.payment_method, 'description', t.description,
          'tags', to_jsonb(t.tags), 'recurring', t.recurring, 'receiptId', t.receipt_id,
          'original', case when t.original_amount is null then null else
            jsonb_build_object('amount', t.original_amount, 'currency', t.original_currency, 'rate', t.exchange_rate) end,
          'createdAt', to_char(t.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) order by t.created_at, t.id) from public.transactions t where t.user_id = me.id), '[]'),
      'budgets', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', b.id, 'scope', b.scope, 'amount', b.amount, 'rollover', b.rollover,
          'createdAt', to_char(b.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) order by b.created_at, b.id) from public.budgets b where b.user_id = me.id), '[]'),
      'subscriptions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.id, 'merchantKey', s.merchant_key, 'status', s.status, 'statusDate', s.status_date, 'manual', s.manual
        ) order by s.created_at, s.id) from public.subscriptions s where s.user_id = me.id), '[]'),
      'goals', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', g.id, 'name', g.name, 'target', g.target, 'saved', g.saved, 'startDate', g.start_date, 'targetDate', g.target_date
        ) order by g.created_at, g.id) from public.savings_goals g where g.user_id = me.id), '[]'),
      'scenarios', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id, 'name', c.name, 'inputs', c.inputs, 'baseline', c.baseline,
          'createdAt', to_char(c.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) order by c.created_at desc, c.id) from public.scenarios c where c.user_id = me.id), '[]'),
      'receipts', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'fileName', r.file_name, 'thumbnail', r.thumbnail, 'storagePath', r.storage_path, 'extraction', r.extraction,
          'createdAt', to_char(r.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) order by r.created_at desc, r.id) from public.receipts r where r.user_id = me.id), '[]'),
      'merchantRules', coalesce((
        select jsonb_object_agg(m.merchant_key, m.category) from public.merchant_rules m where m.user_id = me.id), '{}'),
      'seenAlerts', coalesce((
        select jsonb_agg(i.insight_key order by i.position) from public.insights i where i.user_id = me.id), '[]')
    )
  )
  from me left join public.user_preferences pref on pref.user_id = me.id
$$;

-- Applies one batch of changes as a single transaction. See src/lib/sync.ts for the shape.
create function public.apply_changes(changes jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  s jsonb := changes -> 'settings';
  up jsonb := changes -> 'upserts';
  del jsonb := changes -> 'deletes';
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  insert into public.profiles (id) values (me) on conflict do nothing;
  insert into public.user_preferences (user_id) values (me) on conflict do nothing;
  if jsonb_typeof(s) = 'object' then
    update public.profiles set display_name = s ->> 'displayName' where id = me;
    update public.user_preferences set
      base_currency = s ->> 'baseCurrency',
      opening_balance = (s ->> 'openingBalance')::bigint,
      low_balance_threshold = (s ->> 'lowBalanceThreshold')::bigint
    where user_id = me;
  end if;

  delete from public.transactions where user_id = me and id in (select x::uuid from jsonb_array_elements_text(del -> 'transactions') x);
  delete from public.receipts where user_id = me and id in (select x::uuid from jsonb_array_elements_text(del -> 'receipts') x);
  delete from public.budgets where user_id = me and id in (select x::uuid from jsonb_array_elements_text(del -> 'budgets') x);
  delete from public.subscriptions where user_id = me and id in (select x::uuid from jsonb_array_elements_text(del -> 'subscriptions') x);
  delete from public.savings_goals where user_id = me and id in (select x::uuid from jsonb_array_elements_text(del -> 'goals') x);
  delete from public.scenarios where user_id = me and id in (select x::uuid from jsonb_array_elements_text(del -> 'scenarios') x);

  insert into public.receipts (id, user_id, file_name, thumbnail, storage_path, extraction, created_at)
  select (x ->> 'id')::uuid, me, x ->> 'fileName', x ->> 'thumbnail', x ->> 'storagePath', x ->> 'extraction', (x ->> 'createdAt')::timestamptz
  from jsonb_array_elements(up -> 'receipts') x
  on conflict (user_id, id) do update set file_name = excluded.file_name, thumbnail = excluded.thumbnail,
    storage_path = excluded.storage_path, extraction = excluded.extraction;

  -- Amounts in different currencies must never be added together by accident.
  if exists (
    select 1 from jsonb_array_elements(up -> 'transactions') x
    where x ->> 'currency' is distinct from (select base_currency from public.user_preferences where user_id = me)
  ) then
    raise exception 'Transactions must use the base currency' using errcode = '23514';
  end if;

  insert into public.transactions (id, user_id, merchant, amount, currency, type, category, date, payment_method, description,
    tags, recurring, receipt_id, original_amount, original_currency, exchange_rate, created_at)
  select (x ->> 'id')::uuid, me, x ->> 'merchant', (x ->> 'amount')::bigint, x ->> 'currency', x ->> 'type', x ->> 'category',
    (x ->> 'date')::date, x ->> 'paymentMethod', x ->> 'description',
    array(select jsonb_array_elements_text(x -> 'tags')), (x ->> 'recurring')::boolean,
    -- A receipt that is no longer there must not block saving the purchase.
    (select r.id from public.receipts r where r.user_id = me and r.id = (x ->> 'receiptId')::uuid),
    (x #>> '{original,amount}')::bigint, x #>> '{original,currency}', (x #>> '{original,rate}')::double precision,
    (x ->> 'createdAt')::timestamptz
  from jsonb_array_elements(up -> 'transactions') x
  on conflict (user_id, id) do update set merchant = excluded.merchant, amount = excluded.amount, currency = excluded.currency,
    type = excluded.type, category = excluded.category, date = excluded.date, payment_method = excluded.payment_method,
    description = excluded.description, tags = excluded.tags, recurring = excluded.recurring, receipt_id = excluded.receipt_id,
    original_amount = excluded.original_amount, original_currency = excluded.original_currency, exchange_rate = excluded.exchange_rate;

  -- Two devices may create the same budget or subscription record offline. The latest one wins.
  delete from public.budgets b using jsonb_array_elements(up -> 'budgets') x
    where b.user_id = me and b.scope = x ->> 'scope' and b.id <> (x ->> 'id')::uuid;
  insert into public.budgets (id, user_id, scope, amount, rollover, created_at)
  select (x ->> 'id')::uuid, me, x ->> 'scope', (x ->> 'amount')::bigint, (x ->> 'rollover')::boolean, (x ->> 'createdAt')::timestamptz
  from jsonb_array_elements(up -> 'budgets') x
  on conflict (user_id, id) do update set scope = excluded.scope, amount = excluded.amount, rollover = excluded.rollover;

  delete from public.subscriptions b using jsonb_array_elements(up -> 'subscriptions') x
    where b.user_id = me and b.merchant_key = x ->> 'merchantKey' and b.id <> (x ->> 'id')::uuid;
  insert into public.subscriptions (id, user_id, merchant_key, status, status_date, manual)
  select (x ->> 'id')::uuid, me, x ->> 'merchantKey', x ->> 'status', (x ->> 'statusDate')::date, nullif(x -> 'manual', 'null'::jsonb)
  from jsonb_array_elements(up -> 'subscriptions') x
  on conflict (user_id, id) do update set merchant_key = excluded.merchant_key, status = excluded.status,
    status_date = excluded.status_date, manual = excluded.manual;

  insert into public.savings_goals (id, user_id, name, target, saved, start_date, target_date)
  select (x ->> 'id')::uuid, me, x ->> 'name', (x ->> 'target')::bigint, (x ->> 'saved')::bigint, (x ->> 'startDate')::date, (x ->> 'targetDate')::date
  from jsonb_array_elements(up -> 'goals') x
  on conflict (user_id, id) do update set name = excluded.name, target = excluded.target, saved = excluded.saved,
    start_date = excluded.start_date, target_date = excluded.target_date;

  insert into public.scenarios (id, user_id, name, inputs, baseline, created_at)
  select (x ->> 'id')::uuid, me, x ->> 'name', x -> 'inputs', x -> 'baseline', (x ->> 'createdAt')::timestamptz
  from jsonb_array_elements(up -> 'scenarios') x
  on conflict (user_id, id) do update set name = excluded.name, inputs = excluded.inputs, baseline = excluded.baseline;

  if jsonb_typeof(changes -> 'merchantRules') = 'object' then
    delete from public.merchant_rules where user_id = me;
    insert into public.merchant_rules (user_id, merchant_key, category)
    select me, key, value from jsonb_each_text(changes -> 'merchantRules');
  end if;

  if jsonb_typeof(changes -> 'seenAlerts') = 'array' then
    delete from public.insights where user_id = me;
    insert into public.insights (user_id, insight_key, position)
    select me, key, min(n) from jsonb_array_elements_text(changes -> 'seenAlerts') with ordinality as a (key, n) group by key;
  end if;
end $$;

-- Removes everything the caller has stored, except the sign-in itself.
create function public.delete_my_data() returns void
language plpgsql security invoker set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from public.transactions where user_id = me;
  delete from public.receipts where user_id = me;
  delete from public.budgets where user_id = me;
  delete from public.subscriptions where user_id = me;
  delete from public.savings_goals where user_id = me;
  delete from public.scenarios where user_id = me;
  delete from public.merchant_rules where user_id = me;
  delete from public.insights where user_id = me;
  delete from public.user_preferences where user_id = me;
  delete from public.profiles where id = me;
end $$;

revoke execute on function public.load_workspace(), public.apply_changes(jsonb), public.delete_my_data() from public, anon;
grant execute on function public.load_workspace(), public.apply_changes(jsonb), public.delete_my_data() to authenticated;

-- Private receipt images. Each user can only reach files in the folder named after their id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Read own receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Add own receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own receipts" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
