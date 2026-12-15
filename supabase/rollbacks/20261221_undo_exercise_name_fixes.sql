-- Undoes 20261221120000_exercise_name_fixes.sql: the 21 exercises get back the
-- exact names they had before (including the broken "45в°", the duplicates and
-- the English Spanish names). Keyed by gymbro_exercises.exercise_id; a database
-- without one of these exercises skips it, as the migration did. It stops,
-- changing nothing, if a listed exercise has a name that is neither the fixed
-- one nor the old one (someone changed it after the migration). Running it
-- twice is harmless. A names row the migration copied because it was shared
-- (none in the full catalog) stays as the exercise's own row, with the old
-- names. The app needs no change.
-- Run against the database as the owner.
begin;

create temporary table name_fixes (
  exercise_id text primary key,
  old_en text not null,
  old_es text not null,
  new_en text not null,
  new_es text not null
) on commit drop;

insert into name_fixes (exercise_id, old_en, old_es, new_en, new_es)
values
    ('0738', 'sled 45в° calf press', 'press de gemelos en trineo 45°', 'sled 45° calf press', 'press de gemelos en trineo 45°'),
    ('0739', 'sled 45в° leg press', 'press de pierna en trineo 45°', 'sled 45° leg press', 'press de pierna en trineo 45°'),
    ('1464', 'sled 45в° leg press (back pov)', 'press de piernas en trineo 45° (vista trasera)', 'sled 45° leg press (back pov)', 'press de piernas en trineo 45° (vista trasera)'),
    ('0740', 'sled 45в° leg wide press', 'press de pierna en trineo 45° con piernas abiertas', 'sled 45° leg wide press', 'press de pierna en trineo 45° con piernas abiertas'),
    ('0576', 'lever chest press', 'press de pecho (máquina de palanca)', 'lever chest press v. 2', 'press de pecho (máquina de palanca) v. 2'),
    ('1628', 'ez barbell spider curl', 'curl araña con barra EZ', 'ez barbell spider curl v. 2', 'curl araña con barra EZ v. 2'),
    ('1766', 'self assisted inverse leg curl', 'curl de piernas inverso asistido', 'self assisted inverse leg curl v. 2', 'curl de piernas inverso asistido v. 2'),
    ('0656', 'push-up (on stability ball)', 'flexión sobre balón de estabilidad', 'push-up (on stability ball) v. 2', 'flexión sobre balón de estabilidad v. 2'),
    ('1371', 'barbell seated calf raise', 'elevación de pantorrillas sentado con barra', 'barbell seated calf raise v. 2', 'elevación de pantorrillas sentado con barra v. 2'),
    ('1394', 'smith reverse calf raises', 'elevaciones de gemelos inversas en máquina Smith', 'smith reverse calf raises v. 2', 'elevaciones de gemelos inversas en máquina Smith v. 2'),
    ('0570', 'leg pull in flat bench', 'elevación de piernas en banco plano', 'leg pull in flat bench', 'encogimiento de piernas en banco plano'),
    ('0108', 'barbell standing leg calf raise', 'elevación de gemelos de pie con barra', 'barbell standing leg calf raise', 'elevación de gemelos de pie con barra v. 2'),
    ('0161', 'cable forward raise', 'elevación frontal con cable', 'cable forward raise', 'elevación hacia adelante con cable'),
    ('0378', 'dumbbell rear fly', 'fly inverso con mancuerna', 'dumbbell rear fly', 'vuelo posterior con mancuerna'),
    ('2705', 'dumbbell lying pronation on floor', 'pronación de antebrazo tumbado con mancuerna', 'dumbbell lying pronation on floor', 'pronación de antebrazo tumbado en el suelo con mancuerna'),
    ('0039', 'barbell front chest squat', 'sentadilla frontal con barra', 'barbell front chest squat', 'sentadilla frontal con barra al pecho'),
    ('1545', 'barbell full zercher squat', 'sentadilla Zercher con barra', 'barbell full zercher squat', 'sentadilla Zercher completa con barra'),
    ('0434', 'dumbbell straight leg deadlift', 'peso muerto piernas rígidas con mancuerna', 'dumbbell straight leg deadlift', 'peso muerto piernas rectas con mancuerna'),
    ('0327', 'dumbbell incline row', 'remo inclinado con mancuerna', 'dumbbell incline row', 'remo en banco inclinado con mancuerna'),
    ('1362', 'sphinx', 'sphinx', 'sphinx', 'esfinge'),
    ('0260', 'cocoons', 'cocoons', 'cocoons', 'abdominales en ovillo')
;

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
   where (en.name_en, en.name_es) is distinct from (f.new_en, f.new_es)
     and (en.name_en, en.name_es) is distinct from (f.old_en, f.old_es);
  if changed is not null then
    raise exception 'undo exercise name fixes: names changed after the migration: %', changed;
  end if;
end;
$$;

update public.exercise_names en
   set name_en = f.old_en,
       name_es = f.old_es
  from public.gymbro_exercises ge
  join name_fixes f on f.exercise_id = ge.exercise_id
 where en.id = ge.exercise_name_id;

commit;
