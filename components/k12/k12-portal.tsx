"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { LockKeyholeIcon, LogOutIcon, Trash2Icon } from "lucide-react";
import type { K12AssessmentStatus, K12Grade, K12Language, K12LessonAssessment, K12Skill, K12SkillBand } from "@/src/core";

export interface K12PortalStatus {
	enabled: boolean;
	unlocked: boolean;
	profileCount: number;
}

export interface K12ProfileView {
	id: string;
	nickname: string;
	grade: K12Grade;
	language: K12Language;
	efl: boolean;
	createdAt: string;
	updatedAt: string;
	skills?: Record<K12Skill, K12SkillBand | null>;
}

export interface K12TaskView {
	id: string;
	title: string;
	updatedAt: string;
	kind: "teach" | "practice";
	k12?: {
		goal: string;
		grade: K12Grade;
		language: K12Language;
		efl: boolean;
	};
	k12Lesson?: {
		endedAt: string;
		stopReason: "child" | "time-limit";
		units: string[];
		finalResponse: string;
		assessments?: K12LessonAssessment;
	};
}

const GRADE_LABELS: Record<K12Grade, string> = {
	1: "一年级",
	2: "二年级",
	3: "三年级",
	4: "四年级",
	5: "五年级",
	6: "六年级",
	7: "七年级",
	8: "八年级",
	9: "九年级",
};

const SKILL_LABELS: Record<K12Skill, string> = {
	vocabulary: "词汇",
	grammar: "语法",
	reading: "阅读",
	writing: "写作",
	listening: "听力",
};

const ASSESSMENT_LABELS: Record<K12AssessmentStatus, string> = {
	independent: "独立表现",
	supported: "受助表现",
	difficulty: "困难证据",
	mixed: "混合证据",
	unobserved: "未观察",
	unassessed: "未评估",
};

const inputClass = "min-w-0 rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-foreground";
const primaryClass = "rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-40";
const secondaryClass = "rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-accent disabled:opacity-40";

function formatTaskKind(kind: K12TaskView["kind"]): string {
	return kind === "practice" ? "练习" : "学习";
}

export function K12Portal({
	initialStatus,
	initialProfiles = [],
	materialProblem = null,
}: {
	initialStatus: K12PortalStatus;
	initialProfiles?: K12ProfileView[];
	materialProblem?: string | null;
}) {
	const [status, setStatus] = useState(initialStatus);
	const [profiles, setProfiles] = useState(initialProfiles);
	const [selectedId, setSelectedId] = useState(initialProfiles[0]?.id ?? "");
	const [tasks, setTasks] = useState<K12TaskView[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [pin, setPin] = useState("");
	const [pinConfirm, setPinConfirm] = useState("");
	const [profileDraft, setProfileDraft] = useState({ nickname: "", grade: 3 as K12Grade, language: "zh" as K12Language, efl: false });
	const [preference, setPreference] = useState("");
	const [editRequest, setEditRequest] = useState(0);
	const profileEditorRef = useRef<HTMLFormElement>(null);
	const nicknameInputRef = useRef<HTMLInputElement>(null);

	const selected = useMemo(
		() => profiles.find((profile) => profile.id === selectedId) ?? null,
		[profiles, selectedId],
	);

	function editProfile(profile: K12ProfileView) {
		setSelectedId(profile.id);
		setProfileDraft({
			nickname: profile.nickname,
			grade: profile.grade,
			language: profile.language,
			efl: profile.efl,
		});
		setEditRequest((current) => current + 1);
	}

	useEffect(() => {
		if (editRequest === 0) return;
		profileEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
		nicknameInputRef.current?.focus({ preventScroll: true });
	}, [editRequest]);

	useEffect(() => {
		if (!initialStatus.enabled || !initialStatus.unlocked) return;
		let cancelled = false;
		void (async () => {
			try {
				const response = await fetch("/api/k12/profiles", { cache: "no-store" });
				if (!response.ok) return;
				const body = await response.json() as { profiles: K12ProfileView[] };
				if (cancelled) return;
				setProfiles(body.profiles);
				setSelectedId((current) => current || body.profiles[0]?.id || "");
			} catch {
				// The server-rendered profile snapshot remains usable.
			}
		})();
		return () => { cancelled = true; };
	}, [initialStatus.enabled, initialStatus.unlocked]);

	useEffect(() => {
		if (!status.unlocked || !selectedId) {
			setTasks([]);
			return;
		}
		let cancelled = false;
		void (async () => {
			try {
				const response = await fetch(`/api/k12/tasks?profileId=${encodeURIComponent(selectedId)}`, { cache: "no-store" });
				if (!response.ok) return;
				const body = await response.json() as { tasks: K12TaskView[] };
				if (!cancelled) setTasks(body.tasks);
			} catch {
				if (!cancelled) setTasks([]);
			}
		})();
		return () => { cancelled = true; };
	}, [status.unlocked, selectedId]);

	useEffect(() => {
		if (!selected) return;
		setProfileDraft({
			nickname: selected.nickname,
			grade: selected.grade,
			language: selected.language,
			efl: selected.efl,
		});
	}, [selected]);

	async function request(url: string, init?: RequestInit): Promise<Response | null> {
		setBusy(true);
		setError(null);
		try {
			const response = await fetch(url, init);
			if (!response.ok) {
				const body = await response.json().catch(() => ({})) as { error?: string };
				setError(body.error ?? "操作失败，请重试。");
				return null;
			}
			return response;
		} catch {
			setError("无法连接本地服务，请重试。");
			return null;
		} finally {
			setBusy(false);
		}
	}

	async function configure(event: React.FormEvent) {
		event.preventDefault();
		if (pin !== pinConfirm) {
			setError("两次输入的 PIN 不一致。");
			return;
		}
		const response = await request("/api/k12/configure", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ pin }),
		});
		if (response) setStatus({ enabled: true, unlocked: false, profileCount: 0 });
	}

	async function unlock(event: React.FormEvent) {
		event.preventDefault();
		const response = await request("/api/k12/unlock", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ pin }),
		});
		if (!response) return;
		const profileResponse = await request("/api/k12/profiles");
		const body = profileResponse ? await profileResponse.json() as { profiles: K12ProfileView[] } : { profiles: [] };
		setProfiles(body.profiles);
		setSelectedId(body.profiles[0]?.id ?? "");
		setStatus({ enabled: true, unlocked: true, profileCount: body.profiles.length });
		setPin("");
	}

	async function saveProfile(event: React.FormEvent) {
		event.preventDefault();
		const editing = Boolean(selected);
		const response = await request(editing ? `/api/k12/profiles/${encodeURIComponent(selected!.id)}` : "/api/k12/profiles", {
			method: editing ? "PUT" : "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(profileDraft),
		});
		if (!response) return;
		const saved = await response.json() as K12ProfileView;
		const next = editing
			? profiles.map((profile) => profile.id === saved.id ? saved : profile)
			: [...profiles, saved];
		setProfiles(next);
		setSelectedId(saved.id);
		setStatus((current) => ({ ...current, profileCount: next.length }));
	}

	async function removeSelectedProfile() {
		if (!selected) return;
		if (!window.confirm(`删除“${selected.nickname}”的全部课堂与学习记录？此操作不可恢复。`)) return;
		const response = await request(`/api/k12/profiles/${encodeURIComponent(selected.id)}`, {
			method: "DELETE",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ confirm: "DELETE" }),
		});
		if (!response) return;
		const next = profiles.filter((profile) => profile.id !== selected.id);
		setProfiles(next);
		setSelectedId(next[0]?.id ?? "");
		setTasks([]);
		setStatus((current) => ({ ...current, profileCount: next.length }));
	}

	async function startToday() {
		if (!selected || materialProblem) return;
		const response = await request("/api/k12/tasks", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ preference, kind: "teach", profileId: selected.id }),
		});
		if (!response) return;
		const task = await response.json() as { id: string };
		window.location.href = `/k12/session/${encodeURIComponent(task.id)}`;
	}

	async function correctBand(skill: K12Skill, value: string) {
		const response = await request(`/api/k12/bands?skill=${encodeURIComponent(skill)}`, value === ""
			? {
				method: "DELETE",
				headers: { "content-type": "application/json" },
			}
			: {
				method: "PATCH",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ skill, grade: Number(value), basis: "家长手动纠正" }),
			});
		if (!response) return;
		const body = await response.json() as { profile: K12ProfileView };
		setProfiles([body.profile]);
		setSelectedId(body.profile.id);
	}

	async function lock() {
		await fetch("/api/k12/lock", { method: "POST" });
		setStatus((current) => ({ ...current, unlocked: false }));
		setProfiles([]);
		setTasks([]);
		setPin("");
	}

	if (!status.enabled) {
		return (
			<main className="min-h-dvh bg-background px-6 py-12 text-foreground" data-testid="k12-portal" data-state="setup">
				<div className="mx-auto flex max-w-xl flex-col gap-6">
					<header className="space-y-2">
						<p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">成人设置</p>
						<h1 className="font-title text-4xl tracking-tight">K12 教学</h1>
						<p className="text-sm leading-6 text-muted-foreground">启用后，成人负责学习者档案、任务和材料范围；孩子只进入课堂界面。PIN 仅保存在本机。</p>
					</header>
					<form onSubmit={configure} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6">
						<label className="flex flex-col gap-2 text-sm">设置成人 PIN
							<input className={inputClass} type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(event) => setPin(event.target.value)} pattern="[0-9]{6,12}" required />
							<span className="text-xs text-muted-foreground">6–12 位数字。应用不提供 PIN 绕过入口；忘记时需要恢复或删除本地 K12 数据文件。</span>
						</label>
						<label className="flex flex-col gap-2 text-sm">再次输入 PIN
							<input className={inputClass} type="password" inputMode="numeric" autoComplete="new-password" value={pinConfirm} onChange={(event) => setPinConfirm(event.target.value)} pattern="[0-9]{6,12}" required />
						</label>
						{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
						<button className={primaryClass} disabled={busy}>{busy ? "正在设置…" : "启用 K12 模式"}</button>
					</form>
				</div>
			</main>
		);
	}

	if (!status.unlocked) {
		return (
			<main className="min-h-dvh bg-background px-6 py-12 text-foreground" data-testid="k12-portal" data-state="locked">
				<div className="mx-auto flex max-w-md flex-col gap-6">
					<header className="space-y-2">
						<LockKeyholeIcon className="size-7" aria-hidden="true" />
						<h1 className="font-title text-4xl tracking-tight">K12 教学</h1>
						<p className="text-sm text-muted-foreground">成人 PIN 解锁后可管理学习者、任务与历史。</p>
					</header>
					<form onSubmit={unlock} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6">
						<label className="flex flex-col gap-2 text-sm">成人 PIN
							<input className={inputClass} type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(event) => setPin(event.target.value)} required autoFocus />
						</label>
						{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
						<button className={primaryClass} disabled={busy}>{busy ? "正在验证…" : "解锁"}</button>
					</form>
				</div>
			</main>
		);
	}

	return (
		<main className="min-h-dvh bg-background px-6 py-8 text-foreground" data-testid="k12-portal" data-state="ready">
			<div className="mx-auto flex max-w-6xl flex-col gap-6">
				<header className="flex flex-wrap items-start justify-between gap-4">
					<div className="space-y-1">
						<p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">成人控制</p>
						<h1 className="font-title text-4xl tracking-tight">K12 教学</h1>
					</div>
					<div className="flex flex-wrap gap-2">
						<Link className={secondaryClass} href="/">成人模式</Link>
						<button type="button" className={secondaryClass} onClick={() => void lock()}><LogOutIcon className="mr-1 inline size-4" />锁定成人入口</button>
					</div>
				</header>

				{error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

				{materialProblem && (
					<section role="alert" data-testid="k12-material-warning" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-5 py-4">
						<h2 className="font-title text-xl">材料库尚未就绪</h2>
						<p className="mt-1 text-sm">{materialProblem}</p>
						<p className="mt-2 text-sm text-muted-foreground">请从“成人模式”打开设置，在 Agent → File access 中勾选“Restrict to listed folders”，并加入至少一个成人批准的学习材料目录。</p>
					</section>
				)}

				<section className="grid gap-6 lg:grid-cols-[18rem_1fr]">
					<aside className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
						<div className="flex items-center justify-between">
							<h2 className="font-title text-2xl">学习者档案</h2>
						</div>
						{profiles.length === 0 && <p className="text-sm text-muted-foreground">先建立一个学习者档案。</p>}
						{profiles.map((profile) => {
							const isSelected = profile.id === selectedId;
							return (
								<button
									key={profile.id}
									type="button"
									data-testid={`k12-profile-${profile.id}`}
									aria-current={isSelected ? "true" : undefined}
									aria-label={`${profile.nickname}，${GRADE_LABELS[profile.grade]}，${profile.language === "zh" ? "中文教学" : "英文教学"}${profile.efl ? "，EFL" : ""}${isSelected ? "，当前已选择" : "，点击选择"}`}
									onClick={() => editProfile(profile)}
									className={`rounded-lg border px-3 py-2 text-left transition-colors ${isSelected ? "border-foreground bg-accent" : "border-border hover:border-muted-foreground"}`}
								>
									<span className="flex items-center justify-between gap-2">
										<span className="text-sm font-medium">{profile.nickname}</span>
										<span className={`rounded-full px-2 py-0.5 text-[11px] ${isSelected ? "bg-foreground text-background" : "border border-border text-muted-foreground"}`}>
											{isSelected ? "已选择" : "选择"}
										</span>
									</span>
									<span className="mt-1 block text-xs text-muted-foreground">{GRADE_LABELS[profile.grade]} · {profile.language === "zh" ? "中文教学" : "英文教学"}{profile.efl ? " · EFL" : ""}</span>
									<span className="mt-2 block text-xs font-medium">{isSelected ? "点击打开编辑区" : "点击切换到此学习者"}</span>
								</button>
							);
						})}
					</aside>

					<div className="flex min-w-0 flex-col gap-6">
						{(profiles.length === 0 || selected) && (
							<form ref={profileEditorRef} onSubmit={saveProfile} className="grid gap-4 rounded-xl border border-border bg-card p-5 md:grid-cols-2">
								<div className="md:col-span-2 flex items-center justify-between">
									<h2 className="font-title text-2xl">{selected ? "编辑档案" : "新建档案"}</h2>
								</div>
								<label className="flex flex-col gap-1 text-sm">本地昵称
									<input ref={nicknameInputRef} className={inputClass} value={profileDraft.nickname} onChange={(event) => setProfileDraft({ ...profileDraft, nickname: event.target.value })} maxLength={40} required />
									<span className="text-xs text-muted-foreground">只用于成人管理，不发送给模型或研究工具。</span>
								</label>
								<label className="flex flex-col gap-1 text-sm">年级
									<select className={inputClass} value={profileDraft.grade} onChange={(event) => setProfileDraft({ ...profileDraft, grade: Number(event.target.value) as K12Grade })}>
										{Object.entries(GRADE_LABELS).map(([grade, label]) => <option key={grade} value={grade}>{label}</option>)}
									</select>
								</label>
								<label className="flex flex-col gap-1 text-sm">教学语言
									<select className={inputClass} value={profileDraft.language} onChange={(event) => setProfileDraft({ ...profileDraft, language: event.target.value as K12Language })}>
										<option value="zh">中文</option>
										<option value="en">英文</option>
									</select>
								</label>
								<label className="flex items-center gap-2 self-end pb-2 text-sm">
									<input type="checkbox" checked={profileDraft.efl} onChange={(event) => setProfileDraft({ ...profileDraft, efl: event.target.checked })} />
									启用 beginner EFL 专项规则
								</label>
								<div className="md:col-span-2 flex flex-wrap gap-2">
									<button className={primaryClass} disabled={busy}>{selected ? "保存档案" : "建立档案"}</button>
									{selected && <button type="button" className="rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10" onClick={() => void removeSelectedProfile()} disabled={busy}><Trash2Icon className="mr-1 inline size-4" />删除档案及全部记录</button>}
								</div>
							</form>
						)}

						{selected && (
							<section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
								<div>
									<h2 className="font-title text-2xl">英语分项起点</h2>
									<p className="mt-1 text-sm text-muted-foreground">模型根据课堂证据持续更新。家长可在课间纠正年级档，或重置为未评估并重新摸底。</p>
								</div>
								<div className="grid gap-2 sm:grid-cols-2">
									{(["vocabulary", "grammar", "reading", "writing", "listening"] as const).map((skill) => {
										const band = selected.skills?.[skill];
										return (
											<label key={skill} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
												<span>
													<span className="block">{SKILL_LABELS[skill]}</span>
													<span className="block text-[11px] text-muted-foreground">
														{band?.status === "confirmed" ? "已确认" : band?.status === "provisional" ? "暂定" : band?.status === "mixed" ? "混合证据" : band ? "证据不足" : "未评估"}
														{band ? ` · 独立 ${band.independentEvidence ?? 0}/3` : ""}
													</span>
												</span>
												<select
													aria-label={`${SKILL_LABELS[skill]}年级档`}
													className={inputClass}
													value={band?.grade ?? ""}
													onChange={(event) => void correctBand(skill, event.target.value)}
													disabled={busy}
												>
													<option value="">未评估</option>
													{Object.entries(GRADE_LABELS).map(([grade, label]) => <option key={grade} value={grade}>{label}</option>)}
												</select>
											</label>
										);
									})}
								</div>
							</section>
						)}

						{selected && (
							<section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
								<div>
									<h2 className="font-title text-2xl">开始今天的课程</h2>
									<p className="mt-1 text-sm text-muted-foreground">LH 会根据分项起点和认知网络决定学什么、先摸底还是直接教学，并连续推进到孩子停止或 30 分钟结束。</p>
								</div>
								<label className="flex flex-col gap-1 text-sm">今天想学什么？
									<input
										data-testid="k12-topic-preference"
										className={inputClass}
										value={preference}
										onChange={(event) => setPreference(event.target.value)}
										maxLength={200}
										placeholder="例如：动物、过去时。可以留空，由 LH 决定。"
									/>
									<span className="text-xs text-muted-foreground">这里只是偏好，不是固定范围；留空时 LH 自动选择。</span>
								</label>
								<div className="flex flex-wrap gap-2">
									<button data-testid="k12-start-today" type="button" className={primaryClass} onClick={() => void startToday()} disabled={busy || Boolean(materialProblem)}>开始今天的课程</button>
								</div>
							</section>
						)}

						{selected && (
							<section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
								<h2 className="font-title text-2xl">任务历史</h2>
								{tasks.length === 0 ? <p className="text-sm text-muted-foreground">还没有任务。</p> : tasks.map((task) => (
									<div key={task.id} className="flex flex-col gap-3 rounded-lg border border-border px-4 py-3">
										<div className="flex flex-wrap items-center justify-between gap-3">
											<div className="min-w-0">
												<p className="truncate text-sm font-medium">{task.title}</p>
												<p className="text-xs text-muted-foreground">{formatTaskKind(task.kind)} · {new Date(task.updatedAt).toLocaleString("zh-CN")}</p>
											</div>
											<Link className={secondaryClass} href={`/chat/${encodeURIComponent(task.id)}`}>成人完整视图</Link>
										</div>
										{task.k12Lesson && (
											<details className="rounded-md bg-muted/40 px-3 py-2 text-sm">
												<summary className="cursor-pointer font-medium">课堂小结</summary>
												{task.k12Lesson.units.length > 0 && <p className="mt-2 text-xs text-muted-foreground">单元：{task.k12Lesson.units.join(" · ")}</p>}
												{task.k12Lesson.assessments && (
													<div className="mt-3 grid gap-2 sm:grid-cols-2">
														{Object.entries(task.k12Lesson.assessments).map(([skill, assessment]) => (
															<div key={skill} className="rounded-md border border-border px-3 py-2">
																<p className="font-medium">{SKILL_LABELS[skill as K12Skill]}：{ASSESSMENT_LABELS[assessment.status]}</p>
																<p className="mt-1 text-xs leading-5 text-muted-foreground">{assessment.note}</p>
															</div>
														))}
													</div>
												)}
												<p className="mt-2 whitespace-pre-wrap leading-6">{task.k12Lesson.finalResponse}</p>
											</details>
										)}
									</div>
								))}
							</section>
						)}
					</div>
				</section>
			</div>
		</main>
	);
}
