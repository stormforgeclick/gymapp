-- Name fixes from the catalog audit: 21 exercise names, so that no two
-- exercises share a name in English or in Spanish.
--   - 4 English names broken by an encoding error ("45в°" → "45°").
--   - 6 exact duplicates (same names in both languages as another exercise):
--     " v. 2" goes on the variant that is not the usual one.
--   - 9 Spanish names shared with another exercise get a distinct one (e.g.
--     dumbbell incline row is "remo en banco inclinado con mancuerna").
--   - 2 Spanish names that were left in English ("sphinx", "cocoons").
--
-- Keyed by the stable gymbro_exercises.exercise_id: a database without one of
-- these exercises skips it. The names live in exercise_names, through
-- gymbro_exercises.exercise_name_id; every function of the app reads them from
-- there (the raw import table exercises.name is not read by the app or the API).
-- A names row shared with another exercise is first copied, so that only the
-- listed exercise changes (in the full catalog no row is shared).
--
-- Guards: the migration stops, changing nothing, if a listed exercise no longer
-- has the names the audit saw (its rollback restores exactly those), or if
-- after the fixes two exercises of the catalog share a name_en or a name_es.
--
-- Rollback: supabase/rollbacks/20261221_undo_exercise_name_fixes.sql.

create temporary table name_fixes (
  exercise_id text primary key,
  old_en text not null,
  old_es text not null,
  new_en text, -- null = name_en does not change
  new_es text  -- null = name_es does not change
);

insert into name_fixes (exercise_id, old_en, old_es, new_en, new_es)
values
    -- Broken degree sign.
    ('0738', 'sled 45в° calf press', 'press de gemelos en trineo 45°', 'sled 45° calf press', null),
    ('0739', 'sled 45в° leg press', 'press de pierna en trineo 45°', 'sled 45° leg press', null),
    ('1464', 'sled 45в° leg press (back pov)', 'press de piernas en trineo 45° (vista trasera)', 'sled 45° leg press (back pov)', null),
    ('0740', 'sled 45в° leg wide press', 'press de pierna en trineo 45° con piernas abiertas', 'sled 45° leg wide press', null),
    -- Exact duplicates.
    ('0576', 'lever chest press', 'press de pecho (máquina de palanca)', 'lever chest press v. 2', 'press de pecho (máquina de palanca) v. 2'),
    ('1628', 'ez barbell spider curl', 'curl araña con barra EZ', 'ez barbell spider curl v. 2', 'curl araña con barra EZ v. 2'),
    ('1766', 'self assisted inverse leg curl', 'curl de piernas inverso asistido', 'self assisted inverse leg curl v. 2', 'curl de piernas inverso asistido v. 2'),
    ('0656', 'push-up (on stability ball)', 'flexión sobre balón de estabilidad', 'push-up (on stability ball) v. 2', 'flexión sobre balón de estabilidad v. 2'),
    ('1371', 'barbell seated calf raise', 'elevación de pantorrillas sentado con barra', 'barbell seated calf raise v. 2', 'elevación de pantorrillas sentado con barra v. 2'),
    ('1394', 'smith reverse calf raises', 'elevaciones de gemelos inversas en máquina Smith', 'smith reverse calf raises v. 2', 'elevaciones de gemelos inversas en máquina Smith v. 2'),
    -- Spanish names shared with another exercise.
    ('0570', 'leg pull in flat bench', 'elevación de piernas en banco plano', null, 'encogimiento de piernas en banco plano'),
    ('0108', 'barbell standing leg calf raise', 'elevación de gemelos de pie con barra', null, 'elevación de gemelos de pie con barra v. 2'),
    ('0161', 'cable forward raise', 'elevación frontal con cable', null, 'elevación hacia adelante con cable'),
    ('0378', 'dumbbell rear fly', 'fly inverso con mancuerna', null, 'vuelo posterior con mancuerna'),
    ('2705', 'dumbbell lying pronation on floor', 'pronación de antebrazo tumbado con mancuerna', null, 'pronación de antebrazo tumbado en el suelo con mancuerna'),
    ('0039', 'barbell front chest squat', 'sentadilla frontal con barra', null, 'sentadilla frontal con barra al pecho'),
    ('1545', 'barbell full zercher squat', 'sentadilla Zercher con barra', null, 'sentadilla Zercher completa con barra'),
    ('0434', 'dumbbell straight leg deadlift', 'peso muerto piernas rígidas con mancuerna', null, 'peso muerto piernas rectas con mancuerna'),
    ('0327', 'dumbbell incline row', 'remo inclinado con mancuerna', null, 'remo en banco inclinado con mancuerna'),
    -- Spanish names left in English.
    ('1362', 'sphinx', 'sphinx', null, 'esfinge'),
    ('0260', 'cocoons', 'cocoons', null, 'abdominales en ovillo')
;

-- The audit saw these names; anything else means the catalog changed since.
do $$
declare
  changed text;
begin
  select string_agg(f.exercise_id || ' (' || en.name_en || ' / ' || coalesce(en.name_es, 'null') || ')', ', '
                    order by f.exercise_id)
    into changed
    from name_fixes f
    join public.gymbro_exercises ge on ge.exercise_id = f.exercise_id
    join public.exercise_names en on en.id = ge.exercise_name_id
   where en.name_en is distinct from f.old_en or en.name_es is distinct from f.old_es;
  if changed is not null then
    raise exception 'exercise name fixes: names differ from the audit: %', changed;
  end if;
end;
$$;

-- A names row shared with another exercise: the listed exercise gets its own
-- copy, so the update below changes only it.
do $$
declare
  r record;
  v_id uuid;
begin
  for r in
    select ge.id, ge.exercise_name_id
      from name_fixes f
      join public.gymbro_exercises ge on ge.exercise_id = f.exercise_id
     where exists (select 1 from public.gymbro_exercises other
                    where other.exercise_name_id = ge.exercise_name_id and other.id <> ge.id)
  loop
    insert into public.exercise_names (name_en, name_es)
    select name_en, name_es from public.exercise_names where id = r.exercise_name_id
    returning id into v_id;
    update public.gymbro_exercises set exercise_name_id = v_id where id = r.id;
  end loop;
end;
$$;

update public.exercise_names en
   set name_en = coalesce(f.new_en, en.name_en),
       name_es = coalesce(f.new_es, en.name_es)
  from public.gymbro_exercises ge
  join name_fixes f on f.exercise_id = ge.exercise_id
 where en.id = ge.exercise_name_id;

-- After the fixes no two exercises of the catalog share a name.
do $$
declare
  dup text;
begin
  select string_agg(format('%s (%s)', d.name, d.ids), '; ') into dup
    from (select 'en: ' || en.name_en as name, string_agg(ge.exercise_id, ', ' order by ge.exercise_id) as ids
            from public.gymbro_exercises ge join public.exercise_names en on en.id = ge.exercise_name_id
           group by en.name_en having count(*) > 1
          union all
          select 'es: ' || en.name_es, string_agg(ge.exercise_id, ', ' order by ge.exercise_id)
            from public.gymbro_exercises ge join public.exercise_names en on en.id = ge.exercise_name_id
           where en.name_es is not null
           group by en.name_es having count(*) > 1) d;
  if dup is not null then
    raise exception 'exercise name fixes: exercises still share a name: %', dup;
  end if;
end;
$$;

drop table name_fixes;
