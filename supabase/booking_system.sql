-- ====================================================================
-- PeerPass: Booking Requests & Notifications Schema Migration
-- Extends the existing schema with negotiation, approval, and
-- notification tables for the item booking workflow.
-- ====================================================================

-- 1. Booking Requests Table (replaces simple bookings for full workflow)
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

-- Indexes for fast lookups
create index if not exists idx_booking_requests_requester on public.booking_requests (requester_id);
create index if not exists idx_booking_requests_owner on public.booking_requests (owner_id);
create index if not exists idx_booking_requests_item on public.booking_requests (item_id);
create index if not exists idx_booking_requests_status on public.booking_requests (status);

-- Row Level Security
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

-- 2. Notifications Table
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

-- 3. Grant Permissions
grant select, insert, update on public.booking_requests to authenticated;
grant select, insert, update on public.notifications to authenticated;

-- 4. Enable Realtime for booking_requests and notifications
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
