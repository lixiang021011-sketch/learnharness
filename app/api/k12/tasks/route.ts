import {
	adultAuthorized,
	childCookie,
	clearedAdultCookie,
	createK12Task,
	K12RequestError,
	listK12Tasks,
	k12Store,
	unauthorized,
} from "@/src/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	if (!adultAuthorized(request)) return unauthorized();
	const profileId = new URL(request.url).searchParams.get("profileId") ?? "";
	try {
		return Response.json({ tasks: listK12Tasks(profileId) });
	} catch (error) {
		const status = error instanceof K12RequestError ? error.status : 500;
		return Response.json({ error: error instanceof Error ? error.message : "Could not list K12 tasks" }, { status });
	}
}

export async function POST(request: Request) {
	if (!adultAuthorized(request)) return unauthorized();
	const body = await request.json().catch(() => null) as {
		profileId?: unknown;
		title?: unknown;
		goal?: unknown;
		kind?: unknown;
		preference?: unknown;
	} | null;
	try {
		const task = createK12Task(body?.profileId, body);
		const headers = new Headers();
		headers.append("Set-Cookie", clearedAdultCookie());
		headers.append("Set-Cookie", childCookie(k12Store.createChildToken(task.id)));
		return Response.json({ id: task.id, title: task.title }, { status: 201, headers });
	} catch (error) {
		const status = error instanceof K12RequestError ? error.status : 500;
		return Response.json({ error: error instanceof Error ? error.message : "Could not create K12 task" }, { status });
	}
}
