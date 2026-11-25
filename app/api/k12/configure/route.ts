import { adultAuthorized, k12Store } from "@/src/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const body = await request.json().catch(() => null) as { pin?: unknown } | null;
	if (typeof body?.pin !== "string") {
		return Response.json({ error: "PIN is required" }, { status: 400 });
	}
	if (k12Store.status().enabled && !adultAuthorized(request)) {
		return Response.json({ error: "Adult authentication required" }, { status: 401 });
	}
	try {
		await k12Store.enable(body.pin);
		return Response.json({ ...k12Store.status(), unlocked: adultAuthorized(request) });
	} catch (error) {
		return Response.json({ error: error instanceof Error ? error.message : "Could not configure K12 mode" }, { status: 400 });
	}
}
