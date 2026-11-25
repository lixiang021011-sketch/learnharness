import { PluginViewScreen } from "@/components/plugin-view";
import { requireAdultPageAccess } from "@/app/k12-guard.ts";

export default async function PluginPage({ params }: { params: Promise<{ pluginId: string; viewId: string }> }) {
	await requireAdultPageAccess();
	const { pluginId, viewId } = await params;
	return <PluginViewScreen pluginId={pluginId} viewId={viewId} />;
}
