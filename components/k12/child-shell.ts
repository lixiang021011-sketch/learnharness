export function isK12ChildPath(pathname: string): boolean {
	return pathname.startsWith("/k12/session/");
}

export function isK12StandalonePath(pathname: string): boolean {
	return pathname === "/k12" || pathname.startsWith("/k12/");
}
