-- ====================================================================
-- PeerPass: Complete Production Database Schema
-- Tables: student_profiles, listings, bookings, favorites
-- ====================================================================

-- 1. Enable UUID Extension
create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- 2. Student Profiles Table
create table if not exists public.student_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  student_id text,
  branch text,
  study_year smallint check (study_year between 1 and 7),
  hostel text,
  scholar_number text,
  room_number text,
  manit_email text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure columns exist if table was already created
alter table public.student_profiles add column if not exists scholar_number text;
alter table public.student_profiles add column if not exists room_number text;
alter table public.student_profiles add column if not exists manit_email text;

-- Unique roll number index
create unique index if not exists student_profiles_student_id_unique
  on public.student_profiles (lower(student_id))
  where student_id is not null and length(trim(student_id)) > 0;

alter table public.student_profiles enable row level security;

drop policy if exists "Public profiles are viewable by everyone" on public.student_profiles;
drop policy if exists "Users can read own profile" on public.student_profiles;
drop policy if exists "Users can insert own profile" on public.student_profiles;
drop policy if exists "Users can update own profile" on public.student_profiles;
drop policy if exists "Users can delete own profile" on public.student_profiles;

create policy "Public profiles are viewable by everyone"
  on public.student_profiles for select
  to public
  using (true);

create policy "Users can insert own profile"
  on public.student_profiles for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own profile"
  on public.student_profiles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own profile"
  on public.student_profiles for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Listings Table (Real Campus Marketplace Items)
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  category text not null check (category in ('Study', 'Hostel', 'Cycles', 'Fest', 'Free', 'Other')),
  tag text default 'NEW',
  emoji text default '📦',
  price numeric not null default 0 check (price >= 0),
  deposit numeric not null default 0 check (deposit >= 0),
  original_price numeric default 0,
  condition text default 'Good condition',
  bg text default '#fff5eb',
  status text not null default 'available' check (status in ('available', 'borrowed', 'reserved', 'archived')),
  owner_name text not null default 'Student',
  owner_initial text not null default 'S',
  rating numeric default 5.0,
  campus text not null default 'MANIT Bhopal',
  image_url text,
  images jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure column exists if table was already created
alter table public.listings add column if not exists original_price numeric default 0;
alter table public.listings add column if not exists image_url text;
alter table public.listings add column if not exists images jsonb;

create index if not exists idx_listings_status on public.listings (status);
create index if not exists idx_listings_category on public.listings (category);
create index if not exists idx_listings_user_id on public.listings (user_id);
create index if not exists idx_listings_created_at on public.listings (created_at desc);

alter table public.listings enable row level security;

drop policy if exists "Anyone can view available listings" on public.listings;
drop policy if exists "Authenticated users can create listings" on public.listings;
drop policy if exists "Users can update own listings" on public.listings;
drop policy if exists "Users can delete own listings" on public.listings;

-- Anyone on the campus site can see available listings
create policy "Anyone can view available listings"
  on public.listings for select
  to public
  using (status != 'archived');

-- Signed-in students can create their own listings
create policy "Authenticated users can create listings"
  on public.listings for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Owners can edit their listings
create policy "Users can update own listings"
  on public.listings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Owners can delete or archive their listings
create policy "Users can delete own listings"
  on public.listings for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Bookings Table (Item Handover & Reservation Requests)
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  borrower_id uuid not null references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'active', 'completed', 'cancelled')),
  total_price numeric not null default 0,
  deposit numeric not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bookings_borrower on public.bookings (borrower_id);
create index if not exists idx_bookings_owner on public.bookings (owner_id);
create index if not exists idx_bookings_listing on public.bookings (listing_id);

alter table public.bookings enable row level security;

drop policy if exists "Users can see bookings where they are borrower or owner" on public.bookings;
drop policy if exists "Borrowers can create bookings" on public.bookings;
drop policy if exists "Borrower or owner can update booking" on public.bookings;
drop policy if exists "Users can update own bookings" on public.bookings;
drop policy if exists "Borrower or owner can delete booking" on public.bookings;
drop policy if exists "Users can delete own bookings" on public.bookings;

create policy "Users can see bookings where they are borrower or owner"
  on public.bookings for select
  to authenticated
  using (auth.uid() = borrower_id or auth.uid() = owner_id);

create policy "Borrowers can create bookings"
  on public.bookings for insert
  to authenticated
  with check (auth.uid() = borrower_id);

create policy "Borrower or owner can update booking"
  on public.bookings for update
  to authenticated
  using (auth.uid() = borrower_id or auth.uid() = owner_id)
  with check (auth.uid() = borrower_id or auth.uid() = owner_id);

create policy "Borrower or owner can delete booking"
  on public.bookings for delete
  to authenticated
  using (auth.uid() = borrower_id or auth.uid() = owner_id);

-- 5. Favorites Table
create table if not exists public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

alter table public.favorites enable row level security;

drop policy if exists "Users can read own favorites" on public.favorites;
drop policy if exists "Users can add favorites" on public.favorites;
drop policy if exists "Users can update own favorites" on public.favorites;
drop policy if exists "Users can remove favorites" on public.favorites;
drop policy if exists "Users can delete own favorites" on public.favorites;

create policy "Users can read own favorites"
  on public.favorites for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can add favorites"
  on public.favorites for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own favorites"
  on public.favorites for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can remove favorites"
  on public.favorites for delete
  to authenticated
  using (auth.uid() = user_id);

-- 6. Automated Profile Creation Trigger
create or replace function public.handle_new_peerpass_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_year text;
  parsed_year smallint := null;
begin
  raw_year := new.raw_user_meta_data ->> 'study_year';
  if raw_year ~ '^[1-7]$' then
    parsed_year := raw_year::smallint;
  end if;

  insert into public.student_profiles (
    user_id,
    full_name,
    student_id,
    branch,
    study_year,
    hostel,
    scholar_number,
    room_number,
    manit_email,
    verification_status
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data ->> 'student_id'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'branch'), ''),
    parsed_year,
    nullif(trim(new.raw_user_meta_data ->> 'hostel'), ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'scholar_number'), ''), nullif(trim(new.raw_user_meta_data ->> 'student_id'), '')),
    nullif(trim(new.raw_user_meta_data ->> 'room_number'), ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'manit_email'), ''), new.email),
    'pending'
  )
  on conflict (user_id) do update set
    full_name = coalesce(excluded.full_name, student_profiles.full_name),
    student_id = coalesce(excluded.student_id, student_profiles.student_id),
    branch = coalesce(excluded.branch, student_profiles.branch),
    study_year = coalesce(excluded.study_year, student_profiles.study_year),
    hostel = coalesce(excluded.hostel, student_profiles.hostel),
    scholar_number = coalesce(excluded.scholar_number, student_profiles.scholar_number),
    room_number = coalesce(excluded.room_number, student_profiles.room_number),
    manit_email = coalesce(excluded.manit_email, student_profiles.manit_email),
    updated_at = now();

  return new;
exception
  when others then
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_peerpass_user();

-- 7. Grant Table Permissions
grant usage on schema public to anon, authenticated;
grant select on public.student_profiles to anon, authenticated;
grant insert, update, delete on public.student_profiles to authenticated;

grant select on public.listings to anon, authenticated;
grant insert, update, delete on public.listings to authenticated;

grant select, insert, update, delete on public.bookings to authenticated;
grant select, insert, update, delete on public.favorites to authenticated;

-- 8. Enable Realtime Replication for Instant Multi-Device Sync
do $$
begin
  alter publication supabase_realtime add table public.listings;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.bookings;
exception when others then null;
end $$;


-- ====================================================================
-- 9. Booking Requests Table (Negotiation, Locations & Payment Setup)
-- ====================================================================
create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.listings (id) on delete cascade,
  requester_id uuid not null references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  offered_price numeric not null check (offered_price > 0),
  proposed_location text not null,
  finalized_location text,
  message text,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled')),
  payment_method text
    check (payment_method is null or payment_method in ('upi', 'qr_upload', 'pay_at_location')),
  payment_upi_id text,
  payment_qr_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_booking_requests_requester on public.booking_requests (requester_id);
create index if not exists idx_booking_requests_owner on public.booking_requests (owner_id);
create index if not exists idx_booking_requests_item on public.booking_requests (item_id);
create index if not exists idx_booking_requests_status on public.booking_requests (status);

alter table public.booking_requests enable row level security;

drop policy if exists "Users can see booking requests where they are requester or owner" on public.booking_requests;
drop policy if exists "Requesters can create booking requests" on public.booking_requests;
drop policy if exists "Requester or owner can update booking request" on public.booking_requests;

create policy "Users can see booking requests where they are requester or owner"
  on public.booking_requests for select
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = owner_id);

create policy "Requesters can create booking requests"
  on public.booking_requests for insert
  to authenticated
  with check (auth.uid() = requester_id);

create policy "Requester or owner can update booking request"
  on public.booking_requests for update
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = owner_id)
  with check (auth.uid() = requester_id or auth.uid() = owner_id);

-- ====================================================================
-- 10. Notifications Table
-- ====================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  booking_id uuid references public.booking_requests (id) on delete cascade,
  type text not null
    check (type in ('booking_requested', 'booking_confirmed', 'booking_cancelled')),
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications (user_id);
create index if not exists idx_notifications_booking on public.notifications (booking_id);
create index if not exists idx_notifications_unread on public.notifications (user_id, is_read) where is_read = false;

alter table public.notifications enable row level security;

drop policy if exists "Users can see own notifications" on public.notifications;
drop policy if exists "System can insert notifications" on public.notifications;
drop policy if exists "Users can update own notifications" on public.notifications;

create policy "Users can see own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

create policy "System can insert notifications"
  on public.notifications for insert
  to authenticated
  with check (true);

create policy "Users can update own notifications"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Permissions
grant select, insert, update on public.booking_requests to authenticated;
grant select, insert, update on public.notifications to authenticated;

-- Realtime Publications
do $$
begin
  alter publication supabase_realtime add table public.booking_requests;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null;
end $$;
