import { adultCookie, k12Store } from "@/src/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const body = await request.json().catch(() => null) as { pin?: unknown } | null;
	if (typeof body?.pin !== "string") {
		return Response.json({ error: "PIN is required" }, { status: 400 });
	}
	const token = await k12Store.unlock(body.pin);
	if (!token) return Response.json({ error: "Incorrect PIN" }, { status: 401 });
	return Response.json({ ok: true }, { headers: { "Set-Cookie": adultCookie(token) } });
}
