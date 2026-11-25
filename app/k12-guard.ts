import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { k12Store } from "@/src/server";

/** Adult application pages are unavailable while K12 is enabled unless the
 *  signed adult cookie is live. K12 routes do not call this guard. */
export async function requireAdultPageAccess(): Promise<void> {
	if (!k12Store.status().enabled) return;
	const token = (await cookies()).get("lh_k12_adult")?.value;
	if (!token || !k12Store.verifyAdultToken(token)) redirect("/k12");
}
