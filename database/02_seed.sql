-- Synthetic demonstration only. Safe to repeat without resetting an existing queue.
BEGIN;
INSERT INTO users(full_name,email,role) VALUES
 ('Owner Demo','owner@example.test','OWNER'),('Eric','eric@example.test','PROFESSIONAL'),
 ('Aline','aline@example.test','PROFESSIONAL'),('Baraka','baraka@example.test','CUSTOMER'),
 ('Admin Demo','admin@example.test','ADMIN') ON CONFLICT (email) DO NOTHING;
INSERT INTO salons(owner_id,name,location,slug)
 SELECT id,'NextChair Demo','Kicukiro, Kigali','demo-kicukiro' FROM users
 WHERE email='owner@example.test' ON CONFLICT (slug) DO NOTHING;
INSERT INTO professionals(user_id,salon_id,specialty,availability)
 SELECT u.id,s.id,CASE WHEN u.email='eric@example.test' THEN 'BARBER' ELSE 'BRAIDER' END,'OPEN'
 FROM users u CROSS JOIN salons s WHERE s.slug='demo-kicukiro'
 AND u.email IN ('eric@example.test','aline@example.test') ON CONFLICT DO NOTHING;
INSERT INTO services(name) VALUES ('Haircut'),('Beard trim'),('Box braids') ON CONFLICT DO NOTHING;
INSERT INTO professional_services(professional_id,service_id,duration_min,price_rwf)
 SELECT p.id,s.id,x.minutes,x.price FROM (VALUES
 ('eric@example.test','Haircut',30,3000),('eric@example.test','Beard trim',15,1500),
 ('aline@example.test','Box braids',180,40000)) x(email,service,minutes,price)
 JOIN users u ON u.email=x.email JOIN professionals p ON p.user_id=u.id
 JOIN services s ON s.name=x.service ON CONFLICT DO NOTHING;
-- One customer in the chair, Baraka remotely queued, then a later walk-in.
DO $$
DECLARE offer professional_services%ROWTYPE;
BEGIN
 IF NOT EXISTS (SELECT FROM visits) THEN
 SELECT ps.* INTO STRICT offer FROM professional_services ps JOIN services s ON s.id=ps.service_id
 JOIN professionals p ON p.id=ps.professional_id JOIN users u ON u.id=p.user_id
 WHERE s.name='Haircut' AND u.email='eric@example.test';
 INSERT INTO visits(professional_id,service_id,price_rwf,duration_min,kind,guest_name,customer_id,status,arrived_at,started_at)
 VALUES
 (offer.professional_id,offer.service_id,3000,30,'WALK_IN','Guest A',NULL,'IN_SERVICE',now(),now()),
 (offer.professional_id,offer.service_id,3000,30,'REMOTE',NULL,(SELECT id FROM users WHERE email='baraka@example.test'),'WAITING',NULL,NULL),
 (offer.professional_id,offer.service_id,3000,30,'WALK_IN','Guest B',NULL,'ARRIVED',now(),NULL);
 END IF;
END $$;
COMMIT;
