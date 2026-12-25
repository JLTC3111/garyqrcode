import { and, between, count, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { customerSubmissions as submissions } from "@/db/schema";
import { logFailure } from "@/lib/log-failure";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// A fixed, all-time aggregate. Never accept filters or expose individual submissions.
export async function GET() {
  try {
    const [totals] = await getDb().select({
      count: count(),
      totalStars: sql<number>`coalesce(sum(${submissions.overallRating}), 0)`.mapWith(Number),
    }).from(submissions).where(and(
      inArray(submissions.intent, ["feedback", "both"]),
      between(submissions.overallRating, 1, 5),
      sql`${submissions.services} @> '["home"]'::jsonb`,
    ));
    return Response.json({ count: totals.count, totalStars: totals.totalStars }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=15" },
    });
  } catch (error) {
    logFailure("Reading ratings", error);
    return Response.json({ error: "Ratings unavailable" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
