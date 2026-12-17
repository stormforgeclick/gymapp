-- The muscle audit: 880 corrections from a review of every catalog exercise
-- (1324), replacing the per-family rules of 20261220100000. Review rules: the
-- primary muscle is the prime mover (a catalog target); a secondary weighs 0.5
-- for a significant synergist and 0.25 for a minor one; stabilizers and
-- secondaries of the primary's own group are left out; stretches and mobility
-- drills don't count (no target, see 20261221100000_exercise_muscle_no_load.sql);
-- cardio keeps its target and has no secondaries. 785 rows change what counts,
-- 95 only clean the data (same count). family is the audit group of each row.
--
-- Keyed by the stable gymbro_exercises.exercise_id: a database without one of
-- these exercises skips it. Each listed exercise gets its target (null = "no
-- cuenta") and family, and exactly the listed secondaries (its earlier ones are
-- deleted first, so a correction that becomes "no cuenta" has none when its
-- target goes null: the triggers of 20261221100000 require that order).
-- Corrected exercises not listed here keep their correction untouched.
--
-- Rollback: supabase/rollbacks/20261221_undo_exercise_muscle_audit_data.sql.

create temporary table audit_corrections (
  exercise_id text primary key,
  target text,
  family text not null,
  secondary jsonb not null -- {"muscle group name": weight}
);

insert into audit_corrections (exercise_id, target, family, secondary)
values
    ('0001', 'abs', 'audit_abdomen', '{}'), -- 3/4 sit-up
    ('0002', 'abs', 'audit_abdomen', '{}'), -- 45° side bend
    ('0003', 'abs', 'audit_abdomen', '{}'), -- air bike
    ('0006', 'abs', 'audit_abdomen', '{}'), -- alternate heel touchers
    ('3204', 'abs', 'audit_abdomen', '{}'), -- arms overhead full sit-up (male)
    ('0012', 'abs', 'audit_abdomen', '{}'), -- assisted lying leg raise with lateral throw down
    ('0013', 'abs', 'audit_abdomen', '{}'), -- assisted lying leg raise with throw down
    ('0014', 'abs', 'audit_abdomen', '{}'), -- assisted motion russian twist
    ('1758', 'abs', 'audit_abdomen', '{}'), -- assisted sit-up
    ('0969', 'abs', 'audit_abdomen', '{}'), -- band alternating v-up
    ('0972', 'abs', 'audit_abdomen', '{}'), -- band bicycle crunch
    ('0979', 'abs', 'audit_abdomen', '{}'), -- band horizontal pallof press
    ('0981', 'abs', 'audit_abdomen', '{}'), -- band jack knife sit-up
    ('0985', 'abs', 'audit_abdomen', '{}'), -- band kneeling twisting crunch
    ('1002', 'abs', 'audit_abdomen', '{}'), -- band lying straight leg raise
    ('0992', 'abs', 'audit_abdomen', '{}'), -- band push sit-up
    ('1011', 'abs', 'audit_abdomen', '{}'), -- band seated twist
    ('1005', 'abs', 'audit_abdomen', '{}'), -- band standing crunch
    ('1007', 'abs', 'audit_abdomen', '{}'), -- band standing twisting crunch
    ('1014', 'abs', 'audit_abdomen', '{}'), -- band v-up
    ('1015', 'abs', 'audit_abdomen', '{}'), -- band vertical pallof press
    ('0094', 'abs', 'audit_abdomen', '{}'), -- barbell seated twist
    ('0096', 'abs', 'audit_abdomen', '{}'), -- barbell side bent v. 2
    ('2799', 'abs', 'audit_abdomen', '{}'), -- barbell sitted alternate leg raise
    ('2800', 'abs', 'audit_abdomen', '{}'), -- barbell sitted alternate leg raise (female)
    ('0112', 'abs', 'audit_abdomen', '{}'), -- barbell standing twist
    ('3544', 'abs', 'audit_abdomen', '{}'), -- bodyweight incline side plank
    ('0138', 'abs', 'audit_abdomen', '{}'), -- bottoms-up
    ('2466', 'abs', 'audit_abdomen', '{}'), -- bridge - mountain climber (cross body)
    ('0870', 'abs', 'audit_abdomen', '{}'), -- butt-ups
    ('0174', 'abs', 'audit_abdomen', '{}'), -- cable judo flip
    ('0175', 'abs', 'audit_abdomen', '{}'), -- cable kneeling crunch
    ('0873', 'abs', 'audit_abdomen', '{}'), -- cable reverse crunch
    ('0211', 'abs', 'audit_abdomen', '{}'), -- cable russian twists (on stability ball)
    ('0212', 'abs', 'audit_abdomen', '{}'), -- cable seated crunch
    ('2399', 'abs', 'audit_abdomen', '{}'), -- cable seated twist
    ('0222', 'abs', 'audit_abdomen', '{}'), -- cable side bend
    ('0221', 'abs', 'audit_abdomen', '{}'), -- cable side bend crunch (bosu ball)
    ('0223', 'abs', 'audit_abdomen', '{}'), -- cable side crunch
    ('0226', 'abs', 'audit_abdomen', '{}'), -- cable standing crunch
    ('0874', 'abs', 'audit_abdomen', '{}'), -- cable standing crunch (with rope attachment)
    ('0230', 'abs', 'audit_abdomen', '{}'), -- cable standing lift
    ('0242', 'abs', 'audit_abdomen', '{}'), -- cable tuck reverse crunch
    ('0243', 'abs', 'audit_abdomen', '{}'), -- cable twist
    ('0862', 'abs', 'audit_abdomen', '{}'), -- cable twist (up-down)
    ('2963', 'abs', 'audit_abdomen', '{}'), -- captains chair straight leg raise
    ('0260', 'abs', 'audit_abdomen', '{}'), -- cocoons
    ('1468', 'abs', 'audit_abdomen', '{}'), -- crab twist toe touch
    ('0262', 'abs', 'audit_abdomen', '{}'), -- cross body crunch
    ('0267', 'abs', 'audit_abdomen', '{}'), -- crunch (hands overhead)
    ('0272', 'abs', 'audit_abdomen', '{}'), -- crunch (on stability ball, arms straight)
    ('0271', 'abs', 'audit_abdomen', '{}'), -- crunch (on stability ball)
    ('0274', 'abs', 'audit_abdomen', '{}'), -- crunch floor
    ('3016', 'abs', 'audit_abdomen', '{}'), -- curl-up
    ('0276', 'abs', 'audit_abdomen', '{}'), -- dead bug
    ('0277', 'abs', 'audit_abdomen', '{}'), -- decline crunch
    ('0282', 'abs', 'audit_abdomen', '{}'), -- decline sit-up
    ('0407', 'abs', 'audit_abdomen', '{}'), -- dumbbell side bend
    ('0443', 'abs', 'audit_abdomen', '{}'), -- elbow-to-knee
    ('0456', 'abs', 'audit_abdomen', '{}'), -- flexion leg sit up (bent knee)
    ('0457', 'abs', 'audit_abdomen', '{}'), -- flexion leg sit up (straight arm)
    ('0459', 'abs', 'audit_abdomen', '{}'), -- flutter kicks
    ('2429', 'abs', 'audit_abdomen', '{}'), -- frog crunch
    ('0464', 'abs', 'audit_abdomen', '{}'), -- front plank with twist
    ('0469', 'abs', 'audit_abdomen', '{}'), -- groin crunch
    ('3202', 'abs', 'audit_abdomen', '{}'), -- half sit-up (male)
    ('0491', 'abs', 'audit_abdomen', '{}'), -- incline leg hip raise (leg straight)
    ('0495', 'abs', 'audit_abdomen', '{}'), -- incline twisting sit-up
    ('0507', 'abs', 'audit_abdomen', '{}'), -- jackknife sit-up
    ('0508', 'abs', 'audit_abdomen', '{}'), -- janda sit-up
    ('3640', 'abs', 'audit_abdomen', '{}'), -- knee touch crunch
    ('3239', 'abs', 'audit_abdomen', '{}'), -- kneeling plank tap shoulder (male)
    ('3419', 'abs', 'audit_abdomen', '{}'), -- l-sit on floor
    ('0570', 'abs', 'audit_abdomen', '{}'), -- leg pull in flat bench
    ('0583', 'abs', 'audit_abdomen', '{}'), -- lever kneeling twist
    ('1452', 'abs', 'audit_abdomen', '{}'), -- lever seated crunch
    ('0595', 'abs', 'audit_abdomen', '{}'), -- lever seated crunch (chest pad)
    ('3760', 'abs', 'audit_abdomen', '{}'), -- lever seated crunch v. 2
    ('0600', 'abs', 'audit_abdomen', '{}'), -- lever seated leg raise crunch
    ('2312', 'abs', 'audit_abdomen', '{}'), -- lying elbow to knee
    ('0620', 'abs', 'audit_abdomen', '{}'), -- lying leg raise flat bench
    ('0865', 'abs', 'audit_abdomen', '{}'), -- lying leg-hip raise
    ('0634', 'abs', 'audit_abdomen', '{}'), -- negative crunch
    ('1495', 'abs', 'audit_abdomen', '{}'), -- oblique crunch v. 2
    ('0635', 'abs', 'audit_abdomen', '{}'), -- oblique crunches floor
    ('0641', 'abs', 'audit_abdomen', '{}'), -- otis up
    ('3665', 'abs', 'audit_abdomen', '{}'), -- power point plank
    ('3203', 'abs', 'audit_abdomen', '{}'), -- prisoner half sit-up (male)
    ('1707', 'abs', 'audit_abdomen', '{}'), -- prone twist on stability ball
    ('0650', 'abs', 'audit_abdomen', '{}'), -- pull-in (on stability ball)
    ('3201', 'abs', 'audit_abdomen', '{}'), -- quarter sit-up
    ('0872', 'abs', 'audit_abdomen', '{}'), -- reverse crunch
    ('2206', 'abs', 'audit_abdomen', '{}'), -- roller reverse crunch
    ('0687', 'abs', 'audit_abdomen', '{}'), -- russian twist
    ('0689', 'abs', 'audit_abdomen', '{}'), -- seated leg raise
    ('0691', 'abs', 'audit_abdomen', '{}'), -- seated side crunch (wall)
    ('3699', 'abs', 'audit_abdomen', '{}'), -- shoulder tap
    ('0709', 'abs', 'audit_abdomen', '{}'), -- side hip (on parallel bars)
    ('0735', 'abs', 'audit_abdomen', '{}'), -- sit-up v. 2
    ('3679', 'abs', 'audit_abdomen', '{}'), -- sit-up with arms on chest
    ('0777', 'abs', 'audit_abdomen', '{}'), -- spell caster
    ('2297', 'abs', 'audit_abdomen', '{}'), -- stability ball crunch (full range hands behind head)
    ('0871', 'abs', 'audit_abdomen', '{}'), -- tuck crunch
    ('2802', 'abs', 'audit_abdomen', '{}'), -- twisted leg raise
    ('2801', 'abs', 'audit_abdomen', '{}'), -- twisted leg raise (female)
    ('3420', 'abs', 'audit_abdomen', '{}'), -- v-sit on floor
    ('0826', 'abs', 'audit_abdomen', '{}'), -- vertical leg raise (on parallel bars)
    ('0832', 'abs', 'audit_abdomen', '{}'), -- weighted crunch
    ('3670', 'abs', 'audit_abdomen', '{}'), -- weighted decline sit-up
    ('2135', 'abs', 'audit_abdomen', '{}'), -- weighted front plank
    ('0840', 'abs', 'audit_abdomen', '{}'), -- weighted overhead crunch (on stability ball)
    ('0846', 'abs', 'audit_abdomen', '{}'), -- weighted russian twist
    ('0845', 'abs', 'audit_abdomen', '{}'), -- weighted russian twist (legs up)
    ('2371', 'abs', 'audit_abdomen', '{}'), -- weighted russian twist v. 2
    ('0849', 'abs', 'audit_abdomen', '{}'), -- weighted seated twist (on stability ball)
    ('0850', 'abs', 'audit_abdomen', '{}'), -- weighted side bend (on stability ball)
    ('0597', 'abductors', 'audit_abduccion', '{}'), -- lever seated hip abduction
    ('3006', 'abductors', 'audit_abduccion', '{}'), -- resistance band seated hip abduction
    ('0710', 'abductors', 'audit_abduccion', '{}'), -- side hip abduction
    ('1427', 'abductors', 'audit_abduccion', '{}'), -- straight leg outer hip abductor
    ('0155', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable cross-over variation
    ('0158', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable decline fly
    ('0171', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable incline fly
    ('0170', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable incline fly (on stability ball)
    ('0179', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable low fly
    ('0185', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable lying fly
    ('0188', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable middle fly
    ('1262', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable one arm decline chest fly
    ('1263', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable one arm fly on exercise ball
    ('1264', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable one arm incline fly on exercise ball
    ('0227', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable standing fly
    ('1269', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable standing up straight crossovers
    ('1270', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- cable upper chest crossovers
    ('0302', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell decline fly
    ('1276', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell decline one arm fly
    ('0307', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell decline twist fly
    ('0308', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell fly
    ('1277', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell fly on exercise ball
    ('0319', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell incline fly
    ('1278', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell incline fly on exercise ball
    ('1279', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell incline one arm fly
    ('1280', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell incline one arm fly on exercise ball
    ('0331', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell incline twisted flyes
    ('1285', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell one arm bench fly
    ('1286', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell one arm chest fly on exercise ball
    ('1288', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell one arm fly on exercise ball
    ('1292', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- dumbbell one leg fly on exercise ball
    ('0458', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- floor fly (with barbell)
    ('3234', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- hyght dumbbell fly
    ('0596', 'pectorals', 'audit_aperturas_pec_deck', '{"shoulders": 0.25}'), -- lever seated fly
    ('0067', 'glutes', 'audit_arrancada', '{"hamstrings": 0.5, "quadriceps": 0.25, "shoulders": 0.25, "traps": 0.25, "forearms": 0.25}'), -- barbell one arm snatch
    ('3888', 'glutes', 'audit_arrancada', '{"hamstrings": 0.5, "quadriceps": 0.25, "shoulders": 0.25, "traps": 0.25, "forearms": 0.25}'), -- dumbbell one arm snatch
    ('0529', 'glutes', 'audit_arrancada', '{"hamstrings": 0.5, "quadriceps": 0.25, "shoulders": 0.25, "traps": 0.25, "forearms": 0.25}'), -- kettlebell double snatch
    ('0542', 'glutes', 'audit_arrancada', '{"hamstrings": 0.5, "quadriceps": 0.25, "shoulders": 0.25, "traps": 0.25, "forearms": 0.25}'), -- kettlebell one arm snatch
    ('3297', 'upper back', 'audit_back_lever', '{"biceps": 0.5, "core": 0.5, "forearms": 0.25}'), -- back lever
    ('3303', 'abs', 'audit_bandera', '{"shoulders": 0.5, "lats": 0.5}'), -- flag
    ('0524', 'abs', 'audit_bent_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- kettlebell bent press
    ('0980', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- band bent-over hip extension
    ('0991', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- band pull through
    ('0196', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- cable pull through (with rope)
    ('0549', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- kettlebell swing
    ('0593', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- lever reverse hyperextension
    ('0675', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- reverse hyper extension (on stability ball)
    ('1423', 'glutes', 'audit_bisagra_hiperextension_inversa_swing', '{"hamstrings": 0.5, "lower back": 0.25}'), -- reverse hyper on flat bench
    ('3220', 'cardiovascular system', 'audit_cardio', '{}'), -- astride jumps (male)
    ('3672', 'cardiovascular system', 'audit_cardio', '{}'), -- back and forth step
    ('3360', 'cardiovascular system', 'audit_cardio', '{}'), -- bear crawl
    ('1160', 'cardiovascular system', 'audit_cardio', '{}'), -- burpee
    ('2331', 'cardiovascular system', 'audit_cardio', '{}'), -- cycle cross trainer
    ('1201', 'cardiovascular system', 'audit_cardio', '{}'), -- dumbbell burpee
    ('2139', 'cardiovascular system', 'audit_cardio', '{}'), -- hands bike
    ('3636', 'cardiovascular system', 'audit_cardio', '{}'), -- high knee against wall
    ('0501', 'cardiovascular system', 'audit_cardio', '{}'), -- jack burpee
    ('3224', 'cardiovascular system', 'audit_cardio', '{}'), -- jack jump (male)
    ('2612', 'cardiovascular system', 'audit_cardio', '{}'), -- jump rope
    ('0630', 'cardiovascular system', 'audit_cardio', '{}'), -- mountain climber
    ('3638', 'cardiovascular system', 'audit_cardio', '{}'), -- push to run
    ('0685', 'cardiovascular system', 'audit_cardio', '{}'), -- run
    ('0684', 'cardiovascular system', 'audit_cardio', '{}'), -- run (equipment)
    ('3219', 'cardiovascular system', 'audit_cardio', '{}'), -- scissor jumps (male)
    ('3222', 'cardiovascular system', 'audit_cardio', '{}'), -- semi squat jump (male)
    ('3656', 'cardiovascular system', 'audit_cardio', '{}'), -- short stride run
    ('3361', 'cardiovascular system', 'audit_cardio', '{}'), -- skater hops
    ('2142', 'cardiovascular system', 'audit_cardio', '{}'), -- ski ergometer
    ('3671', 'cardiovascular system', 'audit_cardio', '{}'), -- ski step
    ('3223', 'cardiovascular system', 'audit_cardio', '{}'), -- star jump (male)
    ('2138', 'cardiovascular system', 'audit_cardio', '{}'), -- stationary bike run v. 3
    ('0798', 'cardiovascular system', 'audit_cardio', '{}'), -- stationary bike walk
    ('3318', 'cardiovascular system', 'audit_cardio', '{}'), -- swing 360
    ('2141', 'cardiovascular system', 'audit_cardio', '{}'), -- walk elliptical cross trainer
    ('3655', 'cardiovascular system', 'audit_cardio', '{}'), -- walking high knees lunge
    ('3666', 'cardiovascular system', 'audit_cardio', '{}'), -- walking on incline treadmill
    ('2311', 'cardiovascular system', 'audit_cardio', '{}'), -- walking on stepmill
    ('0858', 'cardiovascular system', 'audit_cardio', '{}'), -- wind sprints
    ('0525', 'glutes', 'audit_cargada_bottoms_up', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.5}'), -- kettlebell bottoms up clean from the hang position
    ('0295', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- dumbbell clean
    ('0518', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- kettlebell alternating hang clean
    ('0526', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- kettlebell double alternating hang clean
    ('0535', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- kettlebell hang clean
    ('0552', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- kettlebell two arm clean
    ('0648', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- power clean
    ('0776', 'glutes', 'audit_cargada_tiron', '{"hamstrings": 0.5, "quadriceps": 0.25, "traps": 0.25, "forearms": 0.25}'), -- snatch pull
    ('0537', 'delts', 'audit_cargada_y_envion', '{"triceps": 0.5, "glutes": 0.5, "hamstrings": 0.25}'), -- kettlebell one arm clean and jerk
    ('2355', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- arm slingers hanging bent knee legs
    ('2333', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- arm slingers hanging straight legs
    ('0011', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- assisted hanging knee raise
    ('0010', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- assisted hanging knee raise with throw down
    ('1764', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging leg hip raise
    ('0472', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging leg raise
    ('1761', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging oblique knee raise
    ('0473', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging pike
    ('0474', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging straight leg hip raise
    ('0475', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging straight leg raise
    ('0476', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- hanging straight twisting leg hip raise
    ('0532', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- kettlebell figure 8
    ('0807', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- suspended reverse crunch
    ('0866', 'abs', 'audit_colgado', '{"forearms": 0.25}'), -- weighted hanging leg-hip raise
    ('0299', 'delts', 'audit_cuban_press', '{"traps": 0.25, "triceps": 0.25}'), -- dumbbell cuban press
    ('2136', 'delts', 'audit_cuban_press', '{"traps": 0.25, "triceps": 0.25}'), -- dumbbell cuban press v. 2
    ('0128', 'delts', 'audit_cuerdas', '{"forearms": 0.25}'), -- battling ropes
    ('0543', 'delts', 'audit_cuerdas', '{"forearms": 0.25}'), -- kettlebell pirate supper legs
    ('0994', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- band reverse wrist curl
    ('1016', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- band wrist curl
    ('1411', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell palms down wrist curl over a bench
    ('1412', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell palms up wrist curl over a bench
    ('0079', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell revers wrist curl v. 2
    ('0082', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell reverse wrist curl
    ('0104', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell standing back wrist curl
    ('0126', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell wrist curl
    ('0125', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- barbell wrist curl v. 2
    ('0210', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- cable reverse wrist curl
    ('0224', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- cable standing back wrist curl
    ('0247', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- cable wrist curl
    ('1437', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell finger curls
    ('0347', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell lying pronation
    ('2705', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell lying pronation on floor
    ('0358', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell one arm reverse wrist curl
    ('1415', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell one arm seated neutral wrist curl
    ('0364', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell one arm wrist curl
    ('0365', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell over bench neutral wrist curl
    ('0366', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell over bench one arm neutral wrist curl
    ('1441', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell over bench one arm reverse wrist curl
    ('0367', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell over bench one arm wrist curl
    ('0368', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell over bench revers wrist curl
    ('0369', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell over bench wrist curl
    ('0385', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell reverse wrist curl
    ('0397', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell seated neutral wrist curl
    ('0401', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- dumbbell seated palms up wrist curl
    ('0455', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- finger curls
    ('2288', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- lever gripper hands
    ('1426', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- smith seated wrist curl
    ('0771', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- smith standing back wrist curl
    ('0854', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- weighted standing hand squeeze
    ('0859', 'forearms', 'audit_curl_de_muneca_agarre', '{}'), -- wrist rollerer
    ('1417', 'hamstrings', 'audit_curl_femoral_con_balon', '{"glutes": 0.5}'), -- exercise ball one legged diagonal kick hamstring curl
    ('0016', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- assisted prone hamstring
    ('3235', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- cable assisted inverse leg curl
    ('0339', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- dumbbell lying femoral
    ('0496', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- inverse leg curl (bench support)
    ('2400', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- inverse leg curl (on pull-up cable machine)
    ('0697', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- self assisted inverse leg curl
    ('1766', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- self assisted inverse leg curl
    ('0696', 'hamstrings', 'audit_curl_femoral_nordico', '{}'), -- self assisted inverse leg curl (on floor)
    ('3560', 'biceps', 'audit_curl_martillo_press', '{"forearms": 0.5, "shoulders": 0.5, "triceps": 0.5}'), -- dumbbell standing alternate hammer curl and press
    ('3547', 'biceps', 'audit_curl_press', '{"shoulders": 0.5, "triceps": 0.5, "forearms": 0.25}'), -- dumbbell seated biceps curl to shoulder press
    ('0986', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- band one arm overhead biceps curl
    ('0113', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- barbell standing wide-grip curl
    ('1636', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- cable overhead curl
    ('1637', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- cable overhead curl on exercise ball
    ('1638', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- cable pulldown bicep curl
    ('1644', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- cable squatting curl
    ('1649', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- dumbbell alternating bicep curl with leg raised on exercise ball
    ('1652', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- dumbbell bicep curl on exercise ball with leg raised
    ('1656', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- dumbbell biceps curl v sit on bosu ball
    ('1679', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- dumbbell seated one arm bicep curl on exercise ball with leg raised
    ('5201', 'biceps', 'audit_curl_supino', '{"forearms": 0.25}'), -- dumbbell waiter biceps curl
    ('1651', 'biceps', 'audit_curl_zancada_sentadilla_step_up', '{"quadriceps": 0.5, "glutes": 0.5, "forearms": 0.25}'), -- dumbbell bicep curl lunge with bowling motion
    ('1655', 'biceps', 'audit_curl_zancada_sentadilla_step_up', '{"quadriceps": 0.5, "glutes": 0.5, "forearms": 0.25}'), -- dumbbell biceps curl squat
    ('1658', 'biceps', 'audit_curl_zancada_sentadilla_step_up', '{"quadriceps": 0.5, "glutes": 0.5, "forearms": 0.25}'), -- dumbbell lunge with bicep curl
    ('1684', 'biceps', 'audit_curl_zancada_sentadilla_step_up', '{"quadriceps": 0.5, "glutes": 0.5, "forearms": 0.25}'), -- dumbbell step up single leg balance with bicep curl
    ('0253', 'upper back', 'audit_dominada_agarre_neutro_estrecho', '{"biceps": 0.5, "forearms": 0.25}'), -- chin-ups (narrow parallel grip)
    ('3418', 'lats', 'audit_dominada_en_l', '{"biceps": 0.5, "abdominals": 0.5, "forearms": 0.25}'), -- l-pull-up
    ('0688', 'traps', 'audit_dominada_escapular', '{"lats": 0.5, "forearms": 0.25}'), -- scapular pull-up
    ('0007', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- alternate lateral pulldown
    ('3293', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- archer pull up
    ('0015', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- assisted parallel close grip pull-up
    ('0017', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- assisted pull-up
    ('1431', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- assisted standing chin-up
    ('1432', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- assisted standing pull-up
    ('0970', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- band assisted pull-up
    ('3116', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- band fixed back underhand pulldown
    ('0983', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- band kneeling one arm pulldown
    ('3019', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- bench pull-ups
    ('0139', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- biceps narrow pull-ups
    ('0140', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- biceps pull-up
    ('0150', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable bar lateral pulldown
    ('0153', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable cross-over lateral pulldown
    ('2330', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable lat pulldown full range of motion
    ('0205', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable rear pulldown
    ('0232', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable standing pulldown (with rope)
    ('2464', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable thibaudeau kayak row
    ('1325', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- cable wide grip rear pulldown behind neck
    ('1326', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- chin-up
    ('1327', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- close grip chin-up
    ('0466', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- gironda sternum chin
    ('0572', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- lever assisted chin-up
    ('0579', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- lever front pulldown
    ('1347', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- lever one arm lateral wide pulldown
    ('2736', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- lever reverse grip lateral pulldown
    ('0627', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- mixed grip chin-up
    ('0638', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- one arm chin-up
    ('0651', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- pull up (neutral grip)
    ('0652', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- pull-up
    ('0670', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- rear pull-up
    ('0674', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- reverse grip pull-up
    ('1763', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- shoulder grip pull-up
    ('0720', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- side-to-side chin
    ('0818', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- twin handle parallel grip lat pulldown
    ('2987', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- weighted close grip chin-up on dip cage
    ('3290', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- weighted one hand pull up
    ('0841', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- weighted pull-up
    ('1429', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- wide grip pull-up
    ('1367', 'lats', 'audit_dominadas_jalones', '{"biceps": 0.5, "forearms": 0.25}'), -- wide grip rear pull-up
    ('3541', 'traps', 'audit_elevacion_en_y', '{"shoulders": 0.5}'), -- dumbbell incline y-raise
    ('0040', 'pectorals', 'audit_elevacion_frontal_pullover', '{"shoulders": 0.5, "lats": 0.5}'), -- barbell front raise and pullover
    ('0977', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- band front lateral raise
    ('0978', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- band front raise
    ('0041', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- barbell front raise
    ('0107', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- barbell standing front raise over head
    ('0161', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- cable forward raise
    ('0162', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- cable front raise
    ('0164', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- cable front shoulder raise
    ('0310', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell front raise
    ('0309', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell front raise v. 2
    ('0325', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell incline raise
    ('0332', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell iron cross
    ('0335', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell lateral to front raise
    ('0376', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell raise
    ('0387', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell seated alternate front raise
    ('0392', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell seated front raise
    ('0408', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell side lying one hand raise
    ('0415', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell standing alternate raise
    ('2143', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell standing around world
    ('0419', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- dumbbell standing front raise above head
    ('0834', 'delts', 'audit_elevaciones', '{"traps": 0.25}'), -- weighted front raise
    ('0305', 'traps', 'audit_encogimiento_inclinado', '{"rhomboids": 0.5, "forearms": 0.25}'), -- dumbbell decline shrug
    ('0304', 'traps', 'audit_encogimiento_inclinado', '{"rhomboids": 0.5, "forearms": 0.25}'), -- dumbbell decline shrug v. 2
    ('0580', 'traps', 'audit_encogimiento_sin_agarre_solo_escapula', '{}'), -- lever gripless shrug
    ('1439', 'traps', 'audit_encogimiento_sin_agarre_solo_escapula', '{}'), -- lever gripless shrug v. 2
    ('3012', 'traps', 'audit_encogimiento_sin_agarre_solo_escapula', '{}'), -- scapula dips
    ('1018', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- band shrug
    ('0095', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- barbell shrug
    ('0220', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- cable shrug
    ('0329', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- dumbbell incline shrug
    ('0406', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- dumbbell shrug
    ('0604', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- lever shrug
    ('0746', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- smith back shrug
    ('0767', 'traps', 'audit_encogimientos', '{"forearms": 0.25}'), -- smith shrug
    ('0191', 'delts', 'audit_es_elevacion_de_deltoide_posterior_no_pech', '{"rhomboids": 0.25, "traps": 0.25}'), -- cable one arm lateral bent-over
    ('0102', 'glutes', 'audit_es_un_puente_de_gluteo_no_abdomen', '{"hamstrings": 0.25}'), -- barbell squat (on knees)
    ('0484', 'glutes', 'audit_es_un_puente_de_gluteo_no_abdomen', '{"hamstrings": 0.25}'), -- hip raise (bent knee)
    ('0756', 'glutes', 'audit_es_un_puente_de_gluteo_no_abdomen', '{"hamstrings": 0.25}'), -- smith hip raise
    ('0050', 'serratus anterior', 'audit_escapula_con_codos_fijos', '{}'), -- barbell incline shoulder raise
    ('0328', 'serratus anterior', 'audit_escapula_con_codos_fijos', '{}'), -- dumbbell incline shoulder raise
    ('3011', 'serratus anterior', 'audit_escapula_con_codos_fijos', '{}'), -- incline scapula push up
    ('3021', 'serratus anterior', 'audit_escapula_con_codos_fijos', '{}'), -- scapula push-up
    ('0759', 'serratus anterior', 'audit_escapula_con_codos_fijos', '{}'), -- smith incline shoulder raises
    ('1512', null, 'audit_estiramiento_movilidad', '{}'), -- all fours squad stretch
    ('1368', null, 'audit_estiramiento_movilidad', '{}'), -- ankle circles
    ('3214', null, 'audit_estiramiento_movilidad', '{}'), -- arms apart circular toe touch (male)
    ('1708', null, 'audit_estiramiento_movilidad', '{}'), -- assisted lying calves stretch
    ('1709', null, 'audit_estiramiento_movilidad', '{}'), -- assisted lying glutes stretch
    ('1710', null, 'audit_estiramiento_movilidad', '{}'), -- assisted lying gluteus and piriformis stretch
    ('1713', null, 'audit_estiramiento_movilidad', '{}'), -- assisted prone lying quads stretch
    ('1714', null, 'audit_estiramiento_movilidad', '{}'), -- assisted prone rectus femoris stretch
    ('1716', null, 'audit_estiramiento_movilidad', '{}'), -- assisted seated pectoralis major stretch with stability ball
    ('1712', null, 'audit_estiramiento_movilidad', '{}'), -- assisted side lying adductor stretch
    ('1405', null, 'audit_estiramiento_movilidad', '{}'), -- back pec stretch
    ('0020', null, 'audit_estiramiento_movilidad', '{}'), -- balance board
    ('3212', null, 'audit_estiramiento_movilidad', '{}'), -- basic toe touch (male)
    ('1259', null, 'audit_estiramiento_movilidad', '{}'), -- behind head chest stretch
    ('3639', null, 'audit_estiramiento_movilidad', '{}'), -- bent knee lying twist (male)
    ('1494', null, 'audit_estiramiento_movilidad', '{}'), -- butterfly yoga pose
    ('1407', null, 'audit_estiramiento_movilidad', '{}'), -- calf push stretch with hands against wall
    ('1377', null, 'audit_estiramiento_movilidad', '{}'), -- calf stretch with hands against wall
    ('1378', null, 'audit_estiramiento_movilidad', '{}'), -- calf stretch with rope
    ('1548', null, 'audit_estiramiento_movilidad', '{}'), -- chair leg extended stretch
    ('1271', null, 'audit_estiramiento_movilidad', '{}'), -- chest and front of shoulder stretch
    ('1272', null, 'audit_estiramiento_movilidad', '{}'), -- chest stretch with exercise ball
    ('0257', null, 'audit_estiramiento_movilidad', '{}'), -- circles knee stretch
    ('1167', null, 'audit_estiramiento_movilidad', '{}'), -- dynamic chest stretch (male)
    ('1559', null, 'audit_estiramiento_movilidad', '{}'), -- exercise ball hip flexor stretch
    ('1338', null, 'audit_estiramiento_movilidad', '{}'), -- exercise ball hug
    ('1339', null, 'audit_estiramiento_movilidad', '{}'), -- exercise ball lat stretch
    ('1341', null, 'audit_estiramiento_movilidad', '{}'), -- exercise ball lower back stretch (pyramid)
    ('1342', null, 'audit_estiramiento_movilidad', '{}'), -- exercise ball lying side lat stretch
    ('1560', null, 'audit_estiramiento_movilidad', '{}'), -- exercise ball seated hamstring stretch
    ('1511', null, 'audit_estiramiento_movilidad', '{}'), -- hamstring stretch
    ('3218', null, 'audit_estiramiento_movilidad', '{}'), -- hands clasped circular toe touch (male)
    ('3215', null, 'audit_estiramiento_movilidad', '{}'), -- hands reversed clasped circular toe touch (male)
    ('1418', null, 'audit_estiramiento_movilidad', '{}'), -- hug keens to chest
    ('1471', null, 'audit_estiramiento_movilidad', '{}'), -- inchworm
    ('3698', null, 'audit_estiramiento_movilidad', '{}'), -- inchworm v. 2
    ('1564', null, 'audit_estiramiento_movilidad', '{}'), -- intermediate hip flexor and quad stretch
    ('1419', null, 'audit_estiramiento_movilidad', '{}'), -- iron cross stretch
    ('1346', null, 'audit_estiramiento_movilidad', '{}'), -- kneeling lat stretch
    ('2271', null, 'audit_estiramiento_movilidad', '{}'), -- left hook. boxing
    ('1576', null, 'audit_estiramiento_movilidad', '{}'), -- leg up hamstring stretch
    ('0613', null, 'audit_estiramiento_movilidad', '{}'), -- lying (side) quads stretch
    ('1403', null, 'audit_estiramiento_movilidad', '{}'), -- neck side stretch
    ('1355', null, 'audit_estiramiento_movilidad', '{}'), -- one arm against wall
    ('0643', null, 'audit_estiramiento_movilidad', '{}'), -- overhead triceps stretch
    ('3147', null, 'audit_estiramiento_movilidad', '{}'), -- pelvic tilt
    ('1388', null, 'audit_estiramiento_movilidad', '{}'), -- peroneals stretch
    ('1687', null, 'audit_estiramiento_movilidad', '{}'), -- posterior step to overhead reach
    ('1389', null, 'audit_estiramiento_movilidad', '{}'), -- posterior tibialis stretch
    ('3552', null, 'audit_estiramiento_movilidad', '{}'), -- quick feet v. 2
    ('0669', null, 'audit_estiramiento_movilidad', '{}'), -- rear deltoid stretch
    ('1582', null, 'audit_estiramiento_movilidad', '{}'), -- reclining big toe pose with rope
    ('2571', null, 'audit_estiramiento_movilidad', '{}'), -- rocking frog stretch
    ('2208', null, 'audit_estiramiento_movilidad', '{}'), -- roller back stretch
    ('2205', null, 'audit_estiramiento_movilidad', '{}'), -- roller hip lat stretch
    ('2202', null, 'audit_estiramiento_movilidad', '{}'), -- roller hip stretch
    ('2203', null, 'audit_estiramiento_movilidad', '{}'), -- roller seated shoulder flexor depresor retractor
    ('2209', null, 'audit_estiramiento_movilidad', '{}'), -- roller seated single leg shoulder flexor depresor retractor
    ('2207', null, 'audit_estiramiento_movilidad', '{}'), -- roller side lat stretch
    ('1585', null, 'audit_estiramiento_movilidad', '{}'), -- runners stretch
    ('1390', null, 'audit_estiramiento_movilidad', '{}'), -- seated calf stretch (male)
    ('1424', null, 'audit_estiramiento_movilidad', '{}'), -- seated glute stretch
    ('0690', null, 'audit_estiramiento_movilidad', '{}'), -- seated lower back stretch
    ('2567', null, 'audit_estiramiento_movilidad', '{}'), -- seated piriformis stretch
    ('1587', null, 'audit_estiramiento_movilidad', '{}'), -- seated wide angle pose sequence
    ('1358', null, 'audit_estiramiento_movilidad', '{}'), -- side lying floor stretch
    ('0716', null, 'audit_estiramiento_movilidad', '{}'), -- side push neck stretch
    ('0721', null, 'audit_estiramiento_movilidad', '{}'), -- side wrist pull stretch
    ('3213', null, 'audit_estiramiento_movilidad', '{}'), -- side-to-side toe touch (male)
    ('1362', null, 'audit_estiramiento_movilidad', '{}'), -- sphinx
    ('1363', null, 'audit_estiramiento_movilidad', '{}'), -- spine stretch
    ('2329', null, 'audit_estiramiento_movilidad', '{}'), -- spine twist
    ('3669', null, 'audit_estiramiento_movilidad', '{}'), -- standing archer
    ('1398', null, 'audit_estiramiento_movilidad', '{}'), -- standing calves calf stretch
    ('1599', null, 'audit_estiramiento_movilidad', '{}'), -- standing hamstring and calf stretch with strap
    ('0794', null, 'audit_estiramiento_movilidad', '{}'), -- standing lateral stretch
    ('1364', null, 'audit_estiramiento_movilidad', '{}'), -- standing pelvic tilt
    ('0817', null, 'audit_estiramiento_movilidad', '{}'), -- triceps stretch
    ('3231', null, 'audit_estiramiento_movilidad', '{}'), -- two toe touch (male)
    ('1365', null, 'audit_estiramiento_movilidad', '{}'), -- upper back stretch
    ('1366', null, 'audit_estiramiento_movilidad', '{}'), -- upward facing dog
    ('1604', null, 'audit_estiramiento_movilidad', '{}'), -- world greatest stretch
    ('1428', null, 'audit_estiramiento_movilidad', '{}'), -- wrist circles
    ('1352', 'spine', 'audit_extension_lumbar', '{"glutes": 0.25}'), -- lower back curl
    ('0844', 'delts', 'audit_familia_de_vuelos_posteriores', '{"rhomboids": 0.5, "traps": 0.5}'), -- weighted round arm
    ('0778', 'pectorals', 'audit_flexion_arana', '{"triceps": 0.5, "shoulders": 0.5, "obliques": 0.25}'), -- spider crawl push up
    ('3294', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- archer push up
    ('0048', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- barbell incline reverse-grip press
    ('0258', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- clock push-up
    ('1617', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell decline one arm hammer press
    ('1618', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell incline hammer press on exercise ball
    ('1619', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell incline one arm hammer press
    ('1620', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell incline one arm hammer press on exercise ball
    ('0352', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell neutral grip bench press
    ('1621', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell one arm hammer press on exercise ball
    ('1290', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell one arm press on exercise ball
    ('1623', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell palms in incline bench press
    ('1743', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- dumbbell twisting bench press
    ('3327', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- full planche push-up
    ('0492', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- incline push up depth jump
    ('0500', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- isometric wipers
    ('0545', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- kettlebell plyo push-up
    ('1312', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- medicine ball chest push with run release
    ('1750', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- medicine ball supine chest throw
    ('3217', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- modified hindu push-up (male)
    ('1421', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- modified push up to lower arms
    ('0642', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- outside leg kick push-up
    ('1306', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- plyo push up
    ('1307', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push up on bosu ball
    ('0662', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push-up
    ('0653', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push-up (bosu ball)
    ('0655', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push-up (on stability ball)
    ('0656', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push-up (on stability ball)
    ('0661', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push-up inside leg kick
    ('0663', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- push-up medicine ball
    ('0666', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- raise single arm push-up
    ('0699', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- shoulder tap push-up
    ('0725', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- single arm push-up
    ('0803', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- superman push-up
    ('0806', 'pectorals', 'audit_flexiones_press', '{"shoulders": 0.5, "triceps": 0.5}'), -- suspended push-up
    ('3296', 'lats', 'audit_front_lever', '{"core": 0.5, "forearms": 0.25}'), -- front lever
    ('0999', 'calves', 'audit_gemelos', '{}'), -- band single leg calf raise
    ('1000', 'calves', 'audit_gemelos', '{}'), -- band single leg reverse calf raise
    ('1369', 'calves', 'audit_gemelos', '{}'), -- band two legs calf raise - (band under both legs) v. 2
    ('1370', 'calves', 'audit_gemelos', '{}'), -- barbell floor calf raise
    ('0088', 'calves', 'audit_gemelos', '{}'), -- barbell seated calf raise
    ('1371', 'calves', 'audit_gemelos', '{}'), -- barbell seated calf raise
    ('1372', 'calves', 'audit_gemelos', '{}'), -- barbell standing calf raise
    ('0108', 'calves', 'audit_gemelos', '{}'), -- barbell standing leg calf raise
    ('0111', 'calves', 'audit_gemelos', '{}'), -- barbell standing rocking leg calf raise
    ('1373', 'calves', 'audit_gemelos', '{}'), -- bodyweight standing calf raise
    ('1375', 'calves', 'audit_gemelos', '{}'), -- cable standing calf raise
    ('1376', 'calves', 'audit_gemelos', '{}'), -- cable standing one leg calf raise
    ('0284', 'calves', 'audit_gemelos', '{}'), -- donkey calf raise
    ('1379', 'calves', 'audit_gemelos', '{}'), -- dumbbell seated calf raise
    ('0400', 'calves', 'audit_gemelos', '{}'), -- dumbbell seated one leg calf raise
    ('1380', 'calves', 'audit_gemelos', '{}'), -- dumbbell seated one leg calf raise - hammer grip
    ('1381', 'calves', 'audit_gemelos', '{}'), -- dumbbell seated one leg calf raise - palm up
    ('0409', 'calves', 'audit_gemelos', '{}'), -- dumbbell single leg calf raise
    ('0417', 'calves', 'audit_gemelos', '{}'), -- dumbbell standing calf raise
    ('1382', 'calves', 'audit_gemelos', '{}'), -- exercise ball on the wall calf raise
    ('3241', 'calves', 'audit_gemelos', '{}'), -- exercise ball on the wall calf raise (tennis ball between ankles)
    ('3240', 'calves', 'audit_gemelos', '{}'), -- exercise ball on the wall calf raise (tennis ball between knees)
    ('1383', 'calves', 'audit_gemelos', '{}'), -- hack calf raise
    ('1384', 'calves', 'audit_gemelos', '{}'), -- hack one leg calf raise
    ('2289', 'calves', 'audit_gemelos', '{}'), -- lever calf press
    ('1253', 'calves', 'audit_gemelos', '{}'), -- lever donkey calf raise
    ('2315', 'calves', 'audit_gemelos', '{}'), -- lever rotary calf
    ('2335', 'calves', 'audit_gemelos', '{}'), -- lever seated calf press
    ('0594', 'calves', 'audit_gemelos', '{}'), -- lever seated calf raise
    ('1385', 'calves', 'audit_gemelos', '{}'), -- lever seated squat calf raise on leg press machine
    ('0605', 'calves', 'audit_gemelos', '{}'), -- lever standing calf raise
    ('1386', 'calves', 'audit_gemelos', '{}'), -- one leg donkey calf raise
    ('1387', 'calves', 'audit_gemelos', '{}'), -- one leg floor calf raise
    ('0727', 'calves', 'audit_gemelos', '{}'), -- single leg calf raise (on a dumbbell)
    ('0738', 'calves', 'audit_gemelos', '{}'), -- sled 45в° calf press
    ('1391', 'calves', 'audit_gemelos', '{}'), -- sled calf press on leg press
    ('0742', 'calves', 'audit_gemelos', '{}'), -- sled forward angled calf raise
    ('2334', 'calves', 'audit_gemelos', '{}'), -- sled lying calf press
    ('1392', 'calves', 'audit_gemelos', '{}'), -- sled one leg calf press on leg press
    ('1393', 'calves', 'audit_gemelos', '{}'), -- smith one leg floor calf raise
    ('0763', 'calves', 'audit_gemelos', '{}'), -- smith reverse calf raises
    ('1394', 'calves', 'audit_gemelos', '{}'), -- smith reverse calf raises
    ('1395', 'calves', 'audit_gemelos', '{}'), -- smith seated one leg calf raise
    ('0773', 'calves', 'audit_gemelos', '{}'), -- smith standing leg calf raise
    ('1396', 'calves', 'audit_gemelos', '{}'), -- smith toe raise
    ('1490', 'calves', 'audit_gemelos', '{}'), -- standing calf raise (on a staircase)
    ('1397', 'calves', 'audit_gemelos', '{}'), -- standing calves
    ('0833', 'calves', 'audit_gemelos', '{}'), -- weighted donkey calf raise
    ('3193', 'hamstrings', 'audit_glute_ham_raise', '{"glutes": 0.5, "lower back": 0.25}'), -- glute-ham raise
    ('1496', 'abs', 'audit_golpe_con_mazo', '{"lats": 0.25, "shoulders": 0.25, "forearms": 0.25}'), -- sledge hammer
    ('0044', 'hamstrings', 'audit_good_morning', '{"glutes": 0.5, "lower back": 0.5}'), -- barbell good morning
    ('0115', 'hamstrings', 'audit_good_morning', '{"glutes": 0.5, "lower back": 0.5}'), -- barbell stiff leg good morning
    ('0467', 'abs', 'audit_gorilla_chin', '{"lats": 0.5, "biceps": 0.5, "forearms": 0.25}'), -- gorilla chin
    ('0548', 'traps', 'audit_high_pull_sumo', '{"shoulders": 0.5, "glutes": 0.5, "hamstrings": 0.25}'), -- kettlebell sumo high pull
    ('1297', 'pectorals', 'audit_isometrico_de_pecho', '{}'), -- isometric chest squeeze
    ('0172', 'lats', 'audit_jalon_con_brazos_rectos', '{"triceps": 0.25, "shoulders": 0.25}'), -- cable incline pushdown
    ('0199', 'lats', 'audit_jalon_con_brazos_rectos', '{"triceps": 0.25, "shoulders": 0.25}'), -- cable pushdown (straight arm) v. 2
    ('0238', 'lats', 'audit_jalon_con_brazos_rectos', '{"triceps": 0.25, "shoulders": 0.25}'), -- cable straight arm pulldown
    ('0237', 'lats', 'audit_jalon_con_brazos_rectos', '{"triceps": 0.25, "shoulders": 0.25}'), -- cable straight arm pulldown (with rope)
    ('2285', 'lats', 'audit_jalon_con_brazos_rectos', '{"triceps": 0.25, "shoulders": 0.25}'), -- lever pullover
    ('0244', 'lats', 'audit_jalon_con_giro', '{"biceps": 0.5, "shoulders": 0.25, "obliques": 0.25}'), -- cable twisting pull
    ('0562', 'abs', 'audit_landmine_180', '{"shoulders": 0.25}'), -- landmine 180
    ('3315', 'delts', 'audit_maltesa', '{"chest": 0.5, "core": 0.25}'), -- full maltese
    ('3314', 'delts', 'audit_maltesa', '{"chest": 0.5, "core": 0.25}'), -- straddle maltese
    ('3221', 'quads', 'audit_media_sentadilla', '{"glutes": 0.5}'), -- half knee bends (male)
    ('1401', 'lats', 'audit_muscle_up', '{"biceps": 0.5, "chest": 0.5, "shoulders": 0.5, "triceps": 0.5}'), -- muscle-up (on vertical bar)
    ('3312', 'lats', 'audit_muscle_up', '{"biceps": 0.5, "chest": 0.5, "shoulders": 0.5, "triceps": 0.5}'), -- weighted muscle up (on bar)
    ('0558', 'lats', 'audit_muscle_up_con_kipping', '{"biceps": 0.5, "chest": 0.5, "shoulders": 0.5, "triceps": 0.5, "core": 0.25}'), -- kipping muscle up
    ('3302', 'delts', 'audit_parada_de_manos', '{"triceps": 0.25}'), -- handstand
    ('3548', 'delts', 'audit_paseo_con_carga_sobre_la_cabeza', '{"traps": 0.5, "core": 0.25}'), -- dumbbell single arm overhead carry
    ('2133', 'forearms', 'audit_paseo_del_granjero', '{"traps": 0.5, "core": 0.25}'), -- farmers walk
    ('3433', 'glutes', 'audit_patadas_en_prono', '{"lower back": 0.5, "hamstrings": 0.25}'), -- swimmer kicks v. 2 (male)
    ('1343', 'spine', 'audit_patron_de_reverse_hyper', '{"glutes": 0.5, "hamstrings": 0.25}'), -- exercise ball prone leg raise
    ('0987', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- band one arm single leg split squat
    ('1001', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- band single leg split squat
    ('1004', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- band squat
    ('0024', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell bench front squat
    ('0026', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell bench squat
    ('0029', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell clean-grip front squat
    ('0039', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell front chest squat
    ('0042', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell front squat
    ('0043', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell full squat
    ('1461', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell full squat (back pov)
    ('1462', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell full squat (side pov)
    ('1545', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell full zercher squat
    ('0046', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell hack squat
    ('1436', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell high bar squat
    ('1435', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell low bar squat
    ('0063', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell narrow stance squat
    ('0068', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell one leg squat
    ('0069', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell overhead squat
    ('0099', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell single leg split squat
    ('0101', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell speed squat
    ('2810', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell split squat v. 2
    ('0127', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- barbell zercher squat
    ('0291', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell bench squat
    ('1760', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell goblet squat
    ('0410', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell single leg split squat
    ('0411', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell single leg squat
    ('0413', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell squat
    ('2796', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell step-up lunge
    ('2812', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell step-up split squat
    ('2803', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- dumbbell supported squat
    ('3194', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- frankenstein squat
    ('0533', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- kettlebell front squat
    ('0534', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- kettlebell goblet squat
    ('0544', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- kettlebell pistol squat
    ('1476', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- one leg squat
    ('3119', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- potty squat
    ('3132', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- potty squat with support
    ('3533', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- quads
    ('1759', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- single leg squat (pistol) male
    ('0741', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- sled closer hack squat
    ('0743', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- sled hack squat
    ('0750', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith chair squat
    ('1433', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith front squat (clean grip)
    ('3281', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith full squat
    ('0755', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith hack squat
    ('1434', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith low bar squat
    ('0768', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith single leg split squat
    ('0770', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- smith squat
    ('2368', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- split squats
    ('1705', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- squat on bosu ball
    ('1685', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- squat to overhead reach
    ('1686', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- squat to overhead reach with twist
    ('0809', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- suspended split squat
    ('0852', 'quads', 'audit_patron_de_sentadilla', '{"glutes": 0.5, "hamstrings": 0.25}'), -- weighted squat
    ('0066', 'glutes', 'audit_peso_muerto_a_una_mano', '{"hamstrings": 0.5, "quadriceps": 0.5, "lower back": 0.25, "obliques": 0.25, "forearms": 0.25}'), -- barbell one arm side deadlift
    ('1756', 'glutes', 'audit_peso_muerto_a_una_pierna', '{"hamstrings": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- barbell single leg deadlift
    ('1757', 'glutes', 'audit_peso_muerto_a_una_pierna', '{"hamstrings": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- dumbbell single leg deadlift
    ('2805', 'glutes', 'audit_peso_muerto_a_una_pierna', '{"hamstrings": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- dumbbell single leg deadlift with stepbox support
    ('0032', 'glutes', 'audit_peso_muerto_convencional', '{"hamstrings": 0.5, "quadriceps": 0.25, "lower back": 0.25, "forearms": 0.25}'), -- barbell deadlift
    ('0300', 'glutes', 'audit_peso_muerto_convencional', '{"hamstrings": 0.5, "quadriceps": 0.25, "lower back": 0.25, "forearms": 0.25}'), -- dumbbell deadlift
    ('0157', 'glutes', 'audit_peso_muerto_en_polea_smith_trap_bar', '{"hamstrings": 0.5, "quadriceps": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- cable deadlift
    ('0752', 'glutes', 'audit_peso_muerto_en_polea_smith_trap_bar', '{"hamstrings": 0.5, "quadriceps": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- smith deadlift
    ('0811', 'glutes', 'audit_peso_muerto_en_polea_smith_trap_bar', '{"hamstrings": 0.5, "quadriceps": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- trap bar deadlift
    ('1009', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- band stiff leg deadlift
    ('1023', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- band straight back stiff leg deadlift
    ('1010', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- band straight leg deadlift
    ('0085', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- barbell romanian deadlift
    ('0116', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- barbell straight leg deadlift
    ('1459', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- dumbbell romanian deadlift
    ('0432', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- dumbbell stiff leg deadlift
    ('0434', 'hamstrings', 'audit_peso_muerto_rumano', '{"glutes": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- dumbbell straight leg deadlift
    ('0117', 'glutes', 'audit_peso_muerto_sumo', '{"quadriceps": 0.5, "hamstrings": 0.5, "adductors": 0.5, "lower back": 0.25, "forearms": 0.25}'), -- barbell sumo deadlift
    ('3662', 'delts', 'audit_pike_a_cobra', '{"triceps": 0.5, "chest": 0.5}'), -- pike-to-cobra push-up
    ('1775', 'adductors', 'audit_plancha_lateral_con_aduccion', '{"obliques": 0.5}'), -- side plank hip adduction
    ('3664', 'delts', 'audit_plancha_lateral_con_vuelo_posterior', '{"upper back": 0.5, "obliques": 0.5}'), -- dumbbell side plank with rear fly
    ('3301', 'delts', 'audit_planche', '{"chest": 0.5, "triceps": 0.25, "core": 0.25}'), -- frog planche
    ('3299', 'delts', 'audit_planche', '{"chest": 0.5, "triceps": 0.25, "core": 0.25}'), -- full planche
    ('3300', 'delts', 'audit_planche', '{"chest": 0.5, "triceps": 0.25, "core": 0.25}'), -- lean planche
    ('3298', 'delts', 'audit_planche', '{"chest": 0.5, "triceps": 0.25, "core": 0.25}'), -- straddle planche
    ('0997', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- band shoulder press
    ('1012', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- band twisting overhead press
    ('0086', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- barbell seated behind head military press
    ('0087', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- barbell seated bradford rocky press
    ('0091', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- barbell seated overhead press
    ('0105', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- barbell standing bradford press
    ('1456', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- barbell standing close grip military press
    ('1457', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- barbell standing wide military press
    ('0148', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- cable alternate shoulder press
    ('0219', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- cable shoulder press
    ('0286', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell alternate side press
    ('0290', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell bench seated press
    ('0361', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell one arm shoulder press
    ('0360', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell one arm shoulder press v. 2
    ('2397', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell scott press
    ('0388', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell seated alternate press
    ('3546', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell seated alternate shoulder
    ('0405', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell seated shoulder press
    ('0404', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell seated shoulder press (parallel grip)
    ('0414', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell standing alternate overhead press
    ('0424', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell standing one arm palm in press
    ('0426', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell standing overhead press
    ('0427', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell standing palms in press
    ('0438', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- dumbbell w-press
    ('0445', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- ez barbell anti gravity press
    ('0471', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- handstand push-up
    ('0520', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- kettlebell alternating press
    ('0523', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- kettlebell arnold press
    ('0539', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- kettlebell one arm military press to the side
    ('0546', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- kettlebell seated press
    ('1438', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- kettlebell seated two arm military press
    ('0547', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- kettlebell seesaw press
    ('0590', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- lever one arm shoulder press
    ('0603', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- lever shoulder press
    ('0869', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- lever shoulder press v. 2
    ('2318', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- lever shoulder press v. 3
    ('3122', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- resistance band seated shoulder press
    ('0747', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- smith behind neck press
    ('0765', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- smith seated shoulder press
    ('0766', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- smith shoulder press
    ('0772', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- smith standing behind head military press
    ('0774', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- smith standing military press
    ('0788', 'delts', 'audit_press_de_hombro', '{"triceps": 0.5}'), -- standing behind neck press
    ('0705', 'abs', 'audit_puente_lateral', '{"glutes": 0.25}'), -- side bridge v. 2
    ('1774', 'abductors', 'audit_puente_lateral_con_abduccion', '{"obliques": 0.5}'), -- side bridge hip abduction
    ('1408', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- band hip lift
    ('1409', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- barbell glute bridge
    ('3562', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- barbell glute bridge two legs on bench (male)
    ('0058', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- barbell lying lifting (on hip)
    ('0228', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- cable standing hip extension
    ('1416', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- exercise ball one leg prone lower body rotation
    ('3561', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- glute bridge march
    ('3523', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- glute bridge two legs on bench (male)
    ('3013', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- low glute bridge on floor
    ('1422', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- pelvic tilt into bridge
    ('0668', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- rear decline bridge
    ('3236', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- resistance band hip thrusts on knees (female)
    ('3645', 'glutes', 'audit_puentes_y_hip_thrust', '{"hamstrings": 0.5}'), -- single leg bridge with outstretched leg
    ('2808', 'glutes', 'audit_pull_through_sumo', '{"hamstrings": 0.5, "quadriceps": 0.25, "adductors": 0.25}'), -- dumbbell sumo pull through
    ('1255', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- barbell decline pullover
    ('0288', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- dumbbell around pullover
    ('1284', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- dumbbell lying pullover on exercise ball
    ('1291', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- dumbbell one arm pullover on exercise ball
    ('0375', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- dumbbell pullover
    ('1295', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- dumbbell pullover on exercise ball
    ('0433', 'pectorals', 'audit_pullover', '{"lats": 0.5}'), -- dumbbell straight arm pullover
    ('1316', 'lats', 'audit_pullover_con_brazos_flexionados', '{"chest": 0.5, "triceps": 0.25}'), -- barbell bent arm pullover
    ('0034', 'lats', 'audit_pullover_con_brazos_flexionados', '{"chest": 0.5, "triceps": 0.25}'), -- barbell decline bent arm pullover
    ('0037', 'lats', 'audit_pullover_con_brazos_flexionados', '{"chest": 0.5, "triceps": 0.25}'), -- barbell decline wide-grip pullover
    ('0073', 'lats', 'audit_pullover_con_brazos_flexionados', '{"chest": 0.5, "triceps": 0.25}'), -- barbell pullover
    ('3010', 'lats', 'audit_pullover_con_brazos_flexionados', '{"chest": 0.5, "triceps": 0.25}'), -- ez bar lying bent arms pullover
    ('0184', 'lats', 'audit_pullover_con_cuerda', '{"triceps": 0.5, "shoulders": 0.25}'), -- cable lying extension pullover (with rope attachment)
    ('1294', 'pectorals', 'audit_pullover_puente', '{"lats": 0.5, "glutes": 0.5}'), -- dumbbell pullover hip extension on exercise ball
    ('1700', 'delts', 'audit_push_press_jerk', '{"triceps": 0.5, "quadriceps": 0.25}'), -- dumbbell push press
    ('0527', 'delts', 'audit_push_press_jerk', '{"triceps": 0.5, "quadriceps": 0.25}'), -- kettlebell double jerk
    ('0528', 'delts', 'audit_push_press_jerk', '{"triceps": 0.5, "quadriceps": 0.25}'), -- kettlebell double push press
    ('0538', 'delts', 'audit_push_press_jerk', '{"triceps": 0.5, "quadriceps": 0.25}'), -- kettlebell one arm jerk
    ('0540', 'delts', 'audit_push_press_jerk', '{"triceps": 0.5, "quadriceps": 0.25}'), -- kettlebell one arm push press
    ('0074', 'glutes', 'audit_rack_pull', '{"hamstrings": 0.5, "lower back": 0.25, "traps": 0.25, "forearms": 0.25}'), -- barbell rack pull
    ('0120', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- barbell upright row
    ('0119', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- barbell upright row v. 2
    ('0121', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- barbell upright row v. 3
    ('0123', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- barbell wide-grip upright row
    ('0246', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- cable upright row
    ('0363', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- dumbbell one arm upright row
    ('0437', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- dumbbell upright row
    ('1765', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- dumbbell upright row (back pov)
    ('0775', 'delts', 'audit_remo_al_menton', '{"traps": 0.5, "biceps": 0.25}'), -- smith upright row
    ('0213', 'lats', 'audit_remo_alto', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable seated high row (v-bar)
    ('1717', 'lats', 'audit_remo_alto', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable squat row (with rope attachment)
    ('0521', 'upper back', 'audit_remo_renegado', '{"biceps": 0.5, "core": 0.5, "shoulders": 0.25}'), -- kettlebell alternating renegade row
    ('0988', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- band one arm standing low row
    ('0990', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- band one arm twisting seated row
    ('0027', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- barbell bent over row
    ('0049', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- barbell incline row
    ('0064', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- barbell one arm bent over row
    ('3017', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- barbell pendlay row
    ('0118', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- barbell reverse grip bent over row
    ('1317', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- barbell reverse grip incline bench row
    ('3168', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight squatting row
    ('3167', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight squatting row (with towel)
    ('3156', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight standing close-grip one arm row
    ('3158', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight standing close-grip row
    ('3162', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight standing one arm row
    ('3161', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight standing one arm row (with towel)
    ('3166', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight standing row
    ('3165', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- bodyweight standing row (with towel)
    ('0159', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable decline seated wide-grip row
    ('0160', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable floor seated wide-grip row
    ('0167', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable high row (kneeling)
    ('1318', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable incline bench row
    ('0180', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable low seated row
    ('0189', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable one arm bent over row
    ('0193', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable one arm straight back high row (kneeling)
    ('1319', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable palm rotational row
    ('0208', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable reverse-grip straight back seated high row
    ('1320', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable rope crossover seated row
    ('1321', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable rope elevated seated row
    ('1322', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable rope extension incline bench row
    ('1323', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable rope seated row
    ('0214', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable seated one arm alternate row
    ('0861', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable seated row
    ('0218', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable seated wide-grip row
    ('0234', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable standing row (v-bar)
    ('0236', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable standing twist row (v-bar)
    ('0239', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable straight back seated row
    ('1324', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cable upper row
    ('0248', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- cambered bar lying row
    ('0293', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell bent over row
    ('0327', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell incline row
    ('0292', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell one arm bent-over row
    ('1329', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell palm rotational bent over row
    ('1330', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell reverse grip incline bench one arm row
    ('1331', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell reverse grip incline bench two arm row
    ('2327', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- dumbbell reverse grip row (female)
    ('1344', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- ez bar reverse grip bent over row
    ('0499', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- inverted row
    ('2300', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- inverted row bent knees
    ('2298', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- inverted row on bench
    ('0497', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- inverted row v. 2
    ('0498', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- inverted row with straps
    ('0522', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- kettlebell alternating row
    ('0541', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- kettlebell one arm row
    ('1345', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- kettlebell two arm row
    ('0571', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever alternating narrow grip seated row
    ('0574', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever bent over row
    ('3200', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever bent-over row with v-bar
    ('0581', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever high row
    ('0588', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever narrow grip seated row
    ('0589', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever one arm bent over row
    ('1356', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever one arm lateral high row
    ('1348', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever reverse grip vertical row
    ('1349', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever reverse t-bar row
    ('1350', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever seated row
    ('0606', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever t bar row
    ('1351', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever t-bar reverse grip row
    ('1313', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- lever unilateral row
    ('1773', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- one arm towel row
    ('3144', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- resistance band seated straight back row
    ('1359', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- smith bent over row
    ('0761', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- smith narrow row
    ('1360', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- smith one arm row
    ('1361', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- smith reverse grip bent over row
    ('0808', 'upper back', 'audit_remos', '{"biceps": 0.5, "shoulders": 0.25, "forearms": 0.25}'), -- suspended row
    ('0984', 'glutes', 'audit_rotacion_de_cadera_monster_walk', '{}'), -- band lying hip internal rotation
    ('0996', 'glutes', 'audit_rotacion_de_cadera_monster_walk', '{}'), -- band seated hip internal rotation
    ('0628', 'glutes', 'audit_rotacion_de_cadera_monster_walk', '{}'), -- monster walk
    ('0216', 'delts', 'audit_rotadores', '{}'), -- cable seated shoulder internal rotation
    ('0235', 'delts', 'audit_rotadores', '{}'), -- cable standing shoulder external rotation
    ('0863', 'delts', 'audit_rotadores', '{}'), -- dumbbell lying external shoulder rotation
    ('0864', 'delts', 'audit_rotadores', '{}'), -- dumbbell upright shoulder external rotation
    ('1332', 'delts', 'audit_rotadores', '{}'), -- exercise ball alternating arm ups
    ('3641', 'delts', 'audit_rotadores', '{}'), -- weighted kneeling step with swing
    ('0971', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- band assisted wheel rollerout
    ('0084', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- barbell rollerout
    ('0083', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- barbell rollerout from bench
    ('0103', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- barbell standing ab rollerout
    ('2204', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- roller body saw
    ('0796', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- standing wheel rollerout
    ('0805', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- suspended abdominal fallout
    ('0857', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- wheel rollerout
    ('3637', 'abs', 'audit_rueda_rollout', '{"lats": 0.25}'), -- wheel run
    ('0051', 'quads', 'audit_sentadilla_abierta_lateral', '{"glutes": 0.5, "adductors": 0.5, "hamstrings": 0.25}'), -- barbell jefferson squat
    ('0098', 'quads', 'audit_sentadilla_abierta_lateral', '{"glutes": 0.5, "adductors": 0.5, "hamstrings": 0.25}'), -- barbell side split squat
    ('0097', 'quads', 'audit_sentadilla_abierta_lateral', '{"glutes": 0.5, "adductors": 0.5, "hamstrings": 0.25}'), -- barbell side split squat v. 2
    ('0124', 'quads', 'audit_sentadilla_abierta_lateral', '{"glutes": 0.5, "adductors": 0.5, "hamstrings": 0.25}'), -- barbell wide squat
    ('2798', 'quads', 'audit_sentadilla_con_salto_a_zancada', '{"glutes": 0.5, "hamstrings": 0.25, "calves": 0.25}'), -- barbell squat jump step rear lunge
    ('1473', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- backward jump
    ('0053', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- barbell jump squat
    ('3543', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- bodyweight drop jump squat
    ('1374', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- box jump down with one leg stabilization
    ('0371', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- dumbbell plyo squat
    ('1472', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- forward jump
    ('0514', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- jump squat
    ('0513', 'quads', 'audit_sentadilla_con_salto_saltos', '{"glutes": 0.5, "calves": 0.5, "hamstrings": 0.25}'), -- jump squat v. 2
    ('3643', 'glutes', 'audit_sentadilla_cosaca', '{"quadriceps": 0.5, "adductors": 0.5}'), -- weighted cossack squats (male)
    ('0624', 'quads', 'audit_sentadilla_en_pared_con_marcha', '{"hip flexors": 0.25}'), -- march sit (wall)
    ('1003', 'quads', 'audit_sentadilla_remo', '{"glutes": 0.5, "upper back": 0.5, "biceps": 0.25}'), -- band squat row
    ('1489', 'quads', 'audit_sissy_squat', '{}'), -- sissy squat
    ('0851', 'quads', 'audit_sissy_squat', '{}'), -- weighted sissy squat
    ('0071', 'abs', 'audit_sit_up_con_press', '{"shoulders": 0.25, "triceps": 0.25}'), -- barbell press sit-up
    ('0100', 'delts', 'audit_skier', '{"triceps": 0.5, "lats": 0.25}'), -- barbell skier
    ('0640', 'abs', 'audit_slam_con_balon', '{"lats": 0.25, "shoulders": 0.25}'), -- one arm slam (with medicine ball)
    ('0786', 'quads', 'audit_squat_jerk', '{"glutes": 0.5, "shoulders": 0.5, "triceps": 0.25, "hamstrings": 0.25}'), -- squat jerk
    ('3291', 'delts', 'audit_stalder_press', '{"abdominals": 0.5, "triceps": 0.25}'), -- stalder press
    ('0349', 'forearms', 'audit_supinacion', '{"biceps": 0.25}'), -- dumbbell lying supination
    ('2706', 'forearms', 'audit_supinacion', '{"biceps": 0.25}'), -- dumbbell lying supination on floor
    ('0399', 'forearms', 'audit_supinacion', '{"biceps": 0.25}'), -- dumbbell seated one arm rotate
    ('0436', 'triceps', 'audit_tate_press_extension', '{}'), -- dumbbell tate press
    ('1745', 'triceps', 'audit_tate_press_extension', '{}'), -- exercise ball seated triceps stretch
    ('3305', 'delts', 'audit_thruster', '{"quadriceps": 0.5, "glutes": 0.5, "triceps": 0.5, "hamstrings": 0.25}'), -- barbell thruster
    ('0550', 'delts', 'audit_thruster', '{"quadriceps": 0.5, "glutes": 0.5, "triceps": 0.5, "hamstrings": 0.25}'), -- kettlebell thruster
    ('0551', 'abs', 'audit_turkish_get_up', '{"shoulders": 0.5, "glutes": 0.5, "quadriceps": 0.5}'), -- kettlebell turkish get up (squat style)
    ('2459', 'glutes', 'audit_volteo_de_neumatico', '{"quadriceps": 0.5, "hamstrings": 0.5, "lower back": 0.25}'), -- tire flip
    ('0517', 'abs', 'audit_windmill_plancha_invertida', '{"glutes": 0.25, "hamstrings": 0.25}'), -- kettlebell advanced windmill
    ('0530', 'abs', 'audit_windmill_plancha_invertida', '{"glutes": 0.25, "hamstrings": 0.25}'), -- kettlebell double windmill
    ('0554', 'abs', 'audit_windmill_plancha_invertida', '{"glutes": 0.25, "hamstrings": 0.25}'), -- kettlebell windmill
    ('3663', 'abs', 'audit_windmill_plancha_invertida', '{"glutes": 0.25, "hamstrings": 0.25}'), -- reverse plank with leg lift
    ('1688', 'quads', 'audit_zancada_con_giro', '{"glutes": 0.5, "obliques": 0.25}'), -- lunge with twist
    ('3582', 'glutes', 'audit_zancada_con_salto', '{"quadriceps": 0.5, "hamstrings": 0.25, "calves": 0.25}'), -- lunge with jump
    ('1732', 'triceps', 'audit_zancada_extension', '{"quadriceps": 0.25, "glutes": 0.25}'), -- dumbbell forward lunge triceps extension
    ('1410', 'glutes', 'audit_zancada_lateral_sentadilla_sumo', '{"quadriceps": 0.5, "adductors": 0.5, "hamstrings": 0.25}'), -- barbell lateral lunge
    ('3142', 'glutes', 'audit_zancada_lateral_sentadilla_sumo', '{"quadriceps": 0.5, "adductors": 0.5, "hamstrings": 0.25}'), -- smith sumo squat
    ('1008', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- band step-up
    ('0054', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- barbell lunge
    ('0078', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- barbell rear lunge
    ('0077', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- barbell rear lunge v. 2
    ('0114', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- barbell step-up
    ('3769', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- curtsey squat
    ('3635', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- dumbbell contralateral forward lunge
    ('0336', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- dumbbell lunge
    ('0381', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- dumbbell rear lunge
    ('0431', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- dumbbell step-up
    ('3470', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- forward lunge (male)
    ('0536', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- kettlebell lunge pass through
    ('1420', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- kneeling jump squat
    ('0769', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- smith sprint lunge
    ('1460', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- walking lunge
    ('3644', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}'), -- weighted lunge with swing
    ('3642', 'glutes', 'audit_zancadas_y_step_ups', '{"quadriceps": 0.5, "hamstrings": 0.25}') -- weighted stretch lunge
;

-- The statements below match catalog names exactly; a name missing from this
-- catalog must stop the migration instead of silently dropping a target or a
-- secondary.
-- A fresh database (local, CI) runs the migrations before the seed, so its
-- catalog is still empty here: no targets and no exercises (muscle_groups may
-- already hold the adductors row of 20261221100000). Nothing to check then;
-- the seed brings the corrected state.
do $$
declare
  missing text;
begin
  if not exists (select 1 from public.targets)
     and not exists (select 1 from public.gymbro_exercises) then
    return;
  end if;

  select string_agg(distinct a.target, ', ') into missing
    from audit_corrections a
   where a.target is not null
     and not exists (select 1 from public.targets t where t.name_en = a.target);
  if missing is not null then
    raise exception 'exercise muscle audit: catalog targets not found: %', missing;
  end if;

  select string_agg(distinct s.key, ', ') into missing
    from audit_corrections a, jsonb_each(a.secondary) s
   where not exists (select 1 from public.muscle_groups mg where mg.name_en = s.key);
  if missing is not null then
    raise exception 'exercise muscle audit: catalog muscle groups not found: %', missing;
  end if;
end;
$$;

-- Secondaries first: a correction must have none before its target goes null.
delete from public.exercise_muscle_correction_secondaries s
 using public.gymbro_exercises ge, audit_corrections a
 where s.gymbro_exercise_id = ge.id and ge.exercise_id = a.exercise_id;

insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
select ge.id, t.id, a.family
  from audit_corrections a
  join public.gymbro_exercises ge on ge.exercise_id = a.exercise_id
  left join public.targets t on t.name_en = a.target
on conflict (gymbro_exercise_id) do update
  set target_id = excluded.target_id, family = excluded.family;

insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
select ge.id, mg.id, (s.value #>> '{}')::numeric
  from audit_corrections a
  cross join lateral jsonb_each(a.secondary) s
  join public.gymbro_exercises ge on ge.exercise_id = a.exercise_id
  join public.muscle_groups mg on mg.name_en = s.key;

drop table audit_corrections;
