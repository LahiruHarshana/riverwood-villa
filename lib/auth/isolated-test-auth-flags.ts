export function isIsolatedTestAuthRequested(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  if (env.VERCEL_ENV === "production") return false;
  if (env.RIVERWOOD_ISOLATED_TEST_AUTH !== "1") return false;
  if (!env.RIVERWOOD_ISOLATED_TEST_AUTH_SECRET) return false;
  return (env.MONGODB_DB_NAME || "").startsWith("riverwood_test_");
}
