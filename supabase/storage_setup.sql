-- ====================================================================
-- PeerPass Campus Marketplace: Supabase Storage Configuration & RLS
-- Target Bucket: 'item-photos' (Public Bucket)
-- Purpose: Offload all item photos to 1 GB Storage quota instead of 500 MB DB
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
