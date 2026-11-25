import {
	adultAuthorized,
	deleteK12Profile,
	K12RequestError,
	k12Store,
	unauthorized,
} from "@/src/server";

export const dynamic = "force-dynamic";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
	if (!adultAuthorized(request)) return unauthorized();
	const { id } = await params;
	const body = await request.json().catch(() => null);
	try {
		return Response.json(k12Store.updateProfile(id, body));
	} catch (error) {
		const message = error instanceof Error ? error.message : "Could not update profile";
		return Response.json({ error: message }, { status: message === "Profile not found" ? 404 : 400 });
	}
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
	if (!adultAuthorized(request)) return unauthorized();
	const { id } = await params;
	const body = await request.json().catch(() => null) as { confirm?: unknown } | null;
	try {
		await deleteK12Profile(id, body?.confirm);
		return Response.json({ ok: true });
	} catch (error) {
		const status = error instanceof K12RequestError ? error.status : 500;
		return Response.json({ error: error instanceof Error ? error.message : "Could not delete profile" }, { status });
	}
}
