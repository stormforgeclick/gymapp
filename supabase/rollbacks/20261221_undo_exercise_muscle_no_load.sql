-- Undoes 20261221100000_exercise_muscle_no_load.sql: the view exercise_muscles
-- falls back to the catalog target again, target_id is not null again, the two
-- triggers (and their functions) go, the exercise filter lists every muscle
-- group again and the adductors muscle group this migration created (its fixed
-- id) is deleted; one that was already there stays.
--
-- It deletes no correction: it stops, changing nothing, if a correction has no
-- target ("no cuenta") or if the adductors group it created is still used (a
-- correction secondary or a catalog row). Undo or change those first (for
-- example with the rollback of the migration that loaded them). The app needs
-- no change. Run against the database as the owner.
begin;

do $$
begin
  if exists (select 1 from public.exercise_muscle_corrections where target_id is null) then
    raise exception 'undo exercise_muscle_no_load: % corrections have no target; give them one or delete them first',
      (select count(*) from public.exercise_muscle_corrections where target_id is null);
  end if;
  if exists (select 1 from public.exercise_muscle_correction_secondaries
              where muscle_group_id = '0e8a673b-235b-4351-91e4-4f8067bbc579')
     or exists (select 1 from public.exercise_secondary_muscles
              where muscle_group_id = '0e8a673b-235b-4351-91e4-4f8067bbc579')
     or exists (select 1 from public.gymbro_exercises
              where muscle_group_id = '0e8a673b-235b-4351-91e4-4f8067bbc579') then
    raise exception 'undo exercise_muscle_no_load: the adductors muscle group is still used; remove those rows first';
  end if;
end;
$$;

drop trigger exercise_muscle_correction_secondaries_need_target on public.exercise_muscle_correction_secondaries;
drop trigger exercise_muscle_corrections_no_target_no_secondaries on public.exercise_muscle_corrections;
drop function private.check_correction_secondary_has_target();
drop function private.check_no_target_correction_has_no_secondaries();

comment on column public.exercise_muscle_corrections.target_id is null;
alter table public.exercise_muscle_corrections alter column target_id set not null;

-- As in 20261220100000_exercise_muscle_corrections.sql.
create or replace view public.exercise_muscles with (security_invoker = true) as
select
  ge.id as gymbro_exercise_id,
  ge.exercise_id,
  coalesce(ct.name_en, t.name_en) as target,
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

-- As in 20261030000000_baseline.sql.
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

delete from public.muscle_groups where id = '0e8a673b-235b-4351-91e4-4f8067bbc579';

commit;
