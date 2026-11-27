import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { after, beforeEach, describe, it } from "node:test";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-bundled-"));
const DATA = path.join(TMP, "data");
const SOURCE = path.join(TMP, "source");
process.env.LH_DATA_DIR = DATA;
process.env.LH_K12_BUNDLED_MATERIALS = SOURCE;

const { ensureBundledK12Materials } = await import("../src/server/k12-bundled-materials.ts");
const { k12MaterialPolicyProblem } = await import("../src/server/k12.ts");

after(() => {
	fs.rmSync(TMP, { recursive: true, force: true });
});

beforeEach(() => {
	fs.rmSync(DATA, { recursive: true, force: true });
	fs.rmSync(SOURCE, { recursive: true, force: true });
	fs.mkdirSync(path.join(SOURCE, "grade-1", "units"), { recursive: true });
	fs.writeFileSync(path.join(SOURCE, "README.md"), "# English 1-9\n");
	fs.writeFileSync(path.join(SOURCE, "grade-1", "units", "unit-1.md"), "# Unit 1\n");
});

describe("bundled K12 English materials", () => {
	it("ships the complete course pack as an installer resource", () => {
		const yaml = require("js-yaml") as { load(source: string): Record<string, unknown> };
		const config = yaml.load(fs.readFileSync(path.join(ROOT, "electron-builder.yml"), "utf8")) as {
			extraResources?: Array<{ from?: string; to?: string }>;
		};
		assert.ok(config.extraResources?.some((entry) =>
			entry.from === "resources/k12/english-1-9" && entry.to === "k12-materials/english-1-9"
		));
		for (const file of ["README.md", "curriculum-map.xlsx", "grade-1/course-map.md", "grade-9/task-index.md"]) {
			assert.equal(fs.existsSync(path.join(ROOT, "resources", "k12", "english-1-9", file)), true, file);
		}
	});

	it("installs missing files and automatically approves the managed material folder", () => {
		const existing = path.join(TMP, "parent-materials");
		fs.mkdirSync(existing, { recursive: true });
		fs.mkdirSync(DATA, { recursive: true });
		fs.writeFileSync(path.join(DATA, "settings.json"), JSON.stringify({
			version: 1,
			agent: { fileAccess: { restricted: false, folders: [existing] } },
			models: { strong: { model: { provider: "deepseek", id: "deepseek-flash" } } },
		}));

		const result = ensureBundledK12Materials({ sourceDir: SOURCE, dataDir: DATA });
		assert.ok(result);
		assert.equal(result.copiedFiles, 2);
		const managed = path.join(DATA, "materials", "english-1-9");
		assert.equal(fs.readFileSync(path.join(managed, "README.md"), "utf8"), "# English 1-9\n");
		assert.equal(fs.readFileSync(path.join(managed, "grade-1", "units", "unit-1.md"), "utf8"), "# Unit 1\n");

		const settings = JSON.parse(fs.readFileSync(path.join(DATA, "settings.json"), "utf8")) as {
			agent: { fileAccess: { restricted: boolean; folders: string[] } };
			models: unknown;
		};
		assert.equal(settings.agent.fileAccess.restricted, true);
		assert.deepEqual(settings.agent.fileAccess.folders, [existing, managed]);
		assert.deepEqual(settings.models, { strong: { model: { provider: "deepseek", id: "deepseek-flash" } } });
	});

	it("creates a restricted settings record on a fresh install", () => {
		ensureBundledK12Materials({ sourceDir: SOURCE, dataDir: DATA });
		const settings = JSON.parse(fs.readFileSync(path.join(DATA, "settings.json"), "utf8")) as {
			version: number;
			agent: { fileAccess: { restricted: boolean; folders: string[] } };
		};
		assert.equal(settings.version, 1);
		assert.deepEqual(settings.agent.fileAccess, {
			restricted: true,
			folders: [path.join(DATA, "materials", "english-1-9")],
		});
	});

	it("is idempotent and never overwrites parent-modified or added files", () => {
		ensureBundledK12Materials({ sourceDir: SOURCE, dataDir: DATA });
		const managed = path.join(DATA, "materials", "english-1-9");
		fs.writeFileSync(path.join(managed, "README.md"), "parent edit\n");
		fs.writeFileSync(path.join(managed, "parent-notes.md"), "keep me\n");
		fs.writeFileSync(path.join(SOURCE, "README.md"), "# updated bundle\n");
		fs.writeFileSync(path.join(SOURCE, "new-lesson.md"), "# New\n");

		const second = ensureBundledK12Materials({ sourceDir: SOURCE, dataDir: DATA });
		assert.ok(second);
		assert.equal(second.copiedFiles, 1);
		assert.equal(fs.readFileSync(path.join(managed, "README.md"), "utf8"), "parent edit\n");
		assert.equal(fs.readFileSync(path.join(managed, "parent-notes.md"), "utf8"), "keep me\n");
		assert.equal(fs.readFileSync(path.join(managed, "new-lesson.md"), "utf8"), "# New\n");

		const settingsBefore = fs.readFileSync(path.join(DATA, "settings.json"), "utf8");
		const third = ensureBundledK12Materials({ sourceDir: SOURCE, dataDir: DATA });
		assert.ok(third);
		assert.equal(third.copiedFiles, 0);
		assert.equal(fs.readFileSync(path.join(DATA, "settings.json"), "utf8"), settingsBefore);
	});

	it("fails closed without rewriting corrupt settings", () => {
		fs.mkdirSync(DATA, { recursive: true });
		const settingsFile = path.join(DATA, "settings.json");
		fs.writeFileSync(settingsFile, '{"agent":');
		assert.throws(
			() => ensureBundledK12Materials({ sourceDir: SOURCE, dataDir: DATA }),
			/bundled K12 materials could not be configured/i,
		);
		assert.equal(fs.readFileSync(settingsFile, "utf8"), '{"agent":');
	});

	it("turns a missing bundled source into an actionable K12 material error", () => {
		fs.rmSync(SOURCE, { recursive: true, force: true });
		const problem = k12MaterialPolicyProblem();
		assert.match(problem ?? "", /bundled English course pack.*repair or reinstall/i);
	});
});
