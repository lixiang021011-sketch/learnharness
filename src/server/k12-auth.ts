import { k12Store } from "../store/k12.ts";

export const K12_ADULT_COOKIE = "lh_k12_adult";
export const K12_CHILD_COOKIE = "lh_k12_child";

export function requestCookie(request: Request, name: string): string | null {
	const cookie = request.headers.get("cookie");
	if (!cookie) return null;
	for (const part of cookie.split(";")) {
		const separator = part.indexOf("=");
		if (separator < 0) continue;
		if (part.slice(0, separator).trim() === name) {
			return decodeURIComponent(part.slice(separator + 1).trim());
		}
	}
	return null;
}

export function adultAuthorized(request: Request): boolean {
	const token = requestCookie(request, K12_ADULT_COOKIE);
	return token !== null && k12Store.verifyAdultToken(token);
}

export function adultCookie(token: string): string {
	return `${K12_ADULT_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=1800`;
}

export function childCookie(token: string): string {
	return `${K12_CHILD_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=14400`;
}

export function clearedChildCookie(): string {
	return `${K12_CHILD_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export function childAuthorizedFor(request: Request, chatId: string): boolean {
	const token = requestCookie(request, K12_CHILD_COOKIE);
	return token !== null && k12Store.verifyChildToken(token, chatId);
}

export function authorizedForK12Chat(request: Request, chatId: string): boolean {
	return adultAuthorized(request) || childAuthorizedFor(request, chatId);
}

export function k12AdultOnlyApiPath(pathname: string): boolean {
	if (pathname === "/api/chats") return true;
	if (pathname === "/api/activity/abort") return false;
	return [
		"/api/settings",
		"/api/keys",
		"/api/models",
		"/api/custom-provider",
		"/api/graph",
		"/api/activity",
		"/api/themes",
		"/api/subscriptions",
		"/api/claude-code",
		"/api/stt",
		"/api/search",
	].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function k12AdultOnlyPagePath(pathname: string): boolean {
	return pathname === "/" ||
		pathname === "/chat" ||
		pathname.startsWith("/chat/") ||
		pathname === "/settings" ||
		pathname.startsWith("/settings/") ||
		pathname === "/plugins" ||
		pathname.startsWith("/plugins/");
}

export function clearedAdultCookie(): string {
	return `${K12_ADULT_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export function unauthorized(): Response {
	return Response.json({ error: "Adult authentication required" }, { status: 401 });
}
