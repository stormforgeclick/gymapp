-- Corrections to the catalog's muscles, for muscle load in Progress. The
-- catalog often names the wrong primary muscle (a leg press "for the glutes")
-- or secondaries that barely work (the triceps in a lateral raise). The
-- catalog itself is not changed: a correction lives in its own row, and the
-- view exercise_muscles combines both. The app only reads the view.
--
-- exercise_muscle_corrections: one row per corrected catalog exercise, with
-- its corrected primary muscle (a catalog target). Its secondaries replace the
-- catalog's whole list: exercise_muscle_correction_secondaries, one row per
-- muscle (a catalog muscle group) with its weight, 0.5 or 0.25 for a minor one.
-- A correction without secondaries leaves only the primary muscle.
--
-- Like the rest of the catalog, everyone reads them (RLS on, public read) and
-- no client writes them. A correction changes with an UPDATE as the owner.

create table public.exercise_muscle_corrections (
  gymbro_exercise_id uuid primary key
    references public.gymbro_exercises (id) on delete cascade,
  target_id uuid not null references public.targets (id) on delete restrict,
  -- The family of exercises the correction belongs to (leg_press, back_pull…), for reviews.
  family text not null
);

create index exercise_muscle_corrections_target_id_idx
  on public.exercise_muscle_corrections (target_id);

create table public.exercise_muscle_correction_secondaries (
  gymbro_exercise_id uuid not null
    references public.exercise_muscle_corrections (gymbro_exercise_id) on delete cascade,
  muscle_group_id uuid not null references public.muscle_groups (id) on delete restrict,
  weight numeric not null
    constraint exercise_muscle_correction_secondaries_weight_check check (weight in (0.25, 0.5)),
  primary key (gymbro_exercise_id, muscle_group_id)
);

create index exercise_muscle_correction_secondaries_muscle_group_id_idx
  on public.exercise_muscle_correction_secondaries (muscle_group_id);

alter table public.exercise_muscle_corrections enable row level security;
alter table public.exercise_muscle_correction_secondaries enable row level security;

create policy "Public read exercise muscle corrections"
  on public.exercise_muscle_corrections for select using (true);
create policy "Public read exercise muscle correction secondaries"
  on public.exercise_muscle_correction_secondaries for select using (true);

-- The schema's default privileges give anon and authenticated everything: read only.
revoke all on public.exercise_muscle_corrections from anon, authenticated;
revoke all on public.exercise_muscle_correction_secondaries from anon, authenticated;
grant select on public.exercise_muscle_corrections to anon, authenticated;
grant select on public.exercise_muscle_correction_secondaries to anon, authenticated;

-- Every catalog exercise with its effective muscles, by their English names:
-- the corrected primary and secondaries when it has a correction, the catalog's
-- otherwise (each catalog secondary weighs 0.5). secondary is a JSON array of
-- {"muscle": name, "weight": 0.5 | 0.25}, the heaviest first, [] without any.
-- security_invoker: whoever reads it goes through the tables' RLS.
create view public.exercise_muscles with (security_invoker = true) as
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

-- The corrections, generated from the full catalog (supabase/seed.full.sql)
-- with the family rules of the first version (in the app, 2026-12-14), keyed
-- by the stable gymbro_exercises.exercise_id: a database without one of these
-- exercises skips it. Primary muscles are catalog targets: quads, hamstrings,
-- adductors, delts (shoulders), triceps, biceps; pulls keep their catalog
-- target (lats or upper back). Each family's secondaries are below.
insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
select ge.id, t.id, c.family
  from (values
    -- back_pull: 63
    ('0974', 'lats', 'back_pull'), -- band close-grip pulldown
    ('3117', 'lats', 'back_pull'), -- band fixed back close grip pulldown
    ('1013', 'lats', 'back_pull'), -- band underhand pulldown
    ('0027', 'upper back', 'back_pull'), -- barbell bent over row
    ('0049', 'upper back', 'back_pull'), -- barbell incline row
    ('0064', 'upper back', 'back_pull'), -- barbell one arm bent over row
    ('3017', 'upper back', 'back_pull'), -- barbell pendlay row
    ('0118', 'upper back', 'back_pull'), -- barbell reverse grip bent over row
    ('1317', 'upper back', 'back_pull'), -- barbell reverse grip incline bench row
    ('3156', 'upper back', 'back_pull'), -- bodyweight standing close-grip one arm row
    ('3158', 'upper back', 'back_pull'), -- bodyweight standing close-grip row
    ('3162', 'upper back', 'back_pull'), -- bodyweight standing one arm row
    ('3161', 'upper back', 'back_pull'), -- bodyweight standing one arm row (with towel)
    ('0159', 'upper back', 'back_pull'), -- cable decline seated wide-grip row
    ('0160', 'upper back', 'back_pull'), -- cable floor seated wide-grip row
    ('0177', 'lats', 'back_pull'), -- cable lateral pulldown (with rope attachment)
    ('2616', 'lats', 'back_pull'), -- cable lateral pulldown with v-bar
    ('0180', 'upper back', 'back_pull'), -- cable low seated row
    ('0189', 'upper back', 'back_pull'), -- cable one arm bent over row
    ('3563', 'lats', 'back_pull'), -- cable one arm pulldown
    ('1319', 'upper back', 'back_pull'), -- cable palm rotational row
    ('0198', 'lats', 'back_pull'), -- cable pulldown
    ('0197', 'lats', 'back_pull'), -- cable pulldown (pro lat bar)
    ('0208', 'upper back', 'back_pull'), -- cable reverse-grip straight back seated high row
    ('1320', 'upper back', 'back_pull'), -- cable rope crossover seated row
    ('1321', 'upper back', 'back_pull'), -- cable rope elevated seated row
    ('1323', 'upper back', 'back_pull'), -- cable rope seated row
    ('0214', 'upper back', 'back_pull'), -- cable seated one arm alternate row
    ('0861', 'upper back', 'back_pull'), -- cable seated row
    ('0218', 'upper back', 'back_pull'), -- cable seated wide-grip row
    ('0245', 'lats', 'back_pull'), -- cable underhand pulldown
    ('0248', 'upper back', 'back_pull'), -- cambered bar lying row
    ('0293', 'upper back', 'back_pull'), -- dumbbell bent over row
    ('0292', 'upper back', 'back_pull'), -- dumbbell one arm bent-over row
    ('1329', 'upper back', 'back_pull'), -- dumbbell palm rotational bent over row
    ('1331', 'upper back', 'back_pull'), -- dumbbell reverse grip incline bench two arm row
    ('2327', 'upper back', 'back_pull'), -- dumbbell reverse grip row (female)
    ('1344', 'upper back', 'back_pull'), -- ez bar reverse grip bent over row
    ('0499', 'upper back', 'back_pull'), -- inverted row
    ('2300', 'upper back', 'back_pull'), -- inverted row bent knees
    ('2298', 'upper back', 'back_pull'), -- inverted row on bench
    ('0497', 'upper back', 'back_pull'), -- inverted row v. 2
    ('0498', 'upper back', 'back_pull'), -- inverted row with straps
    ('0522', 'upper back', 'back_pull'), -- kettlebell alternating row
    ('0541', 'upper back', 'back_pull'), -- kettlebell one arm row
    ('1345', 'upper back', 'back_pull'), -- kettlebell two arm row
    ('0571', 'upper back', 'back_pull'), -- lever alternating narrow grip seated row
    ('0574', 'upper back', 'back_pull'), -- lever bent over row
    ('3200', 'upper back', 'back_pull'), -- lever bent-over row with v-bar
    ('0588', 'upper back', 'back_pull'), -- lever narrow grip seated row
    ('0589', 'upper back', 'back_pull'), -- lever one arm bent over row
    ('1348', 'upper back', 'back_pull'), -- lever reverse grip vertical row
    ('1349', 'upper back', 'back_pull'), -- lever reverse t-bar row
    ('1350', 'upper back', 'back_pull'), -- lever seated row
    ('0606', 'upper back', 'back_pull'), -- lever t bar row
    ('1351', 'upper back', 'back_pull'), -- lever t-bar reverse grip row
    ('1313', 'upper back', 'back_pull'), -- lever unilateral row
    ('1773', 'upper back', 'back_pull'), -- one arm towel row
    ('0673', 'lats', 'back_pull'), -- reverse grip machine lat pulldown
    ('0678', 'lats', 'back_pull'), -- rocky pull-up pulldown
    ('1359', 'upper back', 'back_pull'), -- smith bent over row
    ('1360', 'upper back', 'back_pull'), -- smith one arm row
    ('1361', 'upper back', 'back_pull'), -- smith reverse grip bent over row
    -- biceps_curl: 80
    ('0968', 'biceps', 'biceps_curl'), -- band alternating biceps curl
    ('0976', 'biceps', 'biceps_curl'), -- band concentration curl
    ('0023', 'biceps', 'biceps_curl'), -- barbell alternate biceps curl
    ('2407', 'biceps', 'biceps_curl'), -- barbell biceps curl (with arm blaster)
    ('0031', 'biceps', 'biceps_curl'), -- barbell curl
    ('0038', 'biceps', 'biceps_curl'), -- barbell drag curl
    ('0059', 'biceps', 'biceps_curl'), -- barbell lying preacher curl
    ('0070', 'biceps', 'biceps_curl'), -- barbell preacher curl
    ('0072', 'biceps', 'biceps_curl'), -- barbell prone incline curl
    ('0089', 'biceps', 'biceps_curl'), -- barbell seated close-grip concentration curl
    ('0106', 'biceps', 'biceps_curl'), -- barbell standing close grip curl
    ('2414', 'biceps', 'biceps_curl'), -- barbell standing concentration curl
    ('1629', 'biceps', 'biceps_curl'), -- barbell standing wide grip biceps curl
    ('1770', 'biceps', 'biceps_curl'), -- biceps leg concentration curl
    ('1769', 'biceps', 'biceps_curl'), -- bodyweight side lying biceps curl
    ('1630', 'biceps', 'biceps_curl'), -- cable close grip curl
    ('1631', 'biceps', 'biceps_curl'), -- cable concentration curl
    ('0868', 'biceps', 'biceps_curl'), -- cable curl
    ('1632', 'biceps', 'biceps_curl'), -- cable drag curl
    ('1634', 'biceps', 'biceps_curl'), -- cable lying bicep curl
    ('0182', 'biceps', 'biceps_curl'), -- cable lying close-grip curl
    ('0190', 'biceps', 'biceps_curl'), -- cable one arm curl
    ('1633', 'biceps', 'biceps_curl'), -- cable one arm preacher curl
    ('0195', 'biceps', 'biceps_curl'), -- cable preacher curl
    ('1641', 'biceps', 'biceps_curl'), -- cable seated curl
    ('1642', 'biceps', 'biceps_curl'), -- cable seated one arm concentration curl
    ('0229', 'biceps', 'biceps_curl'), -- cable standing inner curl
    ('1645', 'biceps', 'biceps_curl'), -- cable two arm curl on incline bench
    ('0285', 'biceps', 'biceps_curl'), -- dumbbell alternate biceps curl
    ('2403', 'biceps', 'biceps_curl'), -- dumbbell alternate biceps curl (with arm blaster)
    ('1647', 'biceps', 'biceps_curl'), -- dumbbell alternate preacher curl
    ('1650', 'biceps', 'biceps_curl'), -- dumbbell alternating seated bicep curl on exercise ball
    ('1653', 'biceps', 'biceps_curl'), -- dumbbell bicep curl with stork stance
    ('0294', 'biceps', 'biceps_curl'), -- dumbbell biceps curl
    ('2401', 'biceps', 'biceps_curl'), -- dumbbell biceps curl (with arm blaster)
    ('0297', 'biceps', 'biceps_curl'), -- dumbbell concentration curl
    ('1664', 'biceps', 'biceps_curl'), -- dumbbell high curl
    ('0315', 'biceps', 'biceps_curl'), -- dumbbell incline biceps curl
    ('0318', 'biceps', 'biceps_curl'), -- dumbbell incline curl
    ('0317', 'biceps', 'biceps_curl'), -- dumbbell incline curl v. 2
    ('0322', 'biceps', 'biceps_curl'), -- dumbbell incline inner biceps curl
    ('1660', 'biceps', 'biceps_curl'), -- dumbbell kneeling bicep curl exercise ball
    ('1661', 'biceps', 'biceps_curl'), -- dumbbell lying supine biceps curl
    ('0350', 'biceps', 'biceps_curl'), -- dumbbell lying supine curl
    ('1662', 'biceps', 'biceps_curl'), -- dumbbell lying wide curl
    ('0353', 'biceps', 'biceps_curl'), -- dumbbell one arm concentration curl (on stability ball)
    ('1665', 'biceps', 'biceps_curl'), -- dumbbell one arm prone curl
    ('1668', 'biceps', 'biceps_curl'), -- dumbbell one arm seated bicep curl on exercise ball
    ('1670', 'biceps', 'biceps_curl'), -- dumbbell one arm standing curl
    ('0372', 'biceps', 'biceps_curl'), -- dumbbell preacher curl
    ('1673', 'biceps', 'biceps_curl'), -- dumbbell preacher curl over exercise ball
    ('0374', 'biceps', 'biceps_curl'), -- dumbbell prone incline curl
    ('1677', 'biceps', 'biceps_curl'), -- dumbbell seated bicep curl
    ('0390', 'biceps', 'biceps_curl'), -- dumbbell seated biceps curl (on stability ball)
    ('0391', 'biceps', 'biceps_curl'), -- dumbbell seated curl
    ('0393', 'biceps', 'biceps_curl'), -- dumbbell seated inner biceps curl
    ('0402', 'biceps', 'biceps_curl'), -- dumbbell seated preacher curl
    ('0416', 'biceps', 'biceps_curl'), -- dumbbell standing biceps curl
    ('0418', 'biceps', 'biceps_curl'), -- dumbbell standing concentration curl
    ('2321', 'biceps', 'biceps_curl'), -- dumbbell standing inner biceps curl v. 2
    ('0421', 'biceps', 'biceps_curl'), -- dumbbell standing one arm concentration curl
    ('0422', 'biceps', 'biceps_curl'), -- dumbbell standing one arm curl (over incline bench)
    ('1680', 'biceps', 'biceps_curl'), -- dumbbell standing one arm curl over incline bench
    ('0428', 'biceps', 'biceps_curl'), -- dumbbell standing preacher curl
    ('1682', 'biceps', 'biceps_curl'), -- ez bar seated close grip concentration curl
    ('1627', 'biceps', 'biceps_curl'), -- ez barbell close grip preacher curl
    ('0446', 'biceps', 'biceps_curl'), -- ez barbell close-grip curl
    ('0447', 'biceps', 'biceps_curl'), -- ez barbell curl
    ('1458', 'biceps', 'biceps_curl'), -- ez barbell seated curls
    ('0454', 'biceps', 'biceps_curl'), -- ez barbell spider curl
    ('1628', 'biceps', 'biceps_curl'), -- ez barbell spider curl
    ('2404', 'biceps', 'biceps_curl'), -- ez-bar biceps curl (with arm blaster)
    ('2741', 'biceps', 'biceps_curl'), -- ez-barbell standing wide grip biceps curl
    ('0575', 'biceps', 'biceps_curl'), -- lever bicep curl
    ('0592', 'biceps', 'biceps_curl'), -- lever preacher curl
    ('1614', 'biceps', 'biceps_curl'), -- lever preacher curl v. 2
    ('3123', 'biceps', 'biceps_curl'), -- resistance band seated biceps curl
    ('1683', 'biceps', 'biceps_curl'), -- smith machine bicep curl
    ('0847', 'biceps', 'biceps_curl'), -- weighted seated bicep curl (on stability ball)
    ('0853', 'biceps', 'biceps_curl'), -- weighted standing curl
    -- hack_squat: 4
    ('0046', 'quads', 'hack_squat'), -- barbell hack squat
    ('0741', 'quads', 'hack_squat'), -- sled closer hack squat
    ('0743', 'quads', 'hack_squat'), -- sled hack squat
    ('0755', 'quads', 'hack_squat'), -- smith hack squat
    -- hip_adduction: 3
    ('0168', 'adductors', 'hip_adduction'), -- cable hip adduction
    ('0598', 'adductors', 'hip_adduction'), -- lever seated hip adduction
    ('3667', 'adductors', 'hip_adduction'), -- side lying hip adduction (male)
    -- lateral_raise: 12
    ('0178', 'delts', 'lateral_raise'), -- cable lateral raise
    ('0192', 'delts', 'lateral_raise'), -- cable one arm lateral raise
    ('0311', 'delts', 'lateral_raise'), -- dumbbell full can lateral raise
    ('0323', 'delts', 'lateral_raise'), -- dumbbell incline one arm lateral raise
    ('0334', 'delts', 'lateral_raise'), -- dumbbell lateral raise
    ('0355', 'delts', 'lateral_raise'), -- dumbbell one arm lateral raise
    ('0356', 'delts', 'lateral_raise'), -- dumbbell one arm lateral raise with support
    ('2317', 'delts', 'lateral_raise'), -- dumbbell seated bent arm lateral raise
    ('0396', 'delts', 'lateral_raise'), -- dumbbell seated lateral raise
    ('0395', 'delts', 'lateral_raise'), -- dumbbell seated lateral raise v. 2
    ('3237', 'delts', 'lateral_raise'), -- landmine lateral raise
    ('0584', 'delts', 'lateral_raise'), -- lever lateral raise
    -- leg_curl: 5
    ('0582', 'hamstrings', 'leg_curl'), -- lever kneeling leg curl
    ('0586', 'hamstrings', 'leg_curl'), -- lever lying leg curl
    ('3195', 'hamstrings', 'leg_curl'), -- lever lying two-one leg curl
    ('0599', 'hamstrings', 'leg_curl'), -- lever seated leg curl
    ('0795', 'hamstrings', 'leg_curl'), -- standing single leg curl
    -- leg_extension: 2
    ('0585', 'quads', 'leg_extension'), -- lever leg extension
    ('3007', 'quads', 'leg_extension'), -- resistance band leg extension
    -- leg_press: 9
    ('2287', 'quads', 'leg_press'), -- lever alternate leg press
    ('2611', 'quads', 'leg_press'), -- lever horizontal one leg press
    ('1425', 'quads', 'leg_press'), -- sled 45 degrees one leg press
    ('1463', 'quads', 'leg_press'), -- sled 45° leg press (side pov)
    ('0739', 'quads', 'leg_press'), -- sled 45в° leg press
    ('1464', 'quads', 'leg_press'), -- sled 45в° leg press (back pov)
    ('0740', 'quads', 'leg_press'), -- sled 45в° leg wide press
    ('0744', 'quads', 'leg_press'), -- sled lying squat
    ('0760', 'quads', 'leg_press'), -- smith leg press
    -- romanian_deadlift: 8
    ('1009', 'hamstrings', 'romanian_deadlift'), -- band stiff leg deadlift
    ('1023', 'hamstrings', 'romanian_deadlift'), -- band straight back stiff leg deadlift
    ('1010', 'hamstrings', 'romanian_deadlift'), -- band straight leg deadlift
    ('0085', 'hamstrings', 'romanian_deadlift'), -- barbell romanian deadlift
    ('0116', 'hamstrings', 'romanian_deadlift'), -- barbell straight leg deadlift
    ('1459', 'hamstrings', 'romanian_deadlift'), -- dumbbell romanian deadlift
    ('0432', 'hamstrings', 'romanian_deadlift'), -- dumbbell stiff leg deadlift
    ('0434', 'hamstrings', 'romanian_deadlift'), -- dumbbell straight leg deadlift
    -- triceps_isolation: 73
    ('0018', 'triceps', 'triceps_isolation'), -- assisted standing triceps extension (with towel)
    ('0998', 'triceps', 'triceps_isolation'), -- band side triceps extension
    ('1720', 'triceps', 'triceps_isolation'), -- barbell lying back of the head tricep extension
    ('0056', 'triceps', 'triceps_isolation'), -- barbell lying close-grip triceps extension
    ('0057', 'triceps', 'triceps_isolation'), -- barbell lying extension
    ('0061', 'triceps', 'triceps_isolation'), -- barbell lying triceps extension
    ('0060', 'triceps', 'triceps_isolation'), -- barbell lying triceps extension skull crusher
    ('1721', 'triceps', 'triceps_isolation'), -- barbell reverse grip skullcrusher
    ('1718', 'triceps', 'triceps_isolation'), -- barbell seated close grip behind neck triceps extension
    ('0092', 'triceps', 'triceps_isolation'), -- barbell seated overhead triceps extension
    ('0109', 'triceps', 'triceps_isolation'), -- barbell standing overhead triceps extension
    ('1771', 'triceps', 'triceps_isolation'), -- bodyweight kneeling triceps extension
    ('0149', 'triceps', 'triceps_isolation'), -- cable alternate triceps extension
    ('0152', 'triceps', 'triceps_isolation'), -- cable concentration extension (on knee)
    ('1722', 'triceps', 'triceps_isolation'), -- cable high pulley overhead tricep extension
    ('0173', 'triceps', 'triceps_isolation'), -- cable incline triceps extension
    ('0860', 'triceps', 'triceps_isolation'), -- cable kickback
    ('0176', 'triceps', 'triceps_isolation'), -- cable kneeling triceps extension
    ('0186', 'triceps', 'triceps_isolation'), -- cable lying triceps extension v. 2
    ('1723', 'triceps', 'triceps_isolation'), -- cable one arm tricep pushdown
    ('0194', 'triceps', 'triceps_isolation'), -- cable overhead triceps extension (rope attachment)
    ('0201', 'triceps', 'triceps_isolation'), -- cable pushdown
    ('0200', 'triceps', 'triceps_isolation'), -- cable pushdown (with rope attachment)
    ('2406', 'triceps', 'triceps_isolation'), -- cable reverse grip triceps pushdown (sz-bar) (with arm blaster)
    ('0207', 'triceps', 'triceps_isolation'), -- cable reverse-grip pushdown
    ('1724', 'triceps', 'triceps_isolation'), -- cable rope high pulley overhead tricep extension
    ('1725', 'triceps', 'triceps_isolation'), -- cable rope incline tricep extension
    ('1726', 'triceps', 'triceps_isolation'), -- cable rope lying on floor tricep extension
    ('0231', 'triceps', 'triceps_isolation'), -- cable standing one arm triceps extension
    ('1727', 'triceps', 'triceps_isolation'), -- cable standing reverse grip one arm overhead tricep extension
    ('0241', 'triceps', 'triceps_isolation'), -- cable triceps pushdown (v-bar)
    ('2405', 'triceps', 'triceps_isolation'), -- cable triceps pushdown (v-bar) (with arm blaster)
    ('1728', 'triceps', 'triceps_isolation'), -- cable two arm tricep kickback
    ('0306', 'triceps', 'triceps_isolation'), -- dumbbell decline triceps extension
    ('0330', 'triceps', 'triceps_isolation'), -- dumbbell incline triceps extension
    ('1733', 'triceps', 'triceps_isolation'), -- dumbbell incline two arm extension
    ('0333', 'triceps', 'triceps_isolation'), -- dumbbell kickback
    ('1734', 'triceps', 'triceps_isolation'), -- dumbbell kickbacks on exercise ball
    ('1729', 'triceps', 'triceps_isolation'), -- dumbbell lying alternate extension
    ('0337', 'triceps', 'triceps_isolation'), -- dumbbell lying extension (across face)
    ('0344', 'triceps', 'triceps_isolation'), -- dumbbell lying one arm pronated triceps extension
    ('0346', 'triceps', 'triceps_isolation'), -- dumbbell lying one arm supinated triceps extension
    ('1735', 'triceps', 'triceps_isolation'), -- dumbbell lying single extension
    ('0351', 'triceps', 'triceps_isolation'), -- dumbbell lying triceps extension
    ('1736', 'triceps', 'triceps_isolation'), -- dumbbell one arm french press on exercise ball
    ('0354', 'triceps', 'triceps_isolation'), -- dumbbell one arm kickback
    ('0362', 'triceps', 'triceps_isolation'), -- dumbbell one arm triceps extension (on bench)
    ('0373', 'triceps', 'triceps_isolation'), -- dumbbell pronate-grip triceps extension
    ('0389', 'triceps', 'triceps_isolation'), -- dumbbell seated bench extension
    ('1730', 'triceps', 'triceps_isolation'), -- dumbbell seated bent over alternate kickback
    ('1737', 'triceps', 'triceps_isolation'), -- dumbbell seated bent over triceps extension
    ('0394', 'triceps', 'triceps_isolation'), -- dumbbell seated kickback
    ('0398', 'triceps', 'triceps_isolation'), -- dumbbell seated one arm kickback
    ('1738', 'triceps', 'triceps_isolation'), -- dumbbell seated reverse grip one arm overhead tricep extension
    ('2188', 'triceps', 'triceps_isolation'), -- dumbbell seated triceps extension
    ('1739', 'triceps', 'triceps_isolation'), -- dumbbell standing alternating tricep kickback
    ('1740', 'triceps', 'triceps_isolation'), -- dumbbell standing bent over one arm triceps extension
    ('1741', 'triceps', 'triceps_isolation'), -- dumbbell standing bent over two arm triceps extension
    ('0420', 'triceps', 'triceps_isolation'), -- dumbbell standing kickback
    ('0423', 'triceps', 'triceps_isolation'), -- dumbbell standing one arm extension
    ('0430', 'triceps', 'triceps_isolation'), -- dumbbell standing triceps extension
    ('1742', 'triceps', 'triceps_isolation'), -- dumbbell tricep kickback with stork stance
    ('2189', 'triceps', 'triceps_isolation'), -- dumbbells seated triceps extension
    ('1746', 'triceps', 'triceps_isolation'), -- exercise ball supine triceps extension
    ('1747', 'triceps', 'triceps_isolation'), -- ez bar french press on exercise ball
    ('1748', 'triceps', 'triceps_isolation'), -- ez bar lying close grip triceps extension behind head
    ('1749', 'triceps', 'triceps_isolation'), -- ez bar standing french press
    ('2186', 'triceps', 'triceps_isolation'), -- ez barbell decline triceps extension
    ('0449', 'triceps', 'triceps_isolation'), -- ez barbell incline triceps extension
    ('0453', 'triceps', 'triceps_isolation'), -- ez barbell seated triceps extension
    ('0607', 'triceps', 'triceps_isolation'), -- lever triceps extension
    ('0637', 'triceps', 'triceps_isolation'), -- olympic barbell triceps extension
    ('1752', 'triceps', 'triceps_isolation') -- smith machine incline tricep extension
  ) as c (exercise_id, target, family)
  join public.gymbro_exercises ge on ge.exercise_id = c.exercise_id
  join public.targets t on t.name_en = c.target;

-- Secondaries per family (catalog muscle groups); a family not listed keeps
-- only its primary muscle (leg_extension, leg_curl, hip_adduction, triceps_isolation).
insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
select c.gymbro_exercise_id, mg.id, f.weight
  from public.exercise_muscle_corrections c
  join (values
    ('leg_press', 'glutes', 0.5),
    ('leg_press', 'hamstrings', 0.25),
    ('hack_squat', 'glutes', 0.5),
    ('romanian_deadlift', 'glutes', 0.5),
    ('romanian_deadlift', 'lower back', 0.25),
    ('lateral_raise', 'traps', 0.25),
    ('biceps_curl', 'forearms', 0.25),
    ('back_pull', 'biceps', 0.5),
    ('back_pull', 'forearms', 0.25)
  ) as f (family, muscle, weight) on f.family = c.family
  join public.muscle_groups mg on mg.name_en = f.muscle;

-- The inserts above match catalog names exactly and skip what doesn't match;
-- a name missing from this catalog must stop the migration instead of
-- silently leaving exercises uncorrected or without a secondary.
-- A fresh database (local, CI) runs the migrations before the seed, so its
-- catalog is still empty here: no targets and no exercises. Nothing to check
-- then; the seed brings the corrected state.
do $$
declare
  missing text;
begin
  if not exists (select 1 from public.targets)
     and not exists (select 1 from public.gymbro_exercises) then
    return;
  end if;

  select string_agg(n, ', ') into missing
    from unnest(array['adductors', 'biceps', 'delts', 'hamstrings', 'lats', 'quads', 'triceps', 'upper back']) as n
   where not exists (select 1 from public.targets t where t.name_en = n);
  if missing is not null then
    raise exception 'exercise muscle corrections: catalog targets not found: %', missing;
  end if;

  select string_agg(n, ', ') into missing
    from unnest(array['glutes', 'hamstrings', 'lower back', 'traps', 'forearms', 'biceps']) as n
   where not exists (select 1 from public.muscle_groups mg where mg.name_en = n);
  if missing is not null then
    raise exception 'exercise muscle corrections: catalog muscle groups not found: %', missing;
  end if;
end;
$$;
