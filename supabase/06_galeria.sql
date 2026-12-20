-- ============================================================
-- SEOSEP — Galería de fotos + ajustes de seguridad
-- Ejecutar UNA vez, DESPUÉS de 01 a 05
-- Supabase (proyecto seosep) → SQL Editor → New query → pegar todo → Run
--
--  • En el panel se pueden elegir fotos que ya están en el Storage
--    (bucket "contenido") para cualquier card.
--  • Carpeta "galeria/" (y fotos sueltas sin carpeta): las usa
--    cualquiera que tenga algún permiso de contenido.
--  • Carpetas loteos/, casas/, convenios/, novedades/: las usa quien
--    tenga el permiso de esa sección (como antes).
--  • Una foto que está en uso en alguna card no se puede borrar
--    desde la galería del panel.
-- ============================================================

-- ── 1. ¿Puede el usuario actual usar esta carpeta de fotos? ─
create or replace function public.puede_carpeta(p_carpeta text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_carpeta is null or p_carpeta = 'galeria' then
      public.tiene_permiso('contenido_novedades')
      or public.tiene_permiso('contenido_inmuebles')
      or public.tiene_permiso('contenido_convenios')
    when p_carpeta in ('loteos', 'casas', 'convenios', 'novedades') then
      public.tiene_permiso(public.permiso_seccion(p_carpeta))
    else false
  end;
$$;

revoke all on function public.puede_carpeta(text) from public, anon;
grant execute on function public.puede_carpeta(text) to authenticated;

-- ¿La foto no la usa ninguna card? (mira todas, aunque estén ocultas)
create or replace function public.foto_sin_uso(p_ruta text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.contenido_items c where p_ruta = any (c.fotos));
$$;

revoke all on function public.foto_sin_uso(text) from public, anon;
grant execute on function public.foto_sin_uso(text) to authenticated;

-- ── 2. Reglas del Storage (reemplazan las del 05) ───────────
drop policy if exists "panel ve fotos"     on storage.objects;
drop policy if exists "panel sube fotos"   on storage.objects;
drop policy if exists "panel cambia fotos" on storage.objects;
drop policy if exists "panel borra fotos"  on storage.objects;

create policy "panel ve fotos" on storage.objects
  for select to authenticated
  using (bucket_id = 'contenido' and public.puede_carpeta((storage.foldername(name))[1]));

create policy "panel sube fotos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'contenido' and public.puede_carpeta((storage.foldername(name))[1]));

create policy "panel cambia fotos" on storage.objects
  for update to authenticated
  using (bucket_id = 'contenido' and public.puede_carpeta((storage.foldername(name))[1]));

create policy "panel borra fotos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'contenido'
         and public.puede_carpeta((storage.foldername(name))[1])
         and public.foto_sin_uso(name));

-- ── 3. ¿Esta foto la usa alguna card? (para avisar en el panel) ─
create or replace function public.fotos_en_uso(p_rutas text[])
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct f), '{}')
    from public.contenido_items c, unnest(c.fotos) f
   where f = any (p_rutas)
     and (public.tiene_permiso('contenido_novedades')
          or public.tiene_permiso('contenido_inmuebles')
          or public.tiene_permiso('contenido_convenios'));
$$;

revoke all on function public.fotos_en_uso(text[]) from public, anon;
grant execute on function public.fotos_en_uso(text[]) to authenticated;

-- ── 4. Convenios: ahora pueden llevar un logo (1 foto) ──────
-- (no hace falta cambiar la tabla: usa la columna fotos)

-- ── 5. Ajustes de seguridad ─────────────────────────────────
-- Funciones auxiliares con search_path fijo (recomendación de Supabase)
alter function public.permiso_seccion(text)   set search_path = public;
alter function public.contenido_actualizado() set search_path = public;
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'tocar_actualizado') then
    execute 'alter function public.tocar_actualizado() set search_path = public';
  end if;
end $$;

