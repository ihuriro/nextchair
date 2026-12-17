const { z } = require("zod");
const env = z
  .object({
    PGHOST: z.string().min(1),
    PGDATABASE: z.string().min(1),
    PGUSER: z.string().min(1),
    PGPORT: z.coerce.number().int().positive(),
    PGPASSWORD: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    PORT: z.coerce.number().int().positive().default(4000),
    CLIENT_ORIGIN: z.url().default("http://localhost:5173"),
  })
  .parse(process.env);
const db = new (require("pg").Pool)({
  connectionTimeoutMillis: 3000,
  statement_timeout: 5000,
});
db.on("error", () => console.error("Idle PostgreSQL connection lost"));
module.exports = { env, db };
