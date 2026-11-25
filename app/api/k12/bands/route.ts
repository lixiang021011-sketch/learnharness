import {
	adultAuthorized,
	correctK12SkillBand,
	K12RequestError,
	resetK12SkillBand,
	unauthorized,
} from "@/src/server";

export const dynamic = "force-dynamic";

function failure(error: unknown) {
	const status = error instanceof K12RequestError ? error.status : 500;
	return Response.json(
		{ error: error instanceof Error ? error.message : "Could not update K12 strand band" },
		{ status },
	);
}

export async function PATCH(request: Request) {
	if (!adultAuthorized(request)) return unauthorized();
	try {
		const body = await request.json().catch(() => null);
		return Response.json({ profile: correctK12SkillBand(body) });
	} catch (error) {
		return failure(error);
	}
}

export async function DELETE(request: Request) {
	if (!adultAuthorized(request)) return unauthorized();
	try {
		return Response.json({
			profile: resetK12SkillBand(new URL(request.url).searchParams.get("skill")),
		});
	} catch (error) {
		return failure(error);
	}
}
