import Link from "next/link";

export function K12Section() {
	return (
		<div className="flex flex-col gap-5 px-6 py-5" data-testid="k12-settings-section">
			<div className="space-y-2">
				<h3 className="font-title text-2xl">K12 教学</h3>
				<p className="text-sm leading-6 text-muted-foreground">
					使用成人 PIN 管理学习者档案、义务教育教学任务、批准材料和历史记录。K12 使用独立教学 Prompt，不改变现有成人模式。
				</p>
			</div>
			<div>
				<Link
					href="/k12"
					className="inline-flex rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-85"
				>
					打开 K12 教学管理
				</Link>
			</div>
		</div>
	);
}
