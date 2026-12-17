-- ============================================================
-- SEOSEP — Contenido del sitio desde el panel
-- (loteos, casas, convenios y novedades)
-- Ejecutar UNA vez, DESPUÉS de 01, 02, 03 y 04
-- Supabase (proyecto seosep) → SQL Editor → New query → pegar todo → Run
--
--  • Cualquier visitante ve solo las cards visibles.
--  • Cargar, editar, ocultar u ordenar pide el permiso de la sección:
--      loteos y casas → contenido_inmuebles
--      convenios      → contenido_convenios
--      novedades      → contenido_novedades
--  • Las fotos van a un espacio público "contenido" (máx. 5 MB c/u).
-- ============================================================

-- ── 1. Tabla de cards ───────────────────────────────────────
create table if not exists public.contenido_items (
  id           uuid primary key default gen_random_uuid(),
  seccion      text not null check (seccion in ('loteos', 'casas', 'convenios', 'novedades')),
  titulo       text not null check (length(trim(titulo)) between 1 and 200),
  datos        jsonb not null default '{}'::jsonb,
  fotos        text[] not null default '{}',
  visible      boolean not null default true,
  destacado    boolean not null default false,
  orden        integer not null default 0,
  creado       timestamptz not null default now(),
  actualizado  timestamptz not null default now(),
  creado_por   uuid default auth.uid()
);

create index if not exists contenido_items_seccion_idx on public.contenido_items (seccion, orden);

create or replace function public.contenido_actualizado()
returns trigger language plpgsql as $$
begin
  new.actualizado := now();
  return new;
end;
$$;

drop trigger if exists contenido_actualizado on public.contenido_items;
create trigger contenido_actualizado before update on public.contenido_items
  for each row execute function public.contenido_actualizado();

-- ── 2. Qué permiso pide cada sección ────────────────────────
create or replace function public.permiso_seccion(p_seccion text)
returns text language sql immutable as $$
  select case p_seccion
    when 'loteos'    then 'contenido_inmuebles'
    when 'casas'     then 'contenido_inmuebles'
    when 'convenios' then 'contenido_convenios'
    when 'novedades' then 'contenido_novedades'
  end;
$$;

-- ── 3. Reglas de acceso ─────────────────────────────────────
alter table public.contenido_items enable row level security;

drop policy if exists "publico ve contenido visible"  on public.contenido_items;
drop policy if exists "panel ve todo el contenido"    on public.contenido_items;
drop policy if exists "panel carga contenido"         on public.contenido_items;
drop policy if exists "panel edita contenido"         on public.contenido_items;
drop policy if exists "panel borra contenido"         on public.contenido_items;

create policy "publico ve contenido visible" on public.contenido_items
  for select to anon, authenticated using (visible);

create policy "panel ve todo el contenido" on public.contenido_items
  for select to authenticated using (public.tiene_permiso(public.permiso_seccion(seccion)));

create policy "panel carga contenido" on public.contenido_items
  for insert to authenticated with check (public.tiene_permiso(public.permiso_seccion(seccion)));

create policy "panel edita contenido" on public.contenido_items
  for update to authenticated
  using (public.tiene_permiso(public.permiso_seccion(seccion)))
  with check (public.tiene_permiso(public.permiso_seccion(seccion)));

create policy "panel borra contenido" on public.contenido_items
  for delete to authenticated using (public.tiene_permiso(public.permiso_seccion(seccion)));

-- ── 4. Espacio para las fotos ───────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contenido', 'contenido', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Las fotos se guardan en una carpeta por sección: loteos/..., casas/..., etc.
drop policy if exists "panel ve fotos"     on storage.objects;
drop policy if exists "panel sube fotos"   on storage.objects;
drop policy if exists "panel cambia fotos" on storage.objects;
drop policy if exists "panel borra fotos"  on storage.objects;

create policy "panel ve fotos" on storage.objects
  for select to authenticated
  using (bucket_id = 'contenido'
         and public.tiene_permiso(public.permiso_seccion((storage.foldername(name))[1])));

create policy "panel sube fotos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'contenido'
              and public.tiene_permiso(public.permiso_seccion((storage.foldername(name))[1])));

create policy "panel cambia fotos" on storage.objects
  for update to authenticated
  using (bucket_id = 'contenido'
         and public.tiene_permiso(public.permiso_seccion((storage.foldername(name))[1])));

create policy "panel borra fotos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'contenido'
         and public.tiene_permiso(public.permiso_seccion((storage.foldername(name))[1])));

-- ── 5. Cards que ya estaban en el sitio ─────────────────────
-- Solo se cargan si la tabla está vacía (correr el archivo dos veces no duplica).
insert into public.contenido_items (seccion, titulo, datos, fotos, orden, destacado)
select v.seccion, v.titulo, v.datos, v.fotos, v.orden, v.destacado
  from (values
  ('loteos', 'Lote 350 m² — Solares de Gabrielli', '{"estado":"disponible","ubicacion":"Luján de Cuyo, Mendoza","superficie":350,"servicios":["agua","luz","pavimento"],"descripcion":"Lote ubicado en el barrio Solares de Gabrielli, Luján de Cuyo. Zona residencial tranquila con excelente acceso vial. El lote cuenta con 350 m² totales, frente de 14 m y fondo de 25 m, ideal para construir una vivienda de hasta 150 m² con jardín. Servicios de agua y electricidad en la parcela. A 10 minutos del centro de Luján de Cuyo y a 25 minutos de Ciudad de Mendoza."}'::jsonb, array['https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1200&q=80']::text[], 1, false),
  ('loteos', 'Lote 420 m² — Barrio El Vergel', '{"estado":"disponible","ubicacion":"Maipú, Mendoza","superficie":420,"servicios":["agua","luz","cloacas"],"descripcion":"Excelente lote en el barrio El Vergel, Maipú. 420 m² con frente de 15 m. Barrio consolidado con todos los servicios urbanos incluyendo red cloacal. Rodeado de arboleda y con espacios verdes públicos cercanos. Ideal para construcción con Steel Frame. A 15 minutos del acceso a Ciudad de Mendoza por Ruta 60."}'::jsonb, array['https://images.unsplash.com/photo-1416331108676-a22ccb276e35?w=1200&q=80']::text[], 2, false),
  ('loteos', 'Lote 300 m² — Los Aromos', '{"estado":"reservado","ubicacion":"Las Heras, Mendoza","superficie":300,"servicios":["agua","luz"],"descripcion":"Lote de 300 m² en barrio Los Aromos, Las Heras. Actualmente RESERVADO — podés anotarte en lista de espera. Zona en crecimiento con acceso a todos los servicios básicos. Excelente conectividad con el centro mendocino a través de Acceso Norte."}'::jsonb, array['https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1200&q=80']::text[], 3, false),
  ('loteos', 'Lote 500 m² — Villa Nueva', '{"estado":"disponible","ubicacion":"Godoy Cruz, Mendoza","superficie":500,"servicios":["agua","luz","cloacas","gas"],"descripcion":"El lote más completo de la oferta: 500 m² con todos los servicios urbanos en Godoy Cruz. Gas natural, cloaca, agua y electricidad disponibles en la parcela. Frente de 20 m, excelente para proyectar una casa grande o un dúplex. Zona residencial consolidada a minutos del centro de Godoy Cruz."}'::jsonb, array['https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80']::text[], 4, false),
  ('loteos', 'Lote 380 m² — San Martín Norte', '{"estado":"disponible","ubicacion":"Guaymallén, Mendoza","superficie":380,"servicios":["agua","luz"],"descripcion":"Lote de 380 m² en sector San Martín Norte, Guaymallén. Ubicación estratégica con acceso rápido a rutas provinciales. Excelente para construcción de vivienda familiar. Barrio tranquilo con servicios de agua y electricidad."}'::jsonb, array['https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1200&q=80']::text[], 5, false),
  ('loteos', 'Lote 450 m² — Los Olivos', '{"estado":"disponible","ubicacion":"Rivadavia, Mendoza","superficie":450,"servicios":["agua","luz","cloacas"],"descripcion":"Amplio lote de 450 m² en barrio Los Olivos, Rivadavia. Zona vitivinícola con paisaje inmejorable y ambiente tranquilo. Con red cloacal disponible. Ideal para quien busca alejarse del ruido urbano sin perder acceso a los servicios. A 40 minutos de Ciudad de Mendoza."}'::jsonb, array['https://images.unsplash.com/photo-1416331108676-a22ccb276e35?w=1200&q=80']::text[], 6, false),
  ('casas', 'Modelo A — 2 ambientes', '{"etiqueta":"Modelo A — Starter","precio":"Desde u$s 32.000","financiacion":"Cuotas indexadas al salario del afiliado SEOSEP","superficie":60,"dormitorios":1,"banos":1,"plazo":90,"sistema":"Steel Frame","estructura":"Acero galvanizado","revestimiento":"Placa de yeso","aislacion":"Lana de vidrio","incluye":["Aberturas de aluminio","Pisos cerámicos","Inst. eléctrica completa","Inst. sanitaria completa","Baño con grifería","Cocina integrada","Cubierta metálica","Pintura interior"]}'::jsonb, array['https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=1200&q=80','https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=1200&q=80','https://images.unsplash.com/photo-1484154218962-a197022b5858?w=1200&q=80']::text[], 1, false),
  ('casas', 'Modelo B — 3 ambientes', '{"etiqueta":"Modelo B — Familiar","precio":"Desde u$s 48.000","financiacion":"Cuotas indexadas al salario del afiliado SEOSEP","superficie":80,"dormitorios":2,"banos":1,"plazo":100,"sistema":"Steel Frame","estructura":"Acero galvanizado","revestimiento":"Placa de yeso","aislacion":"Lana de vidrio","incluye":["Aberturas de aluminio","Pisos SPC (flotante)","Inst. eléctrica completa","Inst. sanitaria completa","Baño con grifería","Cocina con muebles bajos","Cubierta metálica","Garaje para 1 auto"]}'::jsonb, array['https://images.unsplash.com/photo-1598228723793-52759bba239c?w=1200&q=80','https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?w=1200&q=80','https://images.unsplash.com/photo-1484154218962-a197022b5858?w=1200&q=80']::text[], 2, false),
  ('casas', 'Modelo C — 4 ambientes', '{"etiqueta":"Modelo C — Premium","precio":"Desde u$s 65.000","financiacion":"Cuotas indexadas al salario del afiliado SEOSEP","superficie":100,"dormitorios":3,"banos":2,"plazo":120,"sistema":"Steel Frame","estructura":"Acero galvanizado","revestimiento":"Placa de yeso / exterior OSB","aislacion":"Lana de vidrio + barrera vapor","incluye":["Aberturas aluminio premium","Pisos SPC en living/dorm.","Inst. eléctrica completa","Inst. sanitaria completa","2 baños con grifería","Cocina con isla","Cubierta metálica","Garaje doble"]}'::jsonb, array['https://images.unsplash.com/photo-1523217582562-09d0def993a6?w=1200&q=80','https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1200&q=80','https://images.unsplash.com/photo-1484154218962-a197022b5858?w=1200&q=80']::text[], 3, false),
  ('convenios', 'Farmacias', '{"icono":"ph-pill","texto":"Descuentos en medicamentos de venta libre y de prescripción en farmacias adheridas de Mendoza. Mostrá tu credencial digital al momento de la compra.","comercios":["Farmacia del Pueblo","Farmacity","Dr. Ahorro"]}'::jsonb, array[]::text[], 1, false),
  ('convenios', 'Ópticas', '{"icono":"ph-eyeglasses","texto":"Descuentos en marcos, lentes oftálmicos, lentes de contacto y estudios de la visión en ópticas de Mendoza y Gran Mendoza.","comercios":["Óptica Devoto","Multiópticas"]}'::jsonb, array[]::text[], 2, false),
  ('convenios', 'Educación y Capacitación', '{"icono":"ph-book-open","texto":"Aranceles reducidos en institutos de capacitación, idiomas, universidades privadas y plataformas de educación online para afiliados y sus hijos.","comercios":["IUEM","Institutos adheridos"]}'::jsonb, array[]::text[], 3, false),
  ('convenios', 'Automotores y Seguros', '{"icono":"ph-car","texto":"Tarifas preferenciales en seguros de auto, hogar y vida, y descuentos en lubricentros, mecánicas y autopartes adheridas al convenio SEOSEP.","comercios":["Aseguradoras adheridas"]}'::jsonb, array[]::text[], 4, false),
  ('convenios', 'Indumentaria y Calzado', '{"icono":"ph-t-shirt","texto":"Descuentos en tiendas de ropa, calzado e indumentaria deportiva para afiliados y su grupo familiar en comercios adheridos de Mendoza.","comercios":["Comercios adheridos"]}'::jsonb, array[]::text[], 5, false),
  ('convenios', 'Gastronomía y Entretenimiento', '{"icono":"ph-fork-knife","texto":"Precios especiales en restaurantes, cafeterías, cines y espacios de entretenimiento familiar adheridos al programa de beneficios SEOSEP.","comercios":["Locales adheridos"]}'::jsonb, array[]::text[], 6, false),
  ('novedades', 'SEOSEP cerró la paritaria 2026 con un incremento histórico para los trabajadores de OSEP', '{"categoria":"paritarias","fecha":"2026-09-10","autor":"Comisión Directiva","resumen":"Tras semanas de negociación, el sindicato logró un acuerdo salarial que supera la inflación proyectada para el año. El convenio incluye además mejoras en adicionales por antigüedad, presentismo y nuevas cláusulas de revisión automática ante variaciones del IPC que protejan el poder adquisitivo de todos los trabajadores.","cuerpo":"Tras semanas de intensa negociación, el **Sindicato de Empleados de OSEP (SEOSEP)** logró cerrar la paritaria 2026 con un acuerdo salarial que supera la inflación proyectada para el año, consolidando uno de los mayores logros de la gestión actual.\n\nEl convenio fue firmado el 8 de septiembre por la conducción de SEOSEP y las autoridades de la Obra Social de Empleados Públicos de Mendoza, en presencia de representantes del Gobierno Provincial.\n\n## ¿Qué incluye el acuerdo?\n\n- Incremento salarial acumulado del XX% para el período septiembre 2026 – agosto 2027\n- Mejora en el adicional por antigüedad, con actualización escalonada\n- Nuevo adicional por presentismo reforzado\n- Cláusula de revisión automática ante variaciones del IPC superiores al X% mensual\n- Suma no remunerativa de pago inmediato para todos los trabajadores\n\n## El trabajo detrás del acuerdo\n\nLa negociación comenzó en julio con una propuesta inicial de OSEP que SEOSEP consideró insuficiente. A lo largo de cuatro rondas de negociación, el sindicato presentó datos comparativos de otras obras sociales provinciales, índices de costo de vida y la evolución del salario real de los últimos dos años.\n\n\"Este acuerdo es el resultado del compromiso de cada afiliado que confió en nuestra conducción y de un equipo de negociación que no cedió ante las primeras propuestas\", expresó la Comisión Directiva de SEOSEP en un comunicado emitido tras la firma.\n\n## Implementación\n\nEl primer tramo del incremento se verá reflejado en los haberes del mes de octubre. Los trabajadores recibirán además un comunicado formal con el detalle del acuerdo y la proyección de haberes para los próximos meses.\n\nPara más información o consultas sobre la liquidación de tu sueldo, contactá al sindicato en **seosep.gremio@gmail.com** o al **2615-981528**."}'::jsonb, array['https://images.unsplash.com/photo-1557804506-669a67965ba0?w=1200&q=80']::text[], 1, true),
  ('novedades', 'Nuevos convenios con farmacias y ópticas de Mendoza', '{"categoria":"convenios","fecha":"2026-09-05","autor":"SEOSEP","resumen":"SEOSEP firmó acuerdos con tres cadenas de farmacias y dos ópticas de la provincia. Los afiliados acceden a descuentos de hasta el 30% presentando su carnet sindical.","cuerpo":"SEOSEP firmó nuevos acuerdos de descuento con tres cadenas de farmacias y dos ópticas de la provincia de Mendoza. A partir de octubre, todos los afiliados activos podrán acceder a precios preferenciales presentando su carnet sindical en los comercios adheridos.\n\n## Descuentos disponibles\n\n- **Farmacias adheridas:** hasta un 30% en medicamentos de venta libre y 15% en productos con receta\n- **Ópticas:** 25% en marcos, 20% en lentes oftálmicos y 10% en lentes de contacto\n- Los descuentos aplican también para el grupo familiar directo del afiliado\n\n## ¿Cómo acceder?\n\nSolo tenés que presentar tu **carnet de afiliado SEOSEP** vigente al momento de la compra. No se necesita ningún trámite previo ni autorización especial.\n\nSi perdiste tu carnet o necesitás actualizar tus datos, comunicate con la sede del sindicato en **seosep.gremio@gmail.com**."}'::jsonb, array['https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=1200&q=80']::text[], 2, false),
  ('novedades', 'Nuevos talleres de formación gratuita para afiliados', '{"categoria":"capacitacion","fecha":"2026-09-01","autor":"SEOSEP","resumen":"Se abren inscripciones para los talleres de informática, primeros auxilios y comunicación efectiva. Todos los cursos son gratuitos para afiliados activos de SEOSEP y se dictan en horario laboral.","cuerpo":"SEOSEP abre las inscripciones para la nueva tanda de **talleres de formación gratuita** para afiliados activos. Los cursos se dictan en horario compatible con la jornada laboral y no requieren conocimientos previos.\n\n## Talleres disponibles\n\n- **Informática básica y herramientas digitales** — 8 clases, martes y jueves de 13 a 14 hs.\n- **Primeros auxilios y RCP** — 2 jornadas intensivas de 4 horas cada una\n- **Comunicación efectiva en el trabajo** — 6 clases, lunes de 13 a 14:30 hs.\n- **Excel básico para el trabajo administrativo** — 8 clases, miércoles de 13 a 14 hs.\n\n## Inscripción\n\nLos cupos son limitados. Para inscribirte, escribinos a **seosep.gremio@gmail.com** indicando tu nombre, legajo y el taller al que querés asistir. Las inscripciones cierran el **30 de septiembre**.\n\nAl finalizar cada taller se entrega un **certificado de participación** avalado por SEOSEP."}'::jsonb, array['https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=1200&q=80']::text[], 3, false),
  ('novedades', 'Asamblea general: más de 400 afiliados participaron del encuentro', '{"categoria":"gremial","fecha":"2026-08-25","autor":"Comisión Directiva","resumen":"La asamblea ordinaria de SEOSEP reunió a cientos de trabajadores de todas las sedes de OSEP. Se presentó el balance de gestión y los objetivos para el segundo semestre del año.","cuerpo":"La asamblea ordinaria de SEOSEP reunió a más de **400 trabajadores** de todas las sedes de OSEP en Mendoza. El encuentro se realizó en el Salón de Actos del Hospital El Carmen y contó con la participación de afiliados de todas las delegaciones.\n\n## Temas tratados\n\n- Presentación del balance de gestión del primer semestre 2026\n- Informe sobre el estado de las negociaciones paritarias\n- Presentación del programa Tu Casa Propia\n- Nuevos convenios firmados y beneficios vigentes\n- Propuestas para el segundo semestre\n\n## Palabras de la Comisión Directiva\n\n\"La participación masiva de hoy es una señal clara de que los trabajadores confían en SEOSEP y quieren ser parte activa de las decisiones del sindicato. Seguiremos trabajando con la misma transparencia y compromiso que nos trajo hasta acá.\"\n\nLa próxima asamblea está prevista para **diciembre de 2026**. Las fechas exactas se comunicarán con anticipación por los canales oficiales del sindicato."}'::jsonb, array['https://images.unsplash.com/photo-1600880292203-757bb62b4baf?w=1200&q=80']::text[], 4, false),
  ('novedades', 'Jornada de chequeos preventivos gratuitos para afiliados', '{"categoria":"salud","fecha":"2026-08-18","autor":"SEOSEP","resumen":"SEOSEP organiza una jornada de salud con análisis de sangre, control cardiovascular y evaluación nutricional sin costo. Cupos limitados, inscripción por orden de llegada.","cuerpo":"SEOSEP organiza una **jornada de salud preventiva gratuita** para todos los afiliados activos. La actividad se realizará en la sede del sindicato y contará con profesionales de la salud que atenderán sin turno previo.\n\n## Prestaciones incluidas\n\n- Análisis de sangre básico (glucemia, colesterol, hemograma)\n- Control de presión arterial y frecuencia cardíaca\n- Evaluación nutricional con licenciada en nutrición\n- Orientación en salud mental — consulta breve con psicólogo\n- Control de peso y talla con cálculo de IMC\n\n## Fecha y lugar\n\nLa jornada se realizará el **próximo viernes** de 8 a 13 hs. en la sede de SEOSEP. No es necesario turno previo, pero se recomienda concurrir con el carnet de afiliado y en ayunas para los análisis de sangre.\n\nLos cupos son limitados. Ante cualquier consulta, escribinos a **seosep.gremio@gmail.com**."}'::jsonb, array['https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=1200&q=80']::text[], 5, false),
  ('novedades', 'SEOSEP ganó un sumario clave: el empleado fue sobreseído', '{"categoria":"legal","fecha":"2026-08-10","autor":"Área Legal","resumen":"El equipo legal del sindicato logró la absolución de un afiliado que enfrentaba un sumario administrativo con riesgo de cesantía. Un nuevo logro que confirma la importancia de la defensa gremial.","cuerpo":"El equipo legal de SEOSEP obtuvo un **fallo favorable** en un sumario administrativo que ponía en riesgo la continuidad laboral de un afiliado con más de 12 años de antigüedad en OSEP.\n\n## El caso\n\nEl afiliado fue notificado de un sumario administrativo por supuestas irregularidades en el manejo de documentación. La acusación preveía como sanción máxima la cesantía. SEOSEP intervino desde el primer día, designando un abogado del sindicato como defensor en el expediente.\n\n## La defensa de SEOSEP\n\n- Revisión completa del expediente administrativo\n- Identificación de vicios procedimentales en la instrucción del sumario\n- Presentación de prueba documental y testimonial a favor del afiliado\n- Recursos ante la resolución de primera instancia\n\nTras meses de proceso, la autoridad de aplicación dictó el **sobreseimiento total** del afiliado, quien continuará en su cargo sin ninguna sanción.\n\n## Mensaje del sindicato\n\n\"Ningún trabajador de OSEP debe enfrentar un sumario solo. Para eso existe SEOSEP. Si recibís una notificación de sumario, comunicáte con nosotros de inmediato.\"\n\nContacto legal: **seosep.gremio@gmail.com** — **2615-981528**"}'::jsonb, array['https://images.unsplash.com/photo-1589391886645-d51941baf7fb?w=1200&q=80']::text[], 6, false),
  ('novedades', 'Mejoras en las condiciones de trabajo en el Hospital El Carmen', '{"categoria":"gremial","fecha":"2026-07-28","autor":"Comisión Directiva","resumen":"Tras meses de negociación, SEOSEP logró la remodelación de los vestuarios y la incorporación de nuevos equipos ergonómicos para el personal administrativo y de enfermería de la sede.","cuerpo":"Tras meses de reclamos y negociación con las autoridades de OSEP, **SEOSEP logró que se concrete la remodelación de los vestuarios y la incorporación de equipamiento ergonómico** para el personal del Hospital El Carmen.\n\n## Mejoras concretadas\n\n- Remodelación completa de los vestuarios de personal de enfermería\n- Incorporación de 24 sillas ergonómicas para el área administrativa\n- Mejora en la iluminación de los puestos de trabajo\n- Instalación de dispensadores de agua en todos los pisos\n- Habilitación de un espacio de descanso para el personal de guardia\n\n## Un logro de todos\n\nEsta mejora fue posible gracias a la **presentación formal de SEOSEP** ante la Dirección del Hospital, respaldada por un informe técnico de condiciones de trabajo que elaboró el sindicato junto con especialistas en salud laboral.\n\n\"Sabemos que falta mucho por mejorar, pero este es un paso concreto que demuestra que la organización y la presión gremial dan resultados. Seguiremos trabajando sede por sede\", señalaron desde la Comisión Directiva.\n\nSi detectás condiciones inadecuadas en tu lugar de trabajo, comunicate con SEOSEP al **2615-981528**."}'::jsonb, array['https://images.unsplash.com/photo-1521791136064-7986c2920216?w=1200&q=80']::text[], 7, false),
  ('novedades', 'Primer tramo paritario: aumento efectivo desde agosto', '{"categoria":"paritarias","fecha":"2026-07-15","autor":"SEOSEP","resumen":"Se hizo efectivo el primer tramo del aumento paritario negociado por SEOSEP. Los recibos de sueldo de agosto ya reflejan el incremento acordado para todos los trabajadores de OSEP.","cuerpo":"Se hizo efectivo el **primer tramo del aumento paritario** negociado por SEOSEP para los trabajadores de OSEP Mendoza. Los recibos de sueldo del mes de agosto ya reflejan el incremento acordado.\n\n## Detalle del primer tramo\n\n- Incremento del XX% sobre el salario básico\n- Aplicación inmediata sobre todos los adicionales remunerativos\n- Suma no remunerativa de $XXXXX para todos los trabajadores\n- Retroactividad al 1° de julio para quienes aún no la percibieron\n\n## Próximos tramos\n\nEl acuerdo paritario contempla dos tramos adicionales que se aplicarán en octubre y enero del año próximo, con cláusulas de revisión en caso de que la inflación supere los índices proyectados.\n\nSi tu recibo de agosto no refleja el incremento correspondiente, comunicate de inmediato con SEOSEP para iniciar el reclamo correspondiente: **seosep.gremio@gmail.com**"}'::jsonb, array['https://images.unsplash.com/photo-1554224155-6726b3ff858f?w=1200&q=80']::text[], 8, false),
  ('novedades', 'Lanzamiento del programa "Tu Casa Propia" para afiliados SEOSEP', '{"categoria":"convenios","fecha":"2026-07-01","autor":"Comisión Directiva","resumen":"SEOSEP lanzó oficialmente el programa de acceso a loteos y viviendas con sistema Steel Frame para los trabajadores de OSEP. Los primeros 6 lotes ya están disponibles en distintas localidades de Mendoza.","cuerpo":"SEOSEP lanzó oficialmente el programa **\"Tu Casa Propia\"**, una iniciativa que permite a los afiliados acceder a loteos exclusivos y viviendas construidas con sistema Steel Frame a precios accesibles y con financiación adaptada al salario.\n\n## ¿Qué ofrece el programa?\n\n- **Loteos:** 6 lotes disponibles en Luján de Cuyo, Maipú, Godoy Cruz, Guaymallén y Rivadavia — entre 300 y 500 m² con servicios incluidos\n- **Viviendas Steel Frame:** 3 modelos disponibles (60, 80 y 100 m²) con plazos de construcción de 90 a 120 días\n- **Financiación:** cuotas indexadas al salario del afiliado, sin acceso a crédito bancario\n\n## ¿Por qué Steel Frame?\n\nEl sistema de construcción en seco con estructura de acero galvanizado permite reducir los tiempos de obra hasta un 31% frente a la construcción tradicional, con presupuesto cerrado y sin sorpresas.\n\n## Cómo inscribirse\n\nPara conocer los detalles, visitar los loteos o consultar por un modelo de vivienda, contactate con SEOSEP en **seosep.gremio@gmail.com** o al **2615-981528**. También podés ver toda la información en la [página del programa](tu-casa-propia.html)."}'::jsonb, array['https://images.unsplash.com/photo-1582407947304-fd86f028f716?w=1200&q=80']::text[], 9, false)
  ) as v(seccion, titulo, datos, fotos, orden, destacado)
 where not exists (select 1 from public.contenido_items);
