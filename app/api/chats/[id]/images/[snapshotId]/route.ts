import { authorizedForK12Chat, getChat, unauthorized } from "@/src/server";

/** Session-owned snapshots only: never opens a source path or accepts uploaded bytes. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; snapshotId: string }> }) {
	const { id, snapshotId } = await params;
	const record = getChat(id);
	if (record?.k12 && !authorizedForK12Chat(req, id)) return unauthorized();
	if (!/^[a-f0-9]{64}$/.test(snapshotId)) return Response.json({ error: "Not found" }, { status: 404 });
	const image = record?.imageSnapshots?.[snapshotId];
	if (!image) return Response.json({ error: "Not found" }, { status: 404 });
	return Response.json(image, { headers: { "Cache-Control": "private, no-store" } });
}
