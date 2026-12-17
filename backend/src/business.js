const router = require("express").Router();
const { db } = require("./config");
const { authenticate, roles } = require("./auth");
const { z } = require("zod");
const A = "ADMIN",
  O = "OWNER",
  P = "PROFESSIONAL",
  C = "CUSTOMER";
const text = z.string().trim().min(1).max(100);
const id = z.number().int().positive().max(2147483647);
const duration = z.number().int().min(5).max(720);
const docs = [];
function check(ok, message = "State conflict", status = 409) {
  if (!ok) throw Object.assign(new Error(message), { businessStatus: status });
}
function route(method, path, access, shape, handler) {
  const schema = shape && z.strictObject(shape);
  const status = method === "post" ? 201 : method === "delete" ? 204 : 200;
  docs.push({ method, path, access, schema, status });
  router[method](
    path,
    ...(access ? [authenticate, roles(...access.split(","))] : []),
    async (req, res) => {
      const body = schema ? schema.parse(req.body) : {};
      const key =
        req.params.id === undefined ? null : id.parse(Number(req.params.id));
      const client = await db.connect();
      const list = async (sql, ...args) => (await client.query(sql, args)).rows;
      const one = async (...args) => {
        const row = (await list(...args))[0];
        check(row, "Resource unavailable", 404);
        return row;
      };
      try {
        await client.query("BEGIN");
        const data = await handler({ body, key, user: req.user, list, one });
        await client.query("COMMIT");
        if (status === 204) return res.status(204).end();
        res.status(status).json({ data });
      } catch (e) {
        await client.query("ROLLBACK");
        if (e.businessStatus)
          return res.status(e.businessStatus).json({ error: e.message });
        if (["23505", "23P01", "23503"].includes(e.code))
          return res
            .status(409)
            .json({ error: "Duplicate, overlapping or referenced record" });
        throw e;
      } finally {
        client.release();
      }
    },
  );
}
const salon = {
  name: text,
  location: text,
  slug: text.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
};
const service = { name: text, description: z.string().max(500).optional() };
for (const [table, fields, role] of [
  ["salons", salon, O],
  ["services", service, A],
]) {
  // SQL identifiers come only from these server-defined schemas.
  const path = "/" + table;
  const owned = role === O;
  route("get", path, null, null, ({ list }) =>
    list("SELECT * FROM " + table + " ORDER BY id"),
  );
  route("get", path + "/:id", null, null, ({ one, key }) =>
    one("SELECT * FROM " + table + " WHERE id=$1", key),
  );
  route("post", path, role, fields, ({ one, body, user }) =>
    owned
      ? one(
          "INSERT INTO salons(name,location,slug,owner_id) VALUES($1,$2,$3,$4) RETURNING *",
          body.name,
          body.location,
          body.slug,
          user.id,
        )
      : one(
          "INSERT INTO services(name,description) VALUES($1,$2) RETURNING *",
          body.name,
          body.description,
        ),
  );
  const scope = owned ? " AND owner_id=$2" : "";
  route(
    "patch",
    path + "/:id",
    role,
    Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [k, v.optional()]),
    ),
    ({ one, key, user, body }) => {
      const args = owned ? [key, user.id] : [key];
      const sets = Object.keys(body).map((k) => k + "=$" + args.push(body[k]));
      check(sets.length, "Provide a field to change", 400);
      return one(
        "UPDATE " +
          table +
          " SET " +
          sets.join(",") +
          " WHERE id=$1" +
          scope +
          " RETURNING *",
        ...args,
      );
    },
  );
  route("delete", path + "/:id", role, null, ({ one, key, user }) =>
    one(
      "DELETE FROM " + table + " WHERE id=$1" + scope + " RETURNING id",
      key,
      ...(owned ? [user.id] : []),
    ),
  );
}
route("get", "/professionals", null, null, ({ list }) =>
  list(
    "SELECT p.id,p.salon_id,u.full_name,p.availability,p.specialty,p.updated_at FROM professionals p JOIN users u ON u.id=p.user_id ORDER BY p.id",
  ),
);
route(
  "post",
  "/professionals",
  O,
  {
    salon_id: id,
    email: z.email(),
    specialty: z.enum(["BARBER", "BRAIDER", "BOTH"]),
  },
  async ({ one, user, body: b }) => {
    await one(
      "SELECT id FROM salons WHERE id=$1 AND owner_id=$2 FOR UPDATE",
      b.salon_id,
      user.id,
    );
    return one(
      "INSERT INTO professionals(user_id,salon_id,specialty) SELECT id,$2,$3 FROM users WHERE email=lower($1) AND role='PROFESSIONAL' RETURNING *",
      b.email,
      b.salon_id,
      b.specialty,
    );
  },
);
route(
  "patch",
  "/professionals/:id",
  P,
  { availability: z.enum(["OPEN", "PAUSED", "CLOSED"]) },
  ({ one, key, user, body }) =>
    one(
      "UPDATE professionals SET availability=$3 WHERE id=$1 AND user_id=$2 RETURNING *",
      key,
      user.id,
      body.availability,
    ),
);
route("get", "/professionals/:id/services", null, null, ({ list, key }) =>
  list(
    "SELECT s.name,f.* FROM professional_services f JOIN services s ON s.id=f.service_id WHERE f.professional_id=$1 AND active",
    key,
  ),
);
route(
  "put",
  "/professionals/:id/services",
  O,
  {
    service_id: id,
    price_rwf: z.number().int().min(0).max(100000000),
    duration_min: duration,
    active: z.boolean(),
  },
  async ({ one, key, user, body: b }) => {
    await one(
      "SELECT p.id FROM professionals p JOIN salons s ON s.id=p.salon_id WHERE p.id=$1 AND s.owner_id=$2 FOR UPDATE OF p",
      key,
      user.id,
    );
    return one(
      "INSERT INTO professional_services(professional_id,service_id,price_rwf,duration_min,active) VALUES($1,$2,$3,$4,$5) ON CONFLICT(professional_id,service_id) DO UPDATE SET price_rwf=$3,duration_min=$4,active=$5 RETURNING *",
      key,
      b.service_id,
      b.price_rwf,
      b.duration_min,
      b.active,
    );
  },
);
route("get", "/professionals/:id/queue", null, null, ({ list, key }) =>
  list(
    "SELECT ticket,status,people_ahead::int,updated_at,sum(duration_min+delay_min) OVER(ORDER BY people_ahead ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS workload_ahead_min FROM queue_board WHERE professional_id=$1 ORDER BY people_ahead",
    key,
  ),
);
route("get", "/visits", C + "," + P, null, ({ list, user }) =>
  list(
    "SELECT v.* FROM visits v JOIN professionals p ON p.id=v.professional_id WHERE v.customer_id=$1 OR p.user_id=$1 ORDER BY v.id DESC",
    user.id,
  ),
);
for (const [path, kind, extra] of [
  ["/visits", "REMOTE", {}],
  ["/walk-ins", "WALK_IN", { guest_name: text }],
  [
    "/appointments",
    "APPOINTMENT",
    { scheduled_start: z.iso.datetime({ offset: true }) },
  ],
]) {
  route(
    "post",
    path,
    kind === "WALK_IN" ? P : C,
    { professional_id: id, service_id: id, ...extra },
    async ({ one, user, body: b }) => {
      const p = await one(
        "SELECT * FROM professionals WHERE id=$1 FOR UPDATE",
        b.professional_id,
      );
      const walk = kind === "WALK_IN";
      if (walk) check(p.user_id === user.id, "Wrong professional", 403);
      check(p.availability === "OPEN", "Professional unavailable");
      if (b.scheduled_start)
        check(
          Date.parse(b.scheduled_start) > Date.now(),
          "Select a future time",
          422,
        );
      return one(
        "INSERT INTO visits(professional_id,service_id,customer_id,guest_name,kind,status,price_rwf,duration_min,scheduled_start,scheduled_end,arrived_at) SELECT professional_id,service_id,$3,$4,$5,$6,price_rwf,duration_min,$7::timestamptz,$7::timestamptz+duration_min*interval '1 minute',CASE WHEN $6='ARRIVED' THEN clock_timestamp() END FROM professional_services WHERE professional_id=$1 AND service_id=$2 AND active RETURNING *",
        p.id,
        b.service_id,
        walk ? null : user.id,
        b.guest_name,
        kind,
        walk ? "ARRIVED" : "WAITING",
        b.scheduled_start,
      );
    },
  );
}
route(
  "patch",
  "/visits/:id",
  C + "," + P,
  {
    action: z.enum([
      "CALL",
      "ARRIVE",
      "START",
      "DELAY",
      "COMPLETE",
      "CANCEL",
      "NO_SHOW",
    ]),
    delay_min: z.number().int().min(0).max(720).optional(),
  },
  async ({ one, list, key, user, body: b }) => {
    const p = await one(
      "SELECT p.* FROM professionals p JOIN visits v ON v.professional_id=p.id WHERE v.id=$1 FOR UPDATE OF p",
      key,
    );
    const v = await one("SELECT * FROM visits WHERE id=$1 FOR UPDATE", key);
    const staff = p.user_id === user.id;
    check(
      staff || (user.id === v.customer_id && b.action === "CANCEL"),
      "Permission denied",
      403,
    );
    const update = (set, ...args) =>
      one(
        "UPDATE visits SET " + set + " WHERE id=$1 RETURNING *",
        key,
        ...args,
      );
    const waiting = ["WAITING", "CONFIRMED"].includes(v.status);
    const appt = v.kind === "APPOINTMENT";
    const now = Date.now();
    if (b.action === "CANCEL") {
      check(waiting || v.status === "ARRIVED");
      return update("status='CANCELLED'");
    }
    if (b.action === "ARRIVE") {
      check(waiting);
      return update("status='ARRIVED',arrived_at=clock_timestamp()");
    }
    if (b.action === "DELAY") {
      check(v.status === "IN_SERVICE" && b.delay_min !== undefined);
      return update("delay_min=$2", b.delay_min);
    }
    if (b.action === "COMPLETE") {
      check(v.status === "IN_SERVICE");
      return update("status='DONE',finished_at=clock_timestamp()");
    }
    if (b.action === "NO_SHOW") {
      check(
        v.status === "CONFIRMED" && v.confirm_by <= now,
        "Grace period still active or ticket not called",
      );
      return update("status='NO_SHOW'");
    }
    check(
      !(
        await list(
          "SELECT id FROM visits WHERE professional_id=$1 AND status='IN_SERVICE'",
          p.id,
        )
      ).length,
      "Chair occupied",
    );
    if (appt) check(v.scheduled_start <= now, "Appointment not due");
    else {
      const first = await one(
        "SELECT ticket FROM queue_board WHERE professional_id=$1 ORDER BY people_ahead LIMIT 1",
        p.id,
      );
      check(first.ticket === key, "Another customer is ahead");
      check(
        !(
          await list(
            "SELECT id FROM visits WHERE professional_id=$1 AND kind='APPOINTMENT' AND status IN ('WAITING','CONFIRMED','ARRIVED') AND scheduled_start<clock_timestamp()+$2*interval '1 minute' AND scheduled_end>clock_timestamp()",
            p.id,
            v.duration_min,
          )
        ).length,
        "Reserved appointment window",
      );
    }
    if (b.action === "CALL") {
      check(v.status === "WAITING");
      return update(
        "status='CONFIRMED',confirm_by=clock_timestamp()+interval '5 minutes'",
      );
    }
    check(v.status === "ARRIVED", "Verify arrival first");
    return update("status='IN_SERVICE',started_at=clock_timestamp()");
  },
);
module.exports = { router, docs };
