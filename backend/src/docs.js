const { z } = require("zod");
const ui = require("swagger-ui-express");
const login = { email: z.email(), password: z.string().min(10) };
const endpoints = [...require("./business").docs, ...require("./admin").docs];
for (const [method, path, access, shape, status = 200] of [
  ["get", "/health"],
  [
    "post",
    "/auth/register",
    null,
    { ...login, full_name: z.string().min(2) },
    201,
  ],
  ["post", "/auth/login", null, login],
  ["get", "/auth/me", "Signed in"],
  ["patch", "/auth/me", "Signed in", { full_name: z.string().min(2) }],
  [
    "patch",
    "/auth/change-password",
    "Signed in",
    { current_password: login.password, new_password: login.password },
    204,
  ],
  ["get", "/admin/stats", "ADMIN"],
])
  endpoints.push({
    method,
    path,
    access,
    schema: shape && z.strictObject(shape),
    status,
  });
const doc = {
  openapi: "3.1.0",
  info: {
    title: "NextChair | Kigali",
    version: "1.0.0",
    description:
      "Login and copy data.access_token into Authorize. Visit actions are performed by the assigned professional. Customers can cancel their own pending visits.",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: {},
};
for (const { method, path, access, schema, status, query } of endpoints) {
  const url = path.replace(":id", "{id}");
  const op = {
    tags: [path.split("/")[1]],
    summary: method.toUpperCase() + " " + path + " · " + (access || "Public"),
    security: access ? [{ bearer: [] }] : [],
    responses: {
      [status]: { description: require("http").STATUS_CODES[status] },
      default: {
        description:
          "400 invalid fields, 401 invalid token, 403 forbidden, 404 missing, 409 conflict, 422 past appointment, 429 rate limited, 503 database unavailable",
        content: {
          "application/json": { example: { error: "State conflict" } },
        },
      },
    },
  };
  if (query)
    op.parameters = Object.entries(z.toJSONSchema(query).properties).map(
      ([name, schema]) => ({ name, in: "query", required: false, schema }),
    );
  if (schema) {
    const json = z.toJSONSchema(schema);
    delete json.$schema;
    op.requestBody = {
      required: true,
      content: { "application/json": { schema: json } },
    };
  }
  if (path.includes(":id"))
    op.parameters = [
      {
        in: "path",
        name: "id",
        required: true,
        schema: { type: "integer", minimum: 1 },
      },
    ];
  doc.paths[url] ??= {};
  doc.paths[url][method] = op;
}
module.exports = (app) => {
  app.get("/openapi.json", (req, res) => res.json(doc));
  app.use("/docs", ui.serve, ui.setup(doc));
};
