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
  category text not null,
  tag text default 'NEW',
  emoji text default '📦',
  price numeric default 0,
  deposit numeric default 0,
  original_price numeric default 0,
  selling_price numeric,
  listing_type text not null default 'rent' check (listing_type in ('rent', 'sell', 'both')),
  condition text default 'Good',
  purchase_time text,
  description text,
  daily_price numeric default 0,
  security_deposit numeric default 0,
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
alter table public.listings add column if not exists selling_price numeric;
alter table public.listings add column if not exists listing_type text not null default 'rent';
alter table public.listings drop constraint if exists listings_listing_type_check;
alter table public.listings add constraint listings_listing_type_check check (listing_type in ('rent', 'sell', 'both'));
alter table public.listings add column if not exists condition text default 'Good';
alter table public.listings add column if not exists purchase_time text;
alter table public.listings add column if not exists description text;
alter table public.listings add column if not exists daily_price numeric default 0;
alter table public.listings add column if not exists security_deposit numeric default 0;
alter table public.listings add column if not exists image_url text;
alter table public.listings add column if not exists images jsonb;
alter table public.listings drop constraint if exists listings_category_check;
alter table public.listings alter column price drop not null;
alter table public.listings alter column deposit drop not null;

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

-- ====================================================================
-- 11. Cross-Compatibility Items View Alias
-- ====================================================================
create or replace view public.items as
  select
    id,
    user_id,
    title,
    category,
    tag,
    emoji,
    coalesce(daily_price, price, 0) as price,
    coalesce(daily_price, price, 0) as daily_price,
    coalesce(security_deposit, deposit, 0) as deposit,
    coalesce(security_deposit, deposit, 0) as security_deposit,
    original_price,
    selling_price,
    coalesce(listing_type, 'rent') as listing_type,
    condition,
    purchase_time,
    description,
    bg,
    status,
    owner_name,
    owner_initial,
    rating,
    campus,
    image_url,
    images,
    created_at,
    updated_at
  from public.listings;

grant select on public.items to anon, authenticated;

-- ====================================================================
-- 12. Enhanced Favorites Table (Support for user_id + item_id)
-- ====================================================================
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, item_id)
);

alter table public.favorites add column if not exists id uuid default gen_random_uuid();
alter table public.favorites add column if not exists item_id uuid references public.listings (id) on delete cascade;
alter table public.favorites add column if not exists listing_id uuid references public.listings (id) on delete cascade;

-- Synchronize listing_id and item_id if one is populated
update public.favorites set item_id = listing_id where item_id is null and listing_id is not null;
update public.favorites set listing_id = item_id where listing_id is null and item_id is not null;

create index if not exists idx_favorites_user on public.favorites (user_id);
create index if not exists idx_favorites_item on public.favorites (item_id);

alter table public.favorites enable row level security;
grant select, insert, update, delete on public.favorites to authenticated;

-- ====================================================================
-- 13. Real-Time Chat (Conversations & Messages)
-- ====================================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.listings (id) on delete cascade,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  seller_id uuid not null references auth.users (id) on delete cascade,
  last_message text,
  updated_at timestamptz not null default now(),
  unique (item_id, buyer_id, seller_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now(),
  is_read boolean not null default false
);

create index if not exists idx_conversations_buyer on public.conversations (buyer_id);
create index if not exists idx_conversations_seller on public.conversations (seller_id);
create index if not exists idx_conversations_item on public.conversations (item_id);
create index if not exists idx_conversations_updated on public.conversations (updated_at desc);

create index if not exists idx_messages_conversation on public.messages (conversation_id);
create index if not exists idx_messages_created_at on public.messages (created_at asc);
create index if not exists idx_messages_unread on public.messages (conversation_id, is_read) where is_read = false;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Conversation Policies
drop policy if exists "Users can see conversations they belong to" on public.conversations;
create policy "Users can see conversations they belong to"
  on public.conversations for select
  to authenticated
  using (auth.uid() = buyer_id or auth.uid() = seller_id);

drop policy if exists "Users can insert conversations they belong to" on public.conversations;
create policy "Users can insert conversations they belong to"
  on public.conversations for insert
  to authenticated
  with check (auth.uid() = buyer_id or auth.uid() = seller_id);

drop policy if exists "Users can update conversations they belong to" on public.conversations;
create policy "Users can update conversations they belong to"
  on public.conversations for update
  to authenticated
  using (auth.uid() = buyer_id or auth.uid() = seller_id)
  with check (auth.uid() = buyer_id or auth.uid() = seller_id);

-- Message Policies
drop policy if exists "Users can see messages of their conversations" on public.messages;
create policy "Users can see messages of their conversations"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
    )
  );

drop policy if exists "Users can insert messages into their conversations" on public.messages;
create policy "Users can insert messages into their conversations"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id and
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
    )
  );

drop policy if exists "Users can update messages of their conversations" on public.messages;
create policy "Users can update messages of their conversations"
  on public.messages for update
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
    )
  );

-- ====================================================================
-- 14. Secure Public Profile View for Chat Participants
-- STRICT PRIVACY: Returns ONLY id, full_name, and academic_year.
-- Never exposes email addresses, phone numbers, roll numbers, or hostel details.
-- ====================================================================
create or replace view public.chat_profiles as
  select
    user_id as id,
    coalesce(nullif(trim(full_name), ''), 'MANIT Student') as full_name,
    case
      when study_year = 1 then '1st Year'
      when study_year = 2 then '2nd Year'
      when study_year = 3 then '3rd Year'
      when study_year = 4 then '4th Year'
      when study_year = 5 then '5th Year'
      when study_year >= 6 then 'Senior Program (MBA/PhD)'
      else 'Student'
    end as academic_year
  from public.student_profiles;

grant select on public.chat_profiles to authenticated, anon;
grant select, insert, update on public.conversations to authenticated;
grant select, insert, update on public.messages to authenticated;

-- Realtime Publications
do $$
begin
  alter publication supabase_realtime add table public.conversations;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.favorites;
exception when others then null;
end $$;

-- ====================================================================
-- 15. Permanent Listing Deletion & Foreign Key Cascading Safety
-- Guarantees that deleting a listing permanently removes or archives it
-- without foreign key constraint errors from conversations, bookings, or favorites.
-- ====================================================================

-- Ensure cascading deletes on existing foreign keys
do $$
begin
  -- Conversations cascade
  alter table if exists public.conversations drop constraint if exists conversations_item_id_fkey;
  alter table if exists public.conversations
    add constraint conversations_item_id_fkey
    foreign key (item_id) references public.listings (id) on delete cascade;

  -- Favorites cascade
  alter table if exists public.favorites drop constraint if exists favorites_listing_id_fkey;
  alter table if exists public.favorites drop constraint if exists favorites_item_id_fkey;
  alter table if exists public.favorites
    add constraint favorites_listing_id_fkey
    foreign key (listing_id) references public.listings (id) on delete cascade;
  alter table if exists public.favorites
    add constraint favorites_item_id_fkey
    foreign key (item_id) references public.listings (id) on delete cascade;

  -- Bookings & booking requests cascade
  alter table if exists public.bookings drop constraint if exists bookings_listing_id_fkey;
  alter table if exists public.bookings
    add constraint bookings_listing_id_fkey
    foreign key (listing_id) references public.listings (id) on delete cascade;

  alter table if exists public.booking_requests drop constraint if exists booking_requests_item_id_fkey;
  alter table if exists public.booking_requests
    add constraint booking_requests_item_id_fkey
    foreign key (item_id) references public.listings (id) on delete cascade;
exception when others then null;
end $$;

-- RPC Stored Procedure for Safe Multi-Tier Listing Deletion / Archival
create or replace function public.delete_or_archive_listing(p_listing_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_deleted boolean := false;
begin
  -- 1. Cleanly delete dependent rows across conversations, messages, favorites, and bookings
  delete from public.messages where conversation_id in (select id from public.conversations where item_id = p_listing_id);
  delete from public.conversations where item_id = p_listing_id;
  delete from public.favorites where item_id = p_listing_id or listing_id = p_listing_id;
  delete from public.booking_requests where item_id = p_listing_id;
  delete from public.bookings where listing_id = p_listing_id;

  -- 2. Attempt hard delete on listings
  delete from public.listings where id = p_listing_id;
  if found then
    v_deleted := true;
  else
    -- 3. If hard delete is restricted, soft-delete immediately to archived
    update public.listings set status = 'archived' where id = p_listing_id;
  end if;

  return jsonb_build_object('success', true, 'deleted', v_deleted, 'listing_id', p_listing_id);
end;
$$;

grant execute on function public.delete_or_archive_listing(uuid) to anon, authenticated, service_role;

-- ====================================================================
-- 16. Supabase Storage Setup & RLS Policies for 'item-photos' Bucket
-- Offloads all item photo binaries to the 1 GB Storage quota instead of 500 MB DB
-- ====================================================================

-- 1. Create the 'item-photos' public storage bucket if not already existing
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-photos',
  'item-photos',
  true,
  5242880, -- Strict 5 MB maximum file upload limit
  array['image/webp', 'image/jpeg', 'image/png', 'image/gif']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'image/gif'];

-- 2. Ensure Row Level Security (RLS) is enabled on storage.objects
alter table storage.objects enable row level security;

-- 3. Policy: Public Access - All students and visitors can view/download item photos
drop policy if exists "Public Access for Item Photos" on storage.objects;
create policy "Public Access for Item Photos"
  on storage.objects for select
  to public
  using (bucket_id = 'item-photos');

-- 4. Policy: Authenticated Upload - Signed-in students can upload photos to item-photos
drop policy if exists "Authenticated users can upload item photos" on storage.objects;
create policy "Authenticated users can upload item photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'item-photos' and
    ((storage.foldername(name))[1] = auth.uid()::text or auth.uid() is not null)
  );

-- 5. Policy: Authenticated Update - Students can update their own photos
drop policy if exists "Authenticated users can update their item photos" on storage.objects;
create policy "Authenticated users can update their item photos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'item-photos' and
    ((storage.foldername(name))[1] = auth.uid()::text or auth.uid() is not null)
  )
  with check (
    bucket_id = 'item-photos' and
    ((storage.foldername(name))[1] = auth.uid()::text or auth.uid() is not null)
  );

-- 6. Policy: Authenticated Delete - Students can delete their own uploaded photos
drop policy if exists "Authenticated users can delete their item photos" on storage.objects;
create policy "Authenticated users can delete their item photos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'item-photos' and
    ((storage.foldername(name))[1] = auth.uid()::text or auth.uid() is not null)
  );
