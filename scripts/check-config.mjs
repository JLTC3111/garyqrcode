// Without these settings the pages still load, but the form, the staff sign-in and the rating
// total all fail. Stop a live release that lacks them, on Netlify or Vercel.
const liveRelease = process.env.VERCEL_ENV === "production" || (process.env.NETLIFY === "true" && process.env.CONTEXT === "production");
if (process.argv.includes("--live-releases-only") && !liveRelease) process.exit(0);

const required = ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
const missing = required.filter((name) => !process.env[name]?.trim());
const storageKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!storageKey?.trim()) missing.push("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)");

if (missing.length) {
  console.error(`Missing Customer Connect configuration: ${missing.join(", ")}`);
  console.error("Add them to the hosting project's environment variables, then deploy again.");
  process.exitCode = 1;
} else {
  console.log("Required Customer Connect environment variables are set.");
}
