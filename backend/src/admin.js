const { db } = require("./config");
const { authenticate, roles } = require("./auth");
const { z } = require("zod");
const router = require("express").Router();
const statuses = [
  "WAITING",
  "CONFIRMED",
  "ARRIVED",
  "IN_SERVICE",
  "DONE",
  "CANCELLED",
  "NO_SHOW",
];
const filters = {
  users: {
    role: z.enum(["CUSTOMER", "PROFESSIONAL", "OWNER", "ADMIN"]).optional(),
  },
  visits: {
    status: z.enum(statuses).optional(),
    kind: z.enum(["REMOTE", "WALK_IN", "APPOINTMENT"]).optional(),
  },
};
const docs = [];
function get(name, params, sql) {
  const query = z.strictObject(params);
  docs.push({
    method: "get",
    path: "/admin/" + name,
    access: "ADMIN",
    status: 200,
    query,
  });
  router.get("/" + name, authenticate, roles("ADMIN"), async (req, res) => {
    const q = query.parse(req.query);
    const values = Object.keys(params).map((k) =>
      k === "page" ? ((q.page ?? 1) - 1) * 20 : (q[k] ?? null),
    );
    const { rows } = await db.query(sql, values);
    res.json({
      data:
        name === "overview"
          ? rows[0]
          : {
              page: q.page ?? 1,
              hasMore: rows.length > 20,
              items: rows.slice(0, 20),
            },
    });
  });
}
get(
  "overview",
  {},
  `
 SELECT now() AS snapshot,
 (SELECT count(*)::int FROM users WHERE role='CUSTOMER') customers,
 (SELECT count(*)::int FROM salons) salons,
 (SELECT count(*)::int FROM professionals WHERE specialty IN ('BARBER','BOTH')) barbers,
 (SELECT count(*)::int FROM professionals WHERE specialty IN ('BRAIDER','BOTH')) braiders,
 (SELECT count(DISTINCT professional_id)::int FROM queue_board) active_queues,
 (SELECT count(*)::int FROM queue_board WHERE status<>'IN_SERVICE') waiting,
 count(*) FILTER (WHERE kind='APPOINTMENT' AND status IN ('WAITING','CONFIRMED','ARRIVED'))::int pending,
 count(*) FILTER (WHERE status='IN_SERVICE')::int in_service,
 count(*) FILTER (WHERE status='DONE')::int completed,
 count(*) FILTER (WHERE status='CANCELLED')::int cancelled,
 count(*) FILTER (WHERE status='NO_SHOW')::int no_shows,
 count(*)::int total FROM visits`,
);
const page = z.coerce.number().int().min(1).max(10000000).optional();
get(
  "users",
  { page, ...filters.users },
  `SELECT id,full_name,role,created_at FROM users
 WHERE ($2::text IS NULL OR role=$2) ORDER BY id DESC LIMIT 21 OFFSET $1`,
);
get(
  "visits",
  { page, ...filters.visits },
  `SELECT v.id,v.kind,v.status,v.scheduled_start,v.updated_at,v.price_rwf,
 s.name AS service,shop.name AS salon,u.full_name AS professional,
 coalesce(c.full_name,v.guest_name) AS customer
 FROM visits v JOIN professionals p ON p.id=v.professional_id JOIN users u ON p.user_id=u.id
 JOIN salons shop ON shop.id=p.salon_id JOIN services s ON s.id=v.service_id
 LEFT JOIN users c ON c.id=v.customer_id
 WHERE ($2::text IS NULL OR v.status=$2) AND ($3::text IS NULL OR v.kind=$3)
 ORDER BY v.updated_at DESC,v.id DESC LIMIT 21 OFFSET $1`,
);
module.exports = { router, docs };
