-- Storage-Policies (RLS-Audit 07.12.2026). NICHT als Migration einspielen:
-- Besitzer von storage.objects ist supabase_storage_admin, nicht postgres. Ein
-- ALTER POLICY über `supabase db query --linked` oder den SQL-Editor bricht mit
-- "must be owner of table objects" ab. Im Dashboard unter Storage → Policies die
-- drei Regeln bearbeiten (Ausdrücke unten übernehmen).
--
-- Befund (07.12.2026, als anon in BEGIN … ROLLBACK):
-- - "Allow public view 1sthiho_0" (anon, authenticated; USING true) macht ALLE Objekte
--   aller Buckets abfragbar und listbar, auch den privaten Bucket chat-audio
--   (3/3 Sprachnachrichten). Gedacht war die Regel offenbar nur für baby-size.
-- - "Public read baby profile images" (public; nur bucket_id) lässt anon alle Pfade in
--   baby-profile-images auflisten. Die Pfade enthalten user_id/baby_id. 3 echte
--   baby_ids waren so abrufbar, mit denen sich Lücke 1 aus 20270908000000 ausnutzen ließ.
-- - "Allow authenticated uploads 1sthiho_0" (WITH CHECK true): Jeder angemeldete
--   Nutzer darf in jeden Bucket hochladen (auch baby-size, chat-audio, fremde Ordner).
--   Avatare (avatars/), Community-Beiträge (posts/) und Meilenstein-Fotos (milestones/)
--   im Bucket community-images laufen heute NUR über diese Regel. Sie müssen erlaubt bleiben.
--
-- App-Verträglichkeit: Babyfotos und alle öffentlichen Buckets werden per
-- getPublicUrl gelesen (/object/public/… ohne RLS). chat-audio liest die App über
-- die Edge Function get-chat-audio-url (Service-Role). remove() auf eigene Babyfotos
-- braucht SELECT, das deckt die neue Leseregel ab (gleicher Ausdruck wie die Löschregel).

-- 1) Lesen ohne Einschränkung nur noch für baby-size
ALTER POLICY "Allow public view 1sthiho_0" ON storage.objects
  USING (bucket_id = 'baby-size');

-- 2) Babyfotos: Auflisten/Lesen über die API nur noch für Uploader und Baby-Mitglieder
ALTER POLICY "Public read baby profile images" ON storage.objects
  TO authenticated
  USING (
    bucket_id = 'baby-profile-images'
    AND (
      (owner_id = (SELECT auth.uid()::text) AND (storage.foldername(name))[1] = (SELECT auth.uid()::text))
      OR EXISTS (SELECT 1 FROM public.baby_members member
                  WHERE member.user_id = (SELECT auth.uid())
                    AND member.baby_id::text = (storage.foldername(objects.name))[2])
    )
  );

-- 3) Hochladen nur noch dorthin, wo die App ohne eigene Regel hochlädt
ALTER POLICY "Allow authenticated uploads 1sthiho_0" ON storage.objects
  WITH CHECK (
    bucket_id = 'community-images'
    AND (storage.foldername(name))[1] = ANY (ARRAY['avatars', 'posts', 'milestones'])
  );

-- Rückweg (Live-Stand 07.12.2026):
-- ALTER POLICY "Allow public view 1sthiho_0" ON storage.objects USING (true);
-- ALTER POLICY "Public read baby profile images" ON storage.objects TO public
--   USING (bucket_id = 'baby-profile-images');
-- ALTER POLICY "Allow authenticated uploads 1sthiho_0" ON storage.objects WITH CHECK (true);
--
-- Nachprüfung (als anon, darf nur baby-size > 0 zeigen):
-- begin; set local role anon; set local request.jwt.claims = '{"role":"anon"}';
-- select b, (select count(*) from storage.objects o where o.bucket_id = b)
--   from unnest(array['baby-profile-images','baby-size','chat-audio','community-images',
--                     'group-event-images','public-images','recipe-images']) b;
-- rollback;
-- Erwartung: baby-size 43, community-images/group-event-images/public-images/recipe-images
-- weiter > 0 (eigene Public-read-Regeln, Inhalte ohnehin öffentlich), chat-audio 0,
-- baby-profile-images 0.
