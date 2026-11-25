import { clearedChildCookie } from "@/src/server";

export const dynamic = "force-dynamic";

export async function POST() {
	return Response.json({ ok: true }, { headers: { "Set-Cookie": clearedChildCookie() } });
}
