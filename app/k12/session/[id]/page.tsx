import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { Chat } from "@/components/chat";
import { compactionInFlight, getChat, isTurnRunning, k12Store, readSettingsRecord, turnFailure } from "@/src/server";
import { k12InitialPrompt, slotsConfigured } from "@/src/core";

export const dynamic = "force-dynamic";

export default async function K12SessionPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	const chat = getChat(id);
	if (!chat?.k12) notFound();
	const cookieStore = await cookies();
	const childToken = cookieStore.get("lh_k12_child")?.value;
	if (!childToken || !k12Store.verifyChildToken(childToken, id)) notFound();
	const record = readSettingsRecord();
	return (
		<Chat
			key={chat.id}
			chatId={chat.id}
			title={chat.title}
			kind={chat.kind ?? "teach"}
			initialMessages={chat.messages}
			initialError={turnFailure(chat.id)}
			initialConfigured={slotsConfigured(record?.models)}
			initialPrompt={k12InitialPrompt(chat.messages.length)}
			initiallyInFlight={isTurnRunning(chat.id)}
			initiallyCompacting={compactionInFlight(chat.id)}
			childMode
			k12StartedAt={chat.createdAt}
		/>
	);
}
