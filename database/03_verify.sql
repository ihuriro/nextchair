-- Run immediately after seeding. All temporary changes are rolled back.
BEGIN;
DO $$
DECLARE a visits%ROWTYPE; t timestamptz := '2035-01-01 09:00+02';
BEGIN
 SELECT v.* INTO STRICT a FROM visits v JOIN users u ON u.id=v.customer_id
 WHERE u.email='baraka@example.test' AND v.kind='REMOTE' AND v.status='WAITING';
 IF (SELECT people_ahead FROM queue_board WHERE ticket=a.id) IS DISTINCT FROM 1::bigint
 OR (SELECT count(*) FROM queue_board WHERE professional_id=a.professional_id)<>3
 THEN RAISE EXCEPTION 'Expected a fresh three-person demo queue'; END IF;
 BEGIN
 INSERT INTO visits(professional_id,service_id,customer_id,kind,price_rwf,duration_min)
 VALUES(a.professional_id,a.service_id,a.customer_id,'REMOTE',3000,30);
 RAISE EXCEPTION 'Duplicate ticket accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 UPDATE visits SET status='IN_SERVICE',arrived_at=now(),started_at=now() WHERE id=a.id;
 RAISE EXCEPTION 'Two people in one chair';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 UPDATE visits SET duration_min=0 WHERE id=a.id;
 RAISE EXCEPTION 'Invalid duration accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE visits SET service_id=(SELECT id FROM services WHERE name='Box braids') WHERE id=a.id;
 RAISE EXCEPTION 'Unsupported service accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 INSERT INTO visits(professional_id,service_id,customer_id,kind,price_rwf,duration_min,scheduled_start,scheduled_end)
 VALUES(a.professional_id,a.service_id,a.customer_id,'APPOINTMENT',3000,30,t,t+interval '30 min'),
 (a.professional_id,a.service_id,a.customer_id,'APPOINTMENT',3000,30,t+interval '30 min',t+interval '60 min');
 BEGIN
 INSERT INTO visits(professional_id,service_id,customer_id,kind,price_rwf,duration_min,scheduled_start,scheduled_end)
 VALUES(a.professional_id,a.service_id,a.customer_id,'APPOINTMENT',3000,30,t+interval '10 min',t+interval '40 min');
 RAISE EXCEPTION 'Overlap accepted';
 EXCEPTION WHEN exclusion_violation THEN NULL; END;
 UPDATE visits SET status='DONE',finished_at=clock_timestamp() WHERE status='IN_SERVICE' AND professional_id=a.professional_id;
 IF (SELECT people_ahead FROM queue_board WHERE ticket=a.id) IS DISTINCT FROM 0::bigint
 THEN RAISE EXCEPTION 'Queue failed to advance'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS' AS result, ticket,status,people_ahead FROM queue_board ORDER BY professional_id,people_ahead;
