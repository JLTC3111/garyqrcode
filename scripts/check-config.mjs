if (process.argv.includes("--vercel-production") && process.env.VERCEL_ENV !== "production") process.exit(0);

const required = ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
const missing = required.filter((name) => !process.env[name]?.trim());
const storageKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!storageKey?.trim()) missing.push("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)");

if (missing.length) {
  console.error(`Missing Customer Connect configuration: ${missing.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log("Required Customer Connect environment variables are set.");
}
