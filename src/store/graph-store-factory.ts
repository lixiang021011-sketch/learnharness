import * as fs from "node:fs";
import * as path from "node:path";
import type {
	CoverageEntry,
	ExtractionRunUsage,
	GraphChain,
	GraphNode,
	NotesSource,
	Position,
	ProvenancePoint,
	SessionCheckpoint,
} from "../core/contracts.ts";
import type { GraphStore } from "../core/ports.ts";
import { writeFileAtomicSync, removeLeftoverTemps } from "./atomic-write.ts";
import { assertGraphFormat, ensureGraphFormat } from "./graph-format.ts";

function files(root: string) {
	return {
		nodes: path.join(root, "nodes.jsonl"),
		chains: path.join(root, "chains.jsonl"),
		sessions: path.join(root, "sessions.jsonl"),
		coverage: path.join(root, "coverage.jsonl"),
		sources: path.join(root, "sources.json"),
		positions: path.join(root, "positions.json"),
		format: path.join(root, "format.json"),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

const isString = (value: unknown): value is string => typeof value === "string";
const isProvenancePoint = (value: unknown): value is ProvenancePoint =>
	isRecord(value) && isString(value.chatId) && isString(value.messageId);
const isGraphNode = (value: unknown): value is GraphNode =>
	isRecord(value) && isString(value.id) && isString(value.name) && isString(value.statement) &&
	Array.isArray(value.aliases) && value.aliases.every(isString) && isString(value.createdAt) &&
	Array.isArray(value.provenance) && value.provenance.every(isProvenancePoint);
const isGraphChain = (value: unknown): value is GraphChain =>
	isRecord(value) && isString(value.id) && Array.isArray(value.premises) && value.premises.length > 0 &&
	value.premises.every(isString) && isString(value.conclusion) && Array.isArray(value.provenance) &&
	value.provenance.every(isProvenancePoint) && isString(value.createdAt);
const isCheckpoint = (value: unknown): value is SessionCheckpoint =>
	isRecord(value) && isString(value.chatId) && isString(value.foldedAt);
const isCoverage = (value: unknown): value is CoverageEntry =>
	isRecord(value) && isString(value.chatId) && isString(value.fp) && typeof value.tokens === "number" && isString(value.foldedAt);
const isNotesSource = (value: unknown): value is NotesSource =>
	isRecord(value) && isString(value.id) && isString(value.filePath) && isString(value.importedAt);
const isPosition = (value: unknown): value is Position =>
	isRecord(value) && typeof value.x === "number" && Number.isFinite(value.x) &&
	typeof value.y === "number" && Number.isFinite(value.y);

export function createGraphStore(root: string): GraphStore {
	const paths = files(root);
	const appendLine = <T>(file: string, record: T): void => {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		ensureGraphFormat(paths.format);
		fs.appendFileSync(file, `${JSON.stringify(record)}\n`, "utf-8");
	};
	const readValid = <T>(file: string, valid: (value: unknown) => value is T): T[] => {
		assertGraphFormat(paths.format);
		let raw: string;
		try { raw = fs.readFileSync(file, "utf-8"); }
		catch { return []; }
		const values: T[] = [];
		for (const line of raw.split("\n")) {
			if (!line.trim()) continue;
			try {
				const value: unknown = JSON.parse(line);
				if (valid(value)) values.push(value);
			} catch { /* torn/corrupt lines are ignored like the adult store */ }
		}
		return values;
	};
	const readSourceMap = (): Record<string, NotesSource> => {
		assertGraphFormat(paths.format);
		try {
			const parsed: unknown = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ paths.sources, "utf-8"));
			if (!isRecord(parsed)) return {};
			return Object.fromEntries(Object.entries(parsed).filter(([, value]) => isNotesSource(value))) as Record<string, NotesSource>;
		} catch { return {}; }
	};
	const writeSourceMap = (value: Record<string, NotesSource>): void => {
		fs.mkdirSync(path.dirname(paths.sources), { recursive: true });
		ensureGraphFormat(paths.format);
		writeFileAtomicSync(paths.sources, JSON.stringify(value, null, "\t"), { allowInPlaceFallback: true });
	};
	const readPositions = (): Record<string, Position> => {
		try {
			const parsed: unknown = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ paths.positions, "utf-8"));
			if (!isRecord(parsed) || !isRecord(parsed.positions)) return {};
			return Object.fromEntries(Object.entries(parsed.positions).filter(([, value]) => isPosition(value))) as Record<string, Position>;
		} catch { return {}; }
	};
	return {
		appendNode: (node) => appendLine(paths.nodes, node),
		readNodes: () => readValid(paths.nodes, isGraphNode),
		appendChain: (chain) => appendLine(paths.chains, chain),
		readChains: () => readValid(paths.chains, isGraphChain),
		appendCheckpoint: (checkpoint) => appendLine(paths.sessions, checkpoint),
		readCheckpoints: () => readValid(paths.sessions, isCheckpoint),
		appendCoverage: (entry) => appendLine(paths.coverage, entry),
		readCoverage: () => readValid(paths.coverage, isCoverage),
		upsertSource(source) {
			const all = readSourceMap();
			const previous = all[source.id];
			all[source.id] = previous ? { ...source, extractions: previous.extractions } : source;
			writeSourceMap(all);
		},
		readSources: () => Object.values(readSourceMap()),
		deleteSources(ids) {
			const all = readSourceMap();
			let removed = 0;
			for (const id of ids) if (Object.hasOwn(all, id)) { delete all[id]; removed++; }
			if (removed) {
				writeFileAtomicSync(paths.sources, JSON.stringify(all, null, "\t"));
				removeLeftoverTemps(paths.sources);
			}
			return removed;
		},
		appendSourceUsage(id: string, entry: ExtractionRunUsage) {
			const all = readSourceMap();
			const source = all[id];
			if (!source) return;
			source.extractions = source.extractions?.some((run) => run.startedAt === entry.startedAt)
				? source.extractions : [...(source.extractions ?? []), entry];
			writeSourceMap(all);
		},
		readPositions,
		writePositions(positions) {
			fs.mkdirSync(path.dirname(paths.positions), { recursive: true });
			writeFileAtomicSync(paths.positions, JSON.stringify({ positions, updatedAt: new Date().toISOString() }, null, "\t"));
		},
		rewriteLedgers(next) {
			const targets = { nodes: paths.nodes, chains: paths.chains, coverage: paths.coverage, checkpoints: paths.sessions } as const;
			for (const [key, records] of Object.entries(next) as [keyof typeof targets, unknown[]][]) {
				const file = targets[key];
				fs.mkdirSync(path.dirname(file), { recursive: true });
				const body = records.map((record) => JSON.stringify(record)).join("\n") + (records.length ? "\n" : "");
				writeFileAtomicSync(file, body);
				removeLeftoverTemps(file);
			}
		},
	};
}
