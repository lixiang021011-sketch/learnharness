import fs from "node:fs";
import path from "node:path";
import { PATHS } from "../../config.ts";
import { parseFileAccessSettings } from "../core/file-access.ts";
import { writeFileAtomicSync } from "../store/atomic-write.ts";

const MANAGED_MATERIALS_NAME = "english-1-9";
const INSTALL_ERROR = "The bundled K12 materials could not be configured. Repair or reinstall LearnHarness, then retry.";

export interface BundledK12MaterialsResult {
	folder: string;
	copiedFiles: number;
	settingsUpdated: boolean;
}

interface EnsureBundledK12MaterialsOptions {
	sourceDir?: string;
	dataDir?: string;
}

function copyMissingTree(source: string, destination: string): number {
	const sourceStat = fs.lstatSync(source);
	if (sourceStat.isSymbolicLink()) throw new Error(INSTALL_ERROR);
	let destinationStat: fs.Stats | null = null;
	try {
		destinationStat = fs.lstatSync(destination);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}

	if (sourceStat.isDirectory()) {
		if (destinationStat && (!destinationStat.isDirectory() || destinationStat.isSymbolicLink())) {
			throw new Error(INSTALL_ERROR);
		}
		if (!destinationStat) fs.mkdirSync(destination, { recursive: true });
		let copied = 0;
		for (const name of fs.readdirSync(source).sort()) {
			copied += copyMissingTree(
				path.join(/* turbopackIgnore: true */ source, name),
				path.join(/* turbopackIgnore: true */ destination, name),
			);
		}
		return copied;
	}

	if (!sourceStat.isFile()) throw new Error(INSTALL_ERROR);
	if (destinationStat) {
		if (!destinationStat.isFile() || destinationStat.isSymbolicLink()) throw new Error(INSTALL_ERROR);
		return 0;
	}
	fs.mkdirSync(path.dirname(destination), { recursive: true });
	try {
		fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
		return 1;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "EEXIST") return 0;
		throw error;
	}
}

function configureFileAccess(settingsFile: string, managedFolder: string): boolean {
	let parsed: Record<string, unknown> = { version: 1 };
	try {
		const raw = fs.readFileSync(settingsFile, "utf8");
		const value = JSON.parse(raw) as unknown;
		if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(INSTALL_ERROR);
		parsed = value as Record<string, unknown>;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(INSTALL_ERROR);
	}

	const currentAgent = parsed.agent === undefined ? {} : parsed.agent;
	if (!currentAgent || typeof currentAgent !== "object" || Array.isArray(currentAgent)) throw new Error(INSTALL_ERROR);
	const agent = currentAgent as Record<string, unknown>;
	const parsedAccess = agent.fileAccess === undefined
		? { ok: true as const, settings: { restricted: false, folders: [] } }
		: parseFileAccessSettings(agent.fileAccess);
	if (!parsedAccess.ok) throw new Error(INSTALL_ERROR);

	const folders = parsedAccess.settings.folders.includes(managedFolder)
		? parsedAccess.settings.folders
		: [...parsedAccess.settings.folders, managedFolder];
	const next = {
		...parsed,
		version: parsed.version ?? 1,
		agent: {
			...agent,
			fileAccess: { restricted: true, folders },
		},
	};
	const text = JSON.stringify(next, null, "\t");
	let previous = "";
	try {
		previous = fs.readFileSync(settingsFile, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(INSTALL_ERROR);
	}
	if (text === previous) return false;
	fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
	writeFileAtomicSync(settingsFile, text, { allowInPlaceFallback: true });
	return true;
}

/** Release the bundled English course pack into app-managed user data, then
 *  merge its folder into the existing restricted File access policy. Existing
 *  files win so a parent's notes or edits are never overwritten. No source
 *  path means this is a non-desktop build and the function is a no-op. */
export function ensureBundledK12Materials(
	options: EnsureBundledK12MaterialsOptions = {},
): BundledK12MaterialsResult | null {
	const sourceDir = options.sourceDir ?? process.env.LH_K12_BUNDLED_MATERIALS;
	if (!sourceDir) return null;
	const dataDir = path.resolve(/* turbopackIgnore: true */ options.dataDir ?? PATHS.data);
	const source = path.resolve(/* turbopackIgnore: true */ sourceDir);
	let sourceStat: fs.Stats;
	try {
		sourceStat = fs.lstatSync(source);
	} catch {
		throw new Error(INSTALL_ERROR);
	}
	if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink()) throw new Error(INSTALL_ERROR);

	const managedFolder = path.join(/* turbopackIgnore: true */ dataDir, "materials", MANAGED_MATERIALS_NAME);
	fs.mkdirSync(dataDir, { recursive: true });
	const copiedFiles = copyMissingTree(source, managedFolder);
	const settingsUpdated = configureFileAccess(
		path.join(/* turbopackIgnore: true */ dataDir, "settings.json"),
		managedFolder,
	);
	return { folder: managedFolder, copiedFiles, settingsUpdated };
}
