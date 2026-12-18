const express = require("express");
const { env, db } = require("./config");
const { router, authenticate, roles } = require("./auth");
const app = express();
if (process.env.RENDER === "true") app.set("trust proxy", 1);
app.use(
  require("helmet")(),
  require("cors")({ origin: env.CLIENT_ORIGIN }),
  express.json({ limit: "16kb" }),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(
  express.static(
    require("node:path").resolve(__dirname, "../../frontend/dist"),
  ),
);
app.get("/api/v1/health", async (req, res) => {
  try {
    await db.query("SELECT id FROM users LIMIT 0");
    res.json({ data: { status: "ok", database: "connected" } });
  } catch {
    res.status(503).json({ error: "Database unavailable" });
  }
});
app.use(
  [
    "/api/v1/auth/login",
    "/api/v1/auth/register",
    "/api/v1/auth/change-password",
  ],
  require("express-rate-limit").rateLimit({
    limit: 15,
    windowMs: 60000,
    skipSuccessfulRequests: true,
    message: { error: "Too many attempts" },
  }),
);
app.use("/api/v1/auth", router);
app.get(
  "/api/v1/admin/stats",
  authenticate,
  roles("ADMIN"),
  async (req, res) => {
    const { rows } = await db.query(
      "SELECT role,count(*)::int AS total FROM users GROUP BY role",
    );
    res.json({ data: rows });
  },
);
app.use("/api/v1/admin", require("./admin").router);
require("./docs")(app);
app.use("/api/v1", require("./business").router);
app.use((req, res) => res.status(404).json({ error: "Route not found" }));
app.use((err, req, res, next) => {
  if (err instanceof require("zod").ZodError)
    return res.status(400).json({
      error: "Invalid fields",
      details: err.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      })),
    });
  if (err.status === 400 || err.status === 413)
    return res.status(err.status).json({ error: "Invalid request body" });
  console.error(err.code || err.name);
  res.status(500).json({ error: "Server error" });
});
module.exports = app;
