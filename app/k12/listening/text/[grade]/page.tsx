import Link from "next/link";
import { notFound } from "next/navigation";
import { loadK12ListeningManifest } from "@/src/server";

export const dynamic = "force-dynamic";

export default async function K12ListeningTextPage({ params }: { params: Promise<{ grade: string }> }) {
	const { grade: rawGrade } = await params;
	const grade = Number(rawGrade);
	const clip = loadK12ListeningManifest().clips.find((entry) => entry.grade === grade);
	if (!clip) notFound();
	return (
		<main className="min-h-dvh bg-background px-6 py-12 text-foreground">
			<article className="mx-auto max-w-2xl space-y-6">
				<p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">听力备用文本</p>
				<h1 className="font-title text-4xl">Grade {grade}</h1>
				<p className="rounded-xl border border-border bg-card p-6 text-xl leading-9">{clip.script}</p>
				<Link className="inline-flex rounded-md border border-border px-4 py-2 text-sm hover:bg-accent" href="/k12">返回 K12</Link>
			</article>
		</main>
	);
}
