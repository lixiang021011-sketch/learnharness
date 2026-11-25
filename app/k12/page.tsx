import { cookies } from "next/headers";
import { K12Portal } from "@/components/k12/k12-portal.tsx";
import { k12MaterialPolicyProblem, k12Store } from "@/src/server";

export const dynamic = "force-dynamic";

export default async function K12Page() {
	const cookieStore = await cookies();
	const token = cookieStore.get("lh_k12_adult")?.value;
	const unlocked = Boolean(token && k12Store.verifyAdultToken(token));
	const status = k12Store.status();
	return (
		<K12Portal
			initialStatus={{ ...status, unlocked }}
			initialProfiles={unlocked ? k12Store.listProfiles() : []}
			materialProblem={unlocked ? k12MaterialPolicyProblem() : null}
		/>
	);
}
