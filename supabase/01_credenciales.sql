-- ============================================================
-- SEOSEP — Credencial digital (Supabase)
-- Ejecutar UNA vez en: Supabase → SQL Editor → New query → Run
-- ============================================================

create extension if not exists pgcrypto;

-- ── 1. Padrón de afiliados ──────────────────────────────────
-- nro_socio se asigna solo: 1, 2, 3... (se muestra como 00001)
create table if not exists public.afiliados (
  id          uuid primary key default gen_random_uuid(),
  nro_socio   integer generated always as identity unique,
  nombre      text not null,
  dni         text not null unique check (dni ~ '^[0-9]{7,9}$'),
  legajo      text not null,
  sede        text,
  activo      boolean not null default true,
  fecha_alta  date not null default current_date,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);

create or replace function public.tocar_actualizado()
returns trigger language plpgsql as $$
begin
  new.actualizado := now();
  return new;
end $$;

drop trigger if exists afiliados_actualizado on public.afiliados;
create trigger afiliados_actualizado
  before update on public.afiliados
  for each row execute function public.tocar_actualizado();

-- ── 2. Credenciales emitidas (válidas 24 hs) ────────────────
create table if not exists public.credenciales (
  id          uuid primary key default gen_random_uuid(),
  afiliado_id uuid not null references public.afiliados(id) on delete cascade,
  emitida     timestamptz not null default now(),
  vence       timestamptz not null
);
create index if not exists credenciales_afiliado_idx on public.credenciales (afiliado_id);

-- ── 3. Intentos fallidos (freno contra adivinar legajos) ────
create table if not exists public.intentos (
  id     bigint generated always as identity primary key,
  dni    text not null,
  creado timestamptz not null default now()
);
create index if not exists intentos_dni_idx on public.intentos (dni, creado);

-- ── 4. Usuarios administradores del panel del gremio ────────
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ── 5. Seguridad: nadie lee las tablas salvo los admins ─────
alter table public.afiliados    enable row level security;
alter table public.credenciales enable row level security;
alter table public.intentos     enable row level security;
alter table public.admins       enable row level security;

drop policy if exists "admins gestionan afiliados" on public.afiliados;
create policy "admins gestionan afiliados" on public.afiliados
  for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

drop policy if exists "admins ven credenciales" on public.credenciales;
create policy "admins ven credenciales" on public.credenciales
  for select to authenticated using (public.es_admin());

drop policy if exists "admin se ve a si mismo" on public.admins;
create policy "admin se ve a si mismo" on public.admins
  for select to authenticated using (user_id = auth.uid());
-- "intentos" no tiene políticas: nadie la lee desde el sitio.

-- ── 6. Generar credencial (lo usa el afiliado desde el sitio) ─
create or replace function public.generar_credencial(p_dni text, p_legajo text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_dni    text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_legajo text := ltrim(trim(coalesce(p_legajo, '')), '0');
  v_af     public.afiliados%rowtype;
  v_cred   public.credenciales%rowtype;
begin
  if v_dni = '' or v_legajo = '' then
    return json_build_object('ok', false, 'error', 'datos_incompletos');
  end if;

  -- Máximo 5 intentos fallidos por DNI cada 15 minutos
  if (select count(*) from public.intentos
       where dni = v_dni and creado > now() - interval '15 minutes') >= 5 then
    return json_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;

  select * into v_af from public.afiliados
   where dni = v_dni and ltrim(trim(legajo), '0') = v_legajo;

  if not found then
    insert into public.intentos (dni) values (v_dni);
    return json_build_object('ok', false, 'error', 'no_coincide');
  end if;

  if not v_af.activo then
    return json_build_object('ok', false, 'error', 'inactivo');
  end if;

  insert into public.credenciales (afiliado_id, vence)
  values (v_af.id, now() + interval '24 hours')
  returning * into v_cred;

  return json_build_object(
    'ok',         true,
    'credencial', v_cred.id,
    'nombre',     v_af.nombre,
    'dni',        v_af.dni,
    'nro_socio',  lpad(v_af.nro_socio::text, 5, '0'),
    'sede',       v_af.sede,
    'emitida',    v_cred.emitida,
    'vence',      v_cred.vence
  );
end $$;

-- ── 7. Validar credencial (lo usa el comercio al escanear el QR) ─
create or replace function public.validar_credencial(p_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select coalesce(
    (select json_build_object(
        'ok',         true,
        'nombre',     a.nombre,
        'dni',        '****' || right(a.dni, 3),
        'nro_socio',  lpad(a.nro_socio::text, 5, '0'),
        'sede',       a.sede,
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

-- ── 8. Permisos ──────────────────────────────────────────────
revoke all on function public.generar_credencial(text, text) from public;
revoke all on function public.validar_credencial(uuid)       from public;
grant execute on function public.generar_credencial(text, text) to anon, authenticated;
grant execute on function public.validar_credencial(uuid)       to anon, authenticated;
revoke execute on function public.es_admin() from anon;

-- ============================================================
-- PASO FINAL (después de crear tu usuario en Authentication):
-- reemplazá el mail y ejecutá esta línea sola para hacerlo admin
-- ============================================================
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'seosep.gremio@gmail.com';
