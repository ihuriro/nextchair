-- Private examiner demonstration only. No passwords or contact details.
SELECT p.id, u.full_name, s.name AS salon, svc.name AS service, ps.duration_min, ps.price_rwf
FROM professionals p JOIN users u ON u.id=p.user_id JOIN salons s ON s.id=p.salon_id
JOIN professional_services ps ON ps.professional_id=p.id JOIN services svc ON svc.id=ps.service_id;

SELECT b.ticket, coalesce(u.full_name,v.guest_name) AS customer,v.kind,b.status,b.people_ahead
FROM queue_board b JOIN visits v ON v.id=b.ticket LEFT JOIN users u ON u.id=v.customer_id
ORDER BY b.professional_id,b.people_ahead;
