import {
	childAuthorizedFor,
	clearedChildCookie,
	finishK12Lesson,
	K12RequestError,
} from "@/src/server";

export const dynamic = "force-dynamic";

export async function POST(request?: Request) {
	const body = request
		? await request.json().catch(() => null) as { chatId?: unknown; stopReason?: unknown } | null
		: null;
	const chatId = typeof body?.chatId === "string" ? body.chatId : null;
	if (chatId) {
		if (!request || !childAuthorizedFor(request, chatId)) {
			return Response.json({ error: "Child authentication required" }, { status: 401 });
		}
		const stopReason = body?.stopReason === "time-limit" ? "time-limit" : "child";
		try {
			const summary = finishK12Lesson(chatId, stopReason);
			return Response.json({ ok: true, summary }, { headers: { "Set-Cookie": clearedChildCookie() } });
		} catch (error) {
			const status = error instanceof K12RequestError ? error.status : 500;
			return Response.json({ error: error instanceof Error ? error.message : "Could not finish K12 lesson" }, { status });
		}
	}
	return Response.json({ ok: true }, { headers: { "Set-Cookie": clearedChildCookie() } });
}
