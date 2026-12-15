-- "No cuenta", adductors and the muscle group filter.
--
-- 1. A correction without a target: exercise_muscle_corrections.target_id is
--    nullable, and a null target means the exercise adds no sets to any muscle
--    (stretches, mobility). Such a correction has no secondaries either, which
--    two triggers enforce (below). When a correction exists, the view
--    exercise_muscles returns its target, null included, and its secondaries:
--    never the catalog's. (Until now the view fell back to the catalog target
--    with coalesce, harmless only while target_id could not be null.)
-- 2. The muscle group "adductors" (es: "aductores"), so a correction can give
--    an exercise the adductors as a secondary. The app already folds the name
--    into Aductores. It gets a fixed id, so the rollback removes exactly the
--    row this migration created and nothing else.
-- 3. The exercise filter (get_exercise_filters) listed every muscle_groups row,
--    so the new group would be offered and find nothing. It now only lists the
--    groups some exercise has as its muscle group (gymbro_exercises.muscle_group_id,
--    the column get_exercises filters by). Categories, equipment and targets
--    are unchanged.
--
-- Rollback: supabase/rollbacks/20261221_undo_exercise_muscle_no_load.sql.

alter table public.exercise_muscle_corrections alter column target_id drop not null;

comment on column public.exercise_muscle_corrections.target_id is
  'The corrected primary muscle (a catalog target). Null: the exercise does not count for muscle load, and the correction has no secondaries.';

-- No secondaries on a no-target correction. Two plain (immediate) row triggers,
-- one per table, so every way in is closed: adding or moving a secondary onto a
-- no-target correction, and dropping the target of a correction that has
-- secondaries. A migration that turns a correction into "no cuenta" deletes its
-- secondaries first, then sets the target to null. The secondary trigger locks
-- the correction row (for share) while it checks, so a concurrent update of its
-- target waits and then sees the new secondary. Errors are check_violation.
-- In the private schema: a trigger function has nothing to offer through the API.
create or replace function private.check_correction_secondary_has_target()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_target uuid;
begin
  -- Lock the correction whatever its target, so an update of it waits for this insert.
  select c.target_id into v_target from public.exercise_muscle_corrections c
   where c.gymbro_exercise_id = new.gymbro_exercise_id
     for share;
  if found and v_target is null then
    raise exception 'exercise muscle correction % has no target, so it has no secondaries', new.gymbro_exercise_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.check_correction_secondary_has_target() from public, anon;

create trigger exercise_muscle_correction_secondaries_need_target
  before insert or update of gymbro_exercise_id on public.exercise_muscle_correction_secondaries
  for each row execute function private.check_correction_secondary_has_target();

create or replace function private.check_no_target_correction_has_no_secondaries()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.exercise_muscle_correction_secondaries s
     where s.gymbro_exercise_id = new.gymbro_exercise_id
  ) then
    raise exception 'exercise muscle correction % has secondaries, so it needs a target', new.gymbro_exercise_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.check_no_target_correction_has_no_secondaries() from public, anon;

-- On insert a correction has no secondaries yet (they reference it), so only an update can break the rule.
create trigger exercise_muscle_corrections_no_target_no_secondaries
  before update of target_id on public.exercise_muscle_corrections
  for each row when (new.target_id is null)
  execute function private.check_no_target_correction_has_no_secondaries();

-- As in 20261220100000_exercise_muscle_corrections.sql, except the target:
-- with a correction, its target (null when the exercise doesn't count); the
-- catalog's otherwise. Same columns; create or replace keeps the grants.
create or replace view public.exercise_muscles with (security_invoker = true) as
select
  ge.id as gymbro_exercise_id,
  ge.exercise_id,
  case when c.gymbro_exercise_id is not null then ct.name_en else t.name_en end as target,
  case
    when c.gymbro_exercise_id is not null then
      coalesce((
        select jsonb_agg(jsonb_build_object('muscle', mg.name_en, 'weight', s.weight::float8)
                         order by s.weight desc, mg.name_en)
          from public.exercise_muscle_correction_secondaries s
          join public.muscle_groups mg on mg.id = s.muscle_group_id
         where s.gymbro_exercise_id = c.gymbro_exercise_id
      ), '[]'::jsonb)
    else
      coalesce((
        select jsonb_agg(jsonb_build_object('muscle', mg.name_en, 'weight', 0.5::float8)
                         order by mg.name_en)
          from public.exercise_secondary_muscles esm
          join public.muscle_groups mg on mg.id = esm.muscle_group_id
         where esm.exercise_id = ge.id
      ), '[]'::jsonb)
  end as secondary,
  c.gymbro_exercise_id is not null as corrected
from public.gymbro_exercises ge
left join public.targets t on t.id = ge.target_id
left join public.exercise_muscle_corrections c on c.gymbro_exercise_id = ge.id
left join public.targets ct on ct.id = c.target_id;

revoke all on public.exercise_muscles from anon, authenticated;
grant select on public.exercise_muscles to anon, authenticated;

-- The adductors muscle group, once: a database that already has it keeps its row.
insert into public.muscle_groups (id, name_en, name_es)
select '0e8a673b-235b-4351-91e4-4f8067bbc579', 'adductors', 'aductores'
 where not exists (select 1 from public.muscle_groups where name_en = 'adductors');

-- As in 20261030000000_baseline.sql, except muscle_groups: only the groups
-- some exercise has (what get_exercises' p_muscle_group_id can find).
-- create or replace keeps the owner and the grants (public to anon on purpose).
CREATE OR REPLACE FUNCTION "public"."get_exercise_filters"("p_language" "text" DEFAULT 'en'::"text") RETURNS json
    LANGUAGE "sql"
    SET "search_path" TO 'public'
    AS $$
    SELECT json_build_object(
        'categories',
        COALESCE(
            (
                SELECT json_agg(
                    json_build_object(
                        'id', c.id,
                        'name',
                            CASE
                                WHEN p_language = 'es'
                                    THEN COALESCE(c.name_es, c.name_en)
                                ELSE c.name_en
                            END
                    )
                    ORDER BY c.name_en
                )
                FROM categories c
            ),
            '[]'::json
        ),

        'equipment',
        COALESCE(
            (
                SELECT json_agg(
                    json_build_object(
                        'id', e.id,
                        'name',
                            CASE
                                WHEN p_language = 'es'
                                    THEN COALESCE(e.name_es, e.name_en)
                                ELSE e.name_en
                            END
                    )
                    ORDER BY e.name_en
                )
                FROM equipment e
            ),
            '[]'::json
        ),

        'muscle_groups',
        COALESCE(
            (
                SELECT json_agg(
                    json_build_object(
                        'id', mg.id,
                        'name',
                            CASE
                                WHEN p_language = 'es'
                                    THEN COALESCE(mg.name_es, mg.name_en)
                                ELSE mg.name_en
                            END
                    )
                    ORDER BY mg.name_en
                )
                FROM muscle_groups mg
                WHERE EXISTS (
                    SELECT 1 FROM gymbro_exercises ge WHERE ge.muscle_group_id = mg.id
                )
            ),
            '[]'::json
        ),

        'targets',
        COALESCE(
            (
                SELECT json_agg(
                    json_build_object(
                        'id', t.id,
                        'name',
                            CASE
                                WHEN p_language = 'es'
                                    THEN COALESCE(t.name_es, t.name_en)
                                ELSE t.name_en
                            END
                    )
                    ORDER BY t.name_en
                )
                FROM targets t
            ),
            '[]'::json
        )
    );
$$;
