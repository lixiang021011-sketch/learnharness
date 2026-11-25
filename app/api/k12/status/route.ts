import { adultAuthorized, k12Store } from "@/src/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	const status = k12Store.status();
	return Response.json({
		enabled: status.enabled,
		unlocked: adultAuthorized(request),
		profileCount: status.profileCount,
	});
}
