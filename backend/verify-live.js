const base = new URL(process.argv[2]);
if (base.protocol !== "https:") throw Error("Expected HTTPS");
async function check() {
  for (const path of [
    "/api/v1/health",
    "/docs/",
    "/openapi.json",
    "/api/v1/professionals",
    "/api/v1/professionals/1/queue",
    "/api/v1/auth/me",
  ]) {
    const response = await fetch(new URL(path, base), {
      signal: AbortSignal.timeout(120000),
    });
    console.log(response.status, path);
    if (response.status !== (path.endsWith("/me") ? 401 : 200))
      throw Error("Unexpected HTTP status");
    if (path === "/docs/") {
      if (!(await response.text()).includes("Swagger"))
        throw Error("Swagger missing");
      continue;
    }
    const json = await response.json();
    if (path.endsWith("health") && json.data?.database !== "connected")
      throw Error("Database unavailable");
    if (path.endsWith(".json") && !json.paths?.["/visits"])
      throw Error("API spec missing");
    if (path.endsWith("professionals") && !json.data?.length)
      throw Error("Missing professionals");
    if (path.endsWith("queue")) console.table(json.data);
  }
}
check().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
