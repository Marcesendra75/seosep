-- ============================================================
-- SEOSEP — Permisos por rol (el superadmin decide qué hace el admin)
-- Ejecutar UNA vez, DESPUÉS de 01, 02 y 03
-- Supabase → SQL Editor → New query → pegar todo → Run
--
--  • El superadmin tiene siempre todos los permisos.
--  • El admin tiene los que el superadmin le tilde en el panel.
--  • "Gestionar usuarios y permisos" es solo del superadmin.
-- ============================================================

-- ── 1. Catálogo de permisos y permisos del rol admin ────────
create table if not exists public.permisos_rol (
  rol        text not null default 'admin' check (rol = 'admin'),
  permiso    text not null check (permiso in (
               'padron_ver', 'padron_editar', 'padron_alta_baja', 'padron_importar', 'padron_borrar',
               'contenido_novedades', 'contenido_inmuebles', 'contenido_convenios',
               'diseno_secciones', 'diseno_proximamente',
               'estadisticas_ver')),
  habilitado boolean not null default false,
  primary key (rol, permiso)
);

-- Valores iniciales (los de la propuesta). Si ya existen, no se tocan.
insert into public.permisos_rol (rol, permiso, habilitado) values
  ('admin', 'padron_ver',          true),
  ('admin', 'padron_editar',       true),
  ('admin', 'padron_alta_baja',    true),
  ('admin', 'padron_importar',     true),
  ('admin', 'padron_borrar',       false),
  ('admin', 'contenido_novedades', true),
  ('admin', 'contenido_inmuebles', true),
  ('admin', 'contenido_convenios', true),
  ('admin', 'diseno_secciones',    false),
  ('admin', 'diseno_proximamente', false),
  ('admin', 'estadisticas_ver',    true)
on conflict (rol, permiso) do nothing;

alter table public.permisos_rol enable row level security;
-- Sin políticas: se lee y se cambia solo a través de las funciones de abajo.

-- ── 2. ¿El usuario actual tiene este permiso? ───────────────
create or replace function public.tiene_permiso(p_permiso text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.admins where user_id = auth.uid() and rol = 'superadmin') then true
    else exists (
      select 1 from public.admins a
      join public.permisos_rol p on p.rol = a.rol
     where a.user_id = auth.uid() and p.permiso = p_permiso and p.habilitado)
  end;
$$;

-- ── 3. Padrón: cada acción pide su permiso ──────────────────
drop policy if exists "admins ven afiliados"       on public.afiliados;
drop policy if exists "admins cargan afiliados"    on public.afiliados;
drop policy if exists "admins editan afiliados"    on public.afiliados;
drop policy if exists "superadmin borra afiliados" on public.afiliados;
drop policy if exists "ver padron"                 on public.afiliados;
drop policy if exists "cargar afiliados"           on public.afiliados;
drop policy if exists "editar afiliados"           on public.afiliados;
drop policy if exists "borrar afiliados"           on public.afiliados;

create policy "ver padron" on public.afiliados
  for select to authenticated using (public.tiene_permiso('padron_ver'));
create policy "cargar afiliados" on public.afiliados
  for insert to authenticated with check (public.tiene_permiso('padron_editar'));
create policy "editar afiliados" on public.afiliados
  for update to authenticated
  using (public.tiene_permiso('padron_editar') or public.tiene_permiso('padron_alta_baja'))
  with check (public.tiene_permiso('padron_editar') or public.tiene_permiso('padron_alta_baja'));
create policy "borrar afiliados" on public.afiliados
  for delete to authenticated using (public.tiene_permiso('padron_borrar'));

-- Dar de alta/baja y editar datos son permisos distintos:
-- este control revisa qué columnas cambian en cada edición.
create or replace function public.controlar_edicion_afiliado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Desde el SQL Editor (sin usuario) o durante una importación, no se controla acá
  if auth.uid() is null or current_setting('seosep.importando', true) = '1' then
    return new;
  end if;
  if new.activo is distinct from old.activo and not public.tiene_permiso('padron_alta_baja') then
    raise exception 'sin_permiso_alta_baja';
  end if;
  if (new.apellido, new.nombre, new.dni, new.nro_socio)
       is distinct from (old.apellido, old.nombre, old.dni, old.nro_socio)
     and not public.tiene_permiso('padron_editar') then
    raise exception 'sin_permiso_editar';
  end if;
  return new;
end $$;

drop trigger if exists afiliados_control_edicion on public.afiliados;
create trigger afiliados_control_edicion
  before update on public.afiliados
  for each row execute function public.controlar_edicion_afiliado();

-- ── 4. Importar y estadísticas, según permiso ───────────────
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
  if not public.tiene_permiso('padron_importar') then
    return json_build_object('ok', false, 'error', 'sin_permiso');
  end if;
  perform set_config('seosep.importando', '1', true);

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

  perform set_config('seosep.importando', '0', true);
  return json_build_object(
    'ok', true, 'nuevos', n_nuevos, 'actualizados', n_act,
    'sin_cambios', n_igual, 'bajas', n_bajas, 'errores', v_err);
end $$;

create or replace function public.estadisticas()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tiene_permiso('estadisticas_ver') then
    return json_build_object('ok', false, 'error', 'sin_permiso');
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

-- ── 5. Funciones para el panel ──────────────────────────────
-- Permisos del usuario que inició sesión (para mostrar u ocultar botones)
create or replace function public.mis_permisos()
returns json language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.admins where user_id = auth.uid() and rol = 'superadmin') then
      (select json_agg(permiso order by permiso) from public.permisos_rol where rol = 'admin')
    else coalesce(
      (select json_agg(p.permiso order by p.permiso)
         from public.admins a join public.permisos_rol p on p.rol = a.rol
        where a.user_id = auth.uid() and p.habilitado),
      '[]'::json)
  end;
$$;

-- Tabla de tildes (solo superadmin)
create or replace function public.listar_permisos()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_superadmin() then
    return json_build_object('ok', false, 'error', 'solo_superadmin');
  end if;
  return json_build_object('ok', true, 'admin',
    (select json_object_agg(permiso, habilitado) from public.permisos_rol where rol = 'admin'));
end $$;

-- p_permisos: { "padron_borrar": true, "diseno_secciones": false, ... }
create or replace function public.guardar_permisos(p_permisos jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare
  k text;
  v jsonb;
begin
  if not public.es_superadmin() then
    return json_build_object('ok', false, 'error', 'solo_superadmin');
  end if;
  for k, v in select key, value from jsonb_each(coalesce(p_permisos, '{}'::jsonb)) loop
    update public.permisos_rol set habilitado = (v = 'true'::jsonb)
     where rol = 'admin' and permiso = k;
  end loop;
  return json_build_object('ok', true);
end $$;

-- ── 6. Permisos de las funciones ────────────────────────────
revoke all on function public.tiene_permiso(text)                 from public, anon;
revoke all on function public.mis_permisos()                      from public, anon;
revoke all on function public.listar_permisos()                   from public, anon;
revoke all on function public.guardar_permisos(jsonb)             from public, anon;
revoke all on function public.importar_afiliados(jsonb, boolean)  from public, anon;
revoke all on function public.estadisticas()                      from public, anon;
grant execute on function public.tiene_permiso(text)              to authenticated;
grant execute on function public.mis_permisos()                   to authenticated;
grant execute on function public.listar_permisos()                to authenticated;
grant execute on function public.guardar_permisos(jsonb)          to authenticated;
grant execute on function public.importar_afiliados(jsonb, boolean) to authenticated;
grant execute on function public.estadisticas()                   to authenticated;
