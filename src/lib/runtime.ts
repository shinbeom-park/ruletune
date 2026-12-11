export function isProductionRuntime() {
  if (process.env.VERCEL_ENV === "production") return true;
  return (
    process.env.NODE_ENV === "production" && process.env.ALLOW_MOCK !== "1"
  );
}
