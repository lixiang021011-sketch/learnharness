import { adultAuthorized, k12Store, unauthorized } from "@/src/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	if (!adultAuthorized(request)) return unauthorized();
	return Response.json({ profiles: k12Store.listProfiles() });
}

export async function POST(request: Request) {
	if (!adultAuthorized(request)) return unauthorized();
	const body = await request.json().catch(() => null);
	try {
		return Response.json(k12Store.createProfile(body), { status: 201 });
	} catch (error) {
		return Response.json({ error: error instanceof Error ? error.message : "Could not create profile" }, { status: 400 });
	}
}
