-- ============================================================
-- SEOSEP — Roles del panel e importación del padrón
-- Ejecutar UNA vez, DESPUÉS de 01_credenciales.sql y 02_ajustes.sql
-- Supabase → SQL Editor → New query → pegar todo → Run
--
--  • admin (personal del gremio): importar Excel, cargar, editar,
--    dar de alta/baja, ver estadísticas
--  • superadmin: todo lo anterior + gestionar usuarios del panel
--    + borrar afiliados definitivamente
-- ============================================================

-- ── 1. Rol de cada usuario del panel ────────────────────────
alter table public.admins add column if not exists rol text not null default 'admin';
alter table public.admins drop constraint if exists admins_rol_check;
alter table public.admins add constraint admins_rol_check check (rol in ('admin', 'superadmin'));

create or replace function public.es_superadmin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and rol = 'superadmin');
$$;

create or replace function public.mi_rol()
returns text language sql stable security definer set search_path = public as $$
  select rol from public.admins where user_id = auth.uid();
$$;

-- ── 2. Permisos sobre el padrón ─────────────────────────────
drop policy if exists "admins gestionan afiliados" on public.afiliados;
drop policy if exists "admins ven afiliados"       on public.afiliados;
drop policy if exists "admins cargan afiliados"    on public.afiliados;
drop policy if exists "admins editan afiliados"    on public.afiliados;
drop policy if exists "superadmin borra afiliados" on public.afiliados;

create policy "admins ven afiliados" on public.afiliados
  for select to authenticated using (public.es_admin());
create policy "admins cargan afiliados" on public.afiliados
  for insert to authenticated with check (public.es_admin());
create policy "admins editan afiliados" on public.afiliados
  for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "superadmin borra afiliados" on public.afiliados
  for delete to authenticated using (public.es_superadmin());

-- ── 3. Usuarios del panel (solo superadmin) ─────────────────
-- Los usuarios se crean en Supabase → Authentication → Users.
-- Desde el panel el superadmin les da (o quita) acceso y rol.
drop function if exists public.listar_admins();
create function public.listar_admins()
returns table (email text, rol text, es_vos boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_superadmin() then
    raise exception 'solo_superadmin';
  end if;
  return query
    select u.email::text, a.rol, a.user_id = auth.uid()
      from public.admins a
      join auth.users u on u.id = a.user_id
     order by a.rol desc, u.email;
end $$;

create or replace function public.agregar_admin(p_email text, p_rol text default 'admin')
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not public.es_superadmin() then
    return json_build_object('ok', false, 'error', 'solo_superadmin');
  end if;
  if p_rol not in ('admin', 'superadmin') then
    return json_build_object('ok', false, 'error', 'rol_invalido');
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    return json_build_object('ok', false, 'error', 'usuario_no_existe');
  end if;
  if v_user = auth.uid() then
    return json_build_object('ok', false, 'error', 'no_podes_cambiarte');
  end if;
  insert into public.admins (user_id, rol) values (v_user, p_rol)
  on conflict (user_id) do update set rol = excluded.rol;
  return json_build_object('ok', true);
end $$;

create or replace function public.quitar_admin(p_email text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not public.es_superadmin() then
    return json_build_object('ok', false, 'error', 'solo_superadmin');
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    return json_build_object('ok', false, 'error', 'usuario_no_existe');
  end if;
  if v_user = auth.uid() then
    return json_build_object('ok', false, 'error', 'no_podes_quitarte');
  end if;
  delete from public.admins where user_id = v_user;
  return json_build_object('ok', true);
end $$;

-- ── 4. Importar el padrón desde el Excel ────────────────────
-- p_filas: [{ "fila": 2, "dni": "...", "apellido": "...", "nombre": "...", "nro_socio": "..." }]
--  • DNI nuevo  → se da de alta (con el N° del Excel o uno automático)
--  • DNI que ya existe → se actualizan apellido, nombre y N° si vino
--  • p_padron_completo = true → el Excel es el padrón entero:
--    los que están quedan activos y los que no están se dan de baja
create or replace function public.importar_afiliados(p_filas jsonb, p_padron_completo boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare
  f        jsonb;
  v_n      int := 0;
  v_fila   int;
  v_dni    text;
  v_ap     text;
  v_nom    text;
  v_nro    int;
  v_id     uuid;
  v_dnis   text[] := '{}';
  n_nuevos int := 0;
  n_act    int := 0;
  n_igual  int := 0;
  n_bajas  int := 0;
  v_err    jsonb := '[]'::jsonb;
begin
  if not public.es_admin() then
    return json_build_object('ok', false, 'error', 'solo_admin');
  end if;

  for f in select value from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
    v_n    := v_n + 1;
    v_fila := coalesce(nullif(f->>'fila', '')::int, v_n);
    v_dni  := regexp_replace(coalesce(f->>'dni', ''), '[^0-9]', '', 'g');
    v_ap   := trim(regexp_replace(coalesce(f->>'apellido', ''), '\s+', ' ', 'g'));
    v_nom  := trim(regexp_replace(coalesce(f->>'nombre', ''), '\s+', ' ', 'g'));
    v_nro  := nullif(regexp_replace(coalesce(f->>'nro_socio', ''), '[^0-9]', '', 'g'), '')::int;

    if v_dni !~ '^[0-9]{7,9}$' or v_ap = '' or v_nom = '' then
      v_err := v_err || jsonb_build_object('fila', v_fila, 'dni', v_dni, 'error', 'datos_incompletos');
      continue;
    end if;

    v_dnis := v_dnis || v_dni;
    select id into v_id from public.afiliados where dni = v_dni;

    begin
      if v_id is null then
        insert into public.afiliados (dni, apellido, nombre, nro_socio)
        values (v_dni, v_ap, v_nom, v_nro);
        n_nuevos := n_nuevos + 1;
      else
        update public.afiliados
           set apellido  = v_ap,
               nombre    = v_nom,
               nro_socio = coalesce(v_nro, nro_socio),
               activo    = case when p_padron_completo then true else activo end
         where id = v_id
           and (apellido, nombre, nro_socio, activo) is distinct from
               (v_ap, v_nom, coalesce(v_nro, nro_socio),
                case when p_padron_completo then true else activo end);
        if found then n_act := n_act + 1; else n_igual := n_igual + 1; end if;
      end if;
    exception when unique_violation then
      v_err := v_err || jsonb_build_object('fila', v_fila, 'dni', v_dni, 'error', 'nro_socio_repetido');
    end;
  end loop;

  if p_padron_completo and array_length(v_dnis, 1) > 0 then
    update public.afiliados set activo = false
     where activo and not (dni = any (v_dnis));
    get diagnostics n_bajas = row_count;
  end if;

  return json_build_object(
    'ok', true, 'nuevos', n_nuevos, 'actualizados', n_act,
    'sin_cambios', n_igual, 'bajas', n_bajas, 'errores', v_err);
end $$;

-- ── 5. Estadísticas para el panel ───────────────────────────
create or replace function public.estadisticas()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then
    return json_build_object('ok', false, 'error', 'solo_admin');
  end if;
  return json_build_object(
    'ok',               true,
    'total',            (select count(*) from public.afiliados),
    'activos',          (select count(*) from public.afiliados where activo),
    'inactivos',        (select count(*) from public.afiliados where not activo),
    'credenciales_hoy', (select count(*) from public.credenciales
                          where emitida >= date_trunc('day', now() at time zone 'America/Argentina/Mendoza')
                                           at time zone 'America/Argentina/Mendoza'),
    'credenciales_7d',  (select count(*) from public.credenciales where emitida > now() - interval '7 days'),
    'credenciales_total', (select count(*) from public.credenciales));
end $$;

-- ── 6. Permisos de las funciones ────────────────────────────
revoke all on function public.es_superadmin()                       from public, anon;
revoke all on function public.mi_rol()                              from public, anon;
revoke all on function public.listar_admins()                       from public, anon;
revoke all on function public.agregar_admin(text, text)             from public, anon;
revoke all on function public.quitar_admin(text)                    from public, anon;
revoke all on function public.importar_afiliados(jsonb, boolean)    from public, anon;
revoke all on function public.estadisticas()                        from public, anon;
grant execute on function public.es_superadmin()                    to authenticated;
grant execute on function public.mi_rol()                           to authenticated;
grant execute on function public.listar_admins()                    to authenticated;
grant execute on function public.agregar_admin(text, text)          to authenticated;
grant execute on function public.quitar_admin(text)                 to authenticated;
grant execute on function public.importar_afiliados(jsonb, boolean) to authenticated;
grant execute on function public.estadisticas()                     to authenticated;

-- ============================================================
-- PASO FINAL — hacerte superadmin (después de crear tu usuario en
-- Authentication → Users). Cambiá el mail, sacá los "--" y ejecutá
-- estas 3 líneas solas:
-- ============================================================
-- insert into public.admins (user_id, rol)
-- select id, 'superadmin' from auth.users where lower(email) = lower('TU-MAIL@ejemplo.com')
-- on conflict (user_id) do update set rol = 'superadmin';
