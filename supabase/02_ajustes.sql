-- ============================================================
-- SEOSEP — Ajustes a la credencial digital
-- Ejecutar UNA vez, DESPUÉS de 01_credenciales.sql
-- Supabase → SQL Editor → New query → pegar todo → Run
--
-- Cambios:
--  • Apellido y Nombre por separado (como el padrón del gremio)
--  • Sin legajo ni sede
--  • El afiliado se identifica con DNI + apellido + nombre
--  • La credencial vale 1 hora
--  • N° de socio: usa el del Excel si viene; si no, lo genera solo
-- ============================================================

create extension if not exists unaccent with schema extensions;

-- ── 1. Normalizar texto: minúsculas, sin tildes, sin puntos ──
create or replace function public.normalizar(t text)
returns text language sql stable set search_path = public, extensions as $$
  select trim(regexp_replace(
           regexp_replace(lower(extensions.unaccent(coalesce(t, ''))), '[^a-z0-9 ]', ' ', 'g'),
           '\s+', ' ', 'g'));
$$;

-- ── 2. Padrón: apellido y nombre separados, sin legajo ni sede ─
alter table public.afiliados add column if not exists apellido text not null default '';
alter table public.afiliados alter column apellido drop default;
alter table public.afiliados drop column if exists legajo;
alter table public.afiliados drop column if exists sede;

-- ── 3. N° de socio: del Excel si viene, automático si no ────
alter table public.afiliados alter column nro_socio drop identity if exists;
create sequence if not exists public.afiliados_nro_socio_seq;
select setval('public.afiliados_nro_socio_seq',
              coalesce((select max(nro_socio) from public.afiliados), 0) + 1, false);

create or replace function public.asignar_nro_socio()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.nro_socio is null then
    new.nro_socio := nextval('public.afiliados_nro_socio_seq');
  elsif new.nro_socio >= (select last_value from public.afiliados_nro_socio_seq) then
    -- vino un número del Excel: la numeración automática sigue desde ahí
    perform setval('public.afiliados_nro_socio_seq', new.nro_socio, true);
  end if;
  return new;
end $$;

drop trigger if exists afiliados_nro_socio on public.afiliados;
create trigger afiliados_nro_socio
  before insert on public.afiliados
  for each row execute function public.asignar_nro_socio();

-- ── 4. Generar credencial: DNI + apellido + nombre, vale 1 hora ─
drop function if exists public.generar_credencial(text, text);
drop function if exists public.generar_credencial(text, text, text);

create function public.generar_credencial(p_dni text, p_apellido text, p_nombre text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_dni  text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_ap   text := public.normalizar(p_apellido);
  v_nom  text := split_part(public.normalizar(p_nombre), ' ', 1);
  v_af   public.afiliados%rowtype;
  v_cred public.credenciales%rowtype;
begin
  if v_dni = '' or length(v_ap) < 2 or length(v_nom) < 2 then
    return json_build_object('ok', false, 'error', 'datos_incompletos');
  end if;

  -- Máximo 5 intentos fallidos por DNI cada 15 minutos
  if (select count(*) from public.intentos
       where dni = v_dni and creado > now() - interval '15 minutes') >= 5 then
    return json_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;

  -- Apellido: completo o el primero si es compuesto. Nombre: el primero.
  select * into v_af from public.afiliados a
   where a.dni = v_dni
     and (public.normalizar(a.apellido) = v_ap
          or split_part(public.normalizar(a.apellido), ' ', 1) = split_part(v_ap, ' ', 1))
     and split_part(public.normalizar(a.nombre), ' ', 1) = v_nom;

  if not found then
    insert into public.intentos (dni) values (v_dni);
    return json_build_object('ok', false, 'error', 'no_coincide');
  end if;

  if not v_af.activo then
    return json_build_object('ok', false, 'error', 'inactivo');
  end if;

  insert into public.credenciales (afiliado_id, vence)
  values (v_af.id, now() + interval '1 hour')
  returning * into v_cred;

  return json_build_object(
    'ok',         true,
    'credencial', v_cred.id,
    'apellido',   v_af.apellido,
    'nombre',     v_af.nombre,
    'dni',        v_af.dni,
    'nro_socio',  lpad(v_af.nro_socio::text, 5, '0'),
    'emitida',    v_cred.emitida,
    'vence',      v_cred.vence
  );
end $$;

-- ── 5. Validar credencial (comercio): sin sede, con apellido ──
create or replace function public.validar_credencial(p_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select coalesce(
    (select json_build_object(
        'ok',         true,
        'apellido',   a.apellido,
        'nombre',     a.nombre,
        'dni',        '****' || right(a.dni, 3),
        'nro_socio',  lpad(a.nro_socio::text, 5, '0'),
        'activo',     a.activo,
        'vigente',    c.vence > now(),
        'emitida',    c.emitida,
        'vence',      c.vence,
        'consultado', now())
       from public.credenciales c
       join public.afiliados a on a.id = c.afiliado_id
      where c.id = p_id),
    json_build_object('ok', false));
$$;

-- ── 6. Permisos ──────────────────────────────────────────────
revoke all on function public.generar_credencial(text, text, text) from public;
grant execute on function public.generar_credencial(text, text, text) to anon, authenticated;
revoke all on function public.validar_credencial(uuid) from public;
grant execute on function public.validar_credencial(uuid) to anon, authenticated;

-- ── 7. Limpiar los intentos de prueba ───────────────────────
delete from public.intentos;
