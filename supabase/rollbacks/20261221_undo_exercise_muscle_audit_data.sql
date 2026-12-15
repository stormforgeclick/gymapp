-- Undoes 20261221110000_exercise_muscle_audit_data.sql: the corrections go back
-- to what 20261220100000_exercise_muscle_corrections.sql loaded. Each of the
-- 880 exercises of the audit loses its correction (its secondaries go with it,
-- on delete cascade); the 64 of them that 20261220100000 had corrected get
-- their earlier target, family and family secondaries back. Corrections of
-- exercises outside the audit are not touched. A database without one of these
-- exercises skips it, as the migration did. The app needs no change.
-- Run against the database as the owner.
begin;

-- The exercises of the audit.
delete from public.exercise_muscle_corrections c
 using public.gymbro_exercises ge
 where ge.id = c.gymbro_exercise_id
   and ge.exercise_id in (
     '0001', '0002', '0003', '0006', '0007', '0010', '0011', '0012', '0013', '0014',
     '0015', '0016', '0017', '0020', '0024', '0026', '0027', '0029', '0032', '0034',
     '0037', '0039', '0040', '0041', '0042', '0043', '0044', '0046', '0048', '0049',
     '0050', '0051', '0053', '0054', '0058', '0063', '0064', '0066', '0067', '0068',
     '0069', '0071', '0073', '0074', '0077', '0078', '0079', '0082', '0083', '0084',
     '0085', '0086', '0087', '0088', '0091', '0094', '0095', '0096', '0097', '0098',
     '0099', '0100', '0101', '0102', '0103', '0104', '0105', '0107', '0108', '0111',
     '0112', '0113', '0114', '0115', '0116', '0117', '0118', '0119', '0120', '0121',
     '0123', '0124', '0125', '0126', '0127', '0128', '0138', '0139', '0140', '0148',
     '0150', '0153', '0155', '0157', '0158', '0159', '0160', '0161', '0162', '0164',
     '0167', '0170', '0171', '0172', '0174', '0175', '0179', '0180', '0184', '0185',
     '0188', '0189', '0191', '0193', '0196', '0199', '0205', '0208', '0210', '0211',
     '0212', '0213', '0214', '0216', '0218', '0219', '0220', '0221', '0222', '0223',
     '0224', '0226', '0227', '0228', '0230', '0232', '0234', '0235', '0236', '0237',
     '0238', '0239', '0242', '0243', '0244', '0246', '0247', '0248', '0253', '0257',
     '0258', '0260', '0262', '0267', '0271', '0272', '0274', '0276', '0277', '0282',
     '0284', '0286', '0288', '0290', '0291', '0292', '0293', '0295', '0299', '0300',
     '0302', '0304', '0305', '0307', '0308', '0309', '0310', '0319', '0325', '0327',
     '0328', '0329', '0331', '0332', '0335', '0336', '0339', '0347', '0349', '0352',
     '0358', '0360', '0361', '0363', '0364', '0365', '0366', '0367', '0368', '0369',
     '0371', '0375', '0376', '0381', '0385', '0387', '0388', '0392', '0397', '0399',
     '0400', '0401', '0404', '0405', '0406', '0407', '0408', '0409', '0410', '0411',
     '0413', '0414', '0415', '0417', '0419', '0424', '0426', '0427', '0431', '0432',
     '0433', '0434', '0436', '0437', '0438', '0443', '0445', '0455', '0456', '0457',
     '0458', '0459', '0464', '0466', '0467', '0469', '0471', '0472', '0473', '0474',
     '0475', '0476', '0484', '0491', '0492', '0495', '0496', '0497', '0498', '0499',
     '0500', '0501', '0507', '0508', '0513', '0514', '0517', '0518', '0520', '0521',
     '0522', '0523', '0524', '0525', '0526', '0527', '0528', '0529', '0530', '0532',
     '0533', '0534', '0535', '0536', '0537', '0538', '0539', '0540', '0541', '0542',
     '0543', '0544', '0545', '0546', '0547', '0548', '0549', '0550', '0551', '0552',
     '0554', '0558', '0562', '0570', '0571', '0572', '0574', '0579', '0580', '0581',
     '0583', '0588', '0589', '0590', '0593', '0594', '0595', '0596', '0597', '0600',
     '0603', '0604', '0605', '0606', '0613', '0620', '0624', '0627', '0628', '0630',
     '0634', '0635', '0638', '0640', '0641', '0642', '0643', '0648', '0650', '0651',
     '0652', '0653', '0655', '0656', '0661', '0662', '0663', '0666', '0668', '0669',
     '0670', '0674', '0675', '0684', '0685', '0687', '0688', '0689', '0690', '0691',
     '0696', '0697', '0699', '0705', '0709', '0710', '0716', '0720', '0721', '0725',
     '0727', '0735', '0738', '0741', '0742', '0743', '0746', '0747', '0750', '0752',
     '0755', '0756', '0759', '0761', '0763', '0765', '0766', '0767', '0768', '0769',
     '0770', '0771', '0772', '0773', '0774', '0775', '0776', '0777', '0778', '0786',
     '0788', '0794', '0796', '0798', '0803', '0805', '0806', '0807', '0808', '0809',
     '0811', '0817', '0818', '0826', '0832', '0833', '0834', '0840', '0841', '0844',
     '0845', '0846', '0849', '0850', '0851', '0852', '0854', '0857', '0858', '0859',
     '0861', '0862', '0863', '0864', '0865', '0866', '0869', '0870', '0871', '0872',
     '0873', '0874', '0969', '0970', '0971', '0972', '0977', '0978', '0979', '0980',
     '0981', '0983', '0984', '0985', '0986', '0987', '0988', '0990', '0991', '0992',
     '0994', '0996', '0997', '0999', '1000', '1001', '1002', '1003', '1004', '1005',
     '1007', '1008', '1009', '1010', '1011', '1012', '1014', '1015', '1016', '1018',
     '1023', '1160', '1167', '1201', '1253', '1255', '1259', '1262', '1263', '1264',
     '1269', '1270', '1271', '1272', '1276', '1277', '1278', '1279', '1280', '1284',
     '1285', '1286', '1288', '1290', '1291', '1292', '1294', '1295', '1297', '1306',
     '1307', '1312', '1313', '1316', '1317', '1318', '1319', '1320', '1321', '1322',
     '1323', '1324', '1325', '1326', '1327', '1329', '1330', '1331', '1332', '1338',
     '1339', '1341', '1342', '1343', '1344', '1345', '1346', '1347', '1348', '1349',
     '1350', '1351', '1352', '1355', '1356', '1358', '1359', '1360', '1361', '1362',
     '1363', '1364', '1365', '1366', '1367', '1368', '1369', '1370', '1371', '1372',
     '1373', '1374', '1375', '1376', '1377', '1378', '1379', '1380', '1381', '1382',
     '1383', '1384', '1385', '1386', '1387', '1388', '1389', '1390', '1391', '1392',
     '1393', '1394', '1395', '1396', '1397', '1398', '1401', '1403', '1405', '1407',
     '1408', '1409', '1410', '1411', '1412', '1415', '1416', '1417', '1418', '1419',
     '1420', '1421', '1422', '1423', '1424', '1426', '1427', '1428', '1429', '1431',
     '1432', '1433', '1434', '1435', '1436', '1437', '1438', '1439', '1441', '1452',
     '1456', '1457', '1459', '1460', '1461', '1462', '1468', '1471', '1472', '1473',
     '1476', '1489', '1490', '1494', '1495', '1496', '1511', '1512', '1545', '1548',
     '1559', '1560', '1564', '1576', '1582', '1585', '1587', '1599', '1604', '1617',
     '1618', '1619', '1620', '1621', '1623', '1636', '1637', '1638', '1644', '1649',
     '1651', '1652', '1655', '1656', '1658', '1679', '1684', '1685', '1686', '1687',
     '1688', '1700', '1705', '1707', '1708', '1709', '1710', '1712', '1713', '1714',
     '1716', '1717', '1732', '1743', '1745', '1750', '1756', '1757', '1758', '1759',
     '1760', '1761', '1763', '1764', '1765', '1766', '1773', '1774', '1775', '2133',
     '2135', '2136', '2138', '2139', '2141', '2142', '2143', '2202', '2203', '2204',
     '2205', '2206', '2207', '2208', '2209', '2271', '2285', '2288', '2289', '2297',
     '2298', '2300', '2311', '2312', '2315', '2318', '2327', '2329', '2330', '2331',
     '2333', '2334', '2335', '2355', '2368', '2371', '2397', '2399', '2400', '2429',
     '2459', '2464', '2466', '2567', '2571', '2612', '2705', '2706', '2736', '2796',
     '2798', '2799', '2800', '2801', '2802', '2803', '2805', '2808', '2810', '2812',
     '2963', '2987', '3006', '3010', '3011', '3012', '3013', '3016', '3017', '3019',
     '3021', '3116', '3119', '3122', '3132', '3142', '3144', '3147', '3156', '3158',
     '3161', '3162', '3165', '3166', '3167', '3168', '3193', '3194', '3200', '3201',
     '3202', '3203', '3204', '3212', '3213', '3214', '3215', '3217', '3218', '3219',
     '3220', '3221', '3222', '3223', '3224', '3231', '3234', '3235', '3236', '3239',
     '3240', '3241', '3281', '3290', '3291', '3293', '3294', '3296', '3297', '3298',
     '3299', '3300', '3301', '3302', '3303', '3305', '3312', '3314', '3315', '3318',
     '3327', '3360', '3361', '3418', '3419', '3420', '3433', '3470', '3523', '3533',
     '3541', '3543', '3544', '3546', '3547', '3548', '3552', '3560', '3561', '3562',
     '3582', '3635', '3636', '3637', '3638', '3639', '3640', '3641', '3642', '3643',
     '3644', '3645', '3655', '3656', '3662', '3663', '3664', '3665', '3666', '3669',
     '3670', '3671', '3672', '3679', '3698', '3699', '3760', '3769', '3888', '5201'
   );

-- Their corrections before the audit, as in 20261220100000.
insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
select ge.id, t.id, c.family
  from (values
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
    ('0180', 'upper back', 'back_pull'), -- cable low seated row
    ('0189', 'upper back', 'back_pull'), -- cable one arm bent over row
    ('1319', 'upper back', 'back_pull'), -- cable palm rotational row
    ('0208', 'upper back', 'back_pull'), -- cable reverse-grip straight back seated high row
    ('1320', 'upper back', 'back_pull'), -- cable rope crossover seated row
    ('1321', 'upper back', 'back_pull'), -- cable rope elevated seated row
    ('1323', 'upper back', 'back_pull'), -- cable rope seated row
    ('0214', 'upper back', 'back_pull'), -- cable seated one arm alternate row
    ('0861', 'upper back', 'back_pull'), -- cable seated row
    ('0218', 'upper back', 'back_pull'), -- cable seated wide-grip row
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
    ('1359', 'upper back', 'back_pull'), -- smith bent over row
    ('1360', 'upper back', 'back_pull'), -- smith one arm row
    ('1361', 'upper back', 'back_pull'), -- smith reverse grip bent over row
    ('0046', 'quads', 'hack_squat'), -- barbell hack squat
    ('0741', 'quads', 'hack_squat'), -- sled closer hack squat
    ('0743', 'quads', 'hack_squat'), -- sled hack squat
    ('0755', 'quads', 'hack_squat'), -- smith hack squat
    ('1009', 'hamstrings', 'romanian_deadlift'), -- band stiff leg deadlift
    ('1023', 'hamstrings', 'romanian_deadlift'), -- band straight back stiff leg deadlift
    ('1010', 'hamstrings', 'romanian_deadlift'), -- band straight leg deadlift
    ('0085', 'hamstrings', 'romanian_deadlift'), -- barbell romanian deadlift
    ('0116', 'hamstrings', 'romanian_deadlift'), -- barbell straight leg deadlift
    ('1459', 'hamstrings', 'romanian_deadlift'), -- dumbbell romanian deadlift
    ('0432', 'hamstrings', 'romanian_deadlift'), -- dumbbell stiff leg deadlift
    ('0434', 'hamstrings', 'romanian_deadlift') -- dumbbell straight leg deadlift
  ) as c (exercise_id, target, family)
  join public.gymbro_exercises ge on ge.exercise_id = c.exercise_id
  join public.targets t on t.name_en = c.target;

-- Their family secondaries, as in 20261220100000 (only these three families
-- are among them), for the corrections just restored.
insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
select c.gymbro_exercise_id, mg.id, f.weight
  from public.exercise_muscle_corrections c
  join public.gymbro_exercises ge on ge.id = c.gymbro_exercise_id
  join (values
    ('hack_squat', 'glutes', 0.5),
    ('romanian_deadlift', 'glutes', 0.5),
    ('romanian_deadlift', 'lower back', 0.25),
    ('back_pull', 'biceps', 0.5),
    ('back_pull', 'forearms', 0.25)
  ) as f (family, muscle, weight) on f.family = c.family
  join public.muscle_groups mg on mg.name_en = f.muscle
 where ge.exercise_id in (
     '0027', '0046', '0049', '0064', '0085', '0116', '0118', '0159', '0160', '0180',
     '0189', '0208', '0214', '0218', '0248', '0292', '0293', '0432', '0434', '0497',
     '0498', '0499', '0522', '0541', '0571', '0574', '0588', '0589', '0606', '0741',
     '0743', '0755', '0861', '1009', '1010', '1023', '1313', '1317', '1319', '1320',
     '1321', '1323', '1329', '1331', '1344', '1345', '1348', '1349', '1350', '1351',
     '1359', '1360', '1361', '1459', '1773', '2298', '2300', '2327', '3017', '3156',
     '3158', '3161', '3162', '3200'
   );

commit;
