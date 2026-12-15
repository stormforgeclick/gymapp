-- The audit's upsert (insert ... on conflict do update) can't drop the target
-- of a correction that still has secondaries; once they are deleted, the
-- correction can become "no cuenta" and the view returns no target and no
-- secondaries. Needs _helpers.sql.
do $$
begin
  begin
    insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
    select ge.id, null, 'x' from public.gymbro_exercises ge where ge.exercise_id = '0739'
    on conflict (gymbro_exercise_id) do update set target_id = excluded.target_id, family = excluded.family;
    raise exception 'ASSERT FAILED: upsert dropped the target of a correction with secondaries';
  exception when check_violation then null;
  end;

  delete from public.exercise_muscle_correction_secondaries
   where gymbro_exercise_id = (select id from public.gymbro_exercises where exercise_id = '0739');
  insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
  select ge.id, null, 'x' from public.gymbro_exercises ge where ge.exercise_id = '0739'
  on conflict (gymbro_exercise_id) do update set target_id = excluded.target_id, family = excluded.family;

  perform pg_temp.assert_eq('upsert to no-target after deleting secondaries',
    (select coalesce(target, 'null') || '|' || secondary::text from public.exercise_muscles where exercise_id = '0739'),
    'null|[]');

  raise exception 'ROLLBACK_TEST: exercise_muscle_no_load_upsert ok';
end $$;
