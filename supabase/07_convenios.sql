-- ============================================================
-- SEOSEP — Convenios con logo, varias fotos y convenio firmado
-- Ejecutar UNA vez, DESPUÉS de 01 a 06
-- Supabase (proyecto seosep) → SQL Editor → New query → pegar todo → Run
--
--  • Cada convenio guarda: logo (datos.logo), fotos del detalle
--    (columna fotos) y fotos del convenio firmado (datos.firmado).
--  • La galería del panel también protege el logo y el convenio
--    firmado: si una card los usa, no se pueden borrar.
-- ============================================================

-- ── 1. Pasar el logo que se cargó como foto única a su lugar ─
-- (hasta hoy, en convenios la única foto era el logo)
update public.contenido_items
   set datos = jsonb_set(coalesce(datos, '{}'::jsonb), '{logo}', to_jsonb(fotos[1])),
       fotos = '{}'
 where seccion = 'convenios'
   and coalesce(array_length(fotos, 1), 0) > 0
   and not (coalesce(datos, '{}'::jsonb) ? 'logo');

-- ── 2. Todas las fotos que usa una card (columna fotos + logo + firmado) ─
create or replace function public.fotos_de_card(c public.contenido_items)
returns text[] language sql immutable set search_path = public as $$
  select coalesce(c.fotos, '{}')
      || case when jsonb_typeof(c.datos -> 'logo') = 'string' then array[c.datos ->> 'logo'] else '{}'::text[] end
      || case when jsonb_typeof(c.datos -> 'firmado') = 'array'
              then array(select jsonb_array_elements_text(c.datos -> 'firmado')) else '{}'::text[] end;
$$;

create or replace function public.foto_sin_uso(p_ruta text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.contenido_items c where p_ruta = any (public.fotos_de_card(c)));
$$;

create or replace function public.fotos_en_uso(p_rutas text[])
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct f), '{}')
    from public.contenido_items c, unnest(public.fotos_de_card(c)) f
   where f = any (p_rutas)
     and (public.tiene_permiso('contenido_novedades')
          or public.tiene_permiso('contenido_inmuebles')
          or public.tiene_permiso('contenido_convenios'));
$$;

revoke all on function public.foto_sin_uso(text) from public, anon;
grant execute on function public.foto_sin_uso(text) to authenticated;
revoke all on function public.fotos_en_uso(text[]) from public, anon;
grant execute on function public.fotos_en_uso(text[]) to authenticated;
