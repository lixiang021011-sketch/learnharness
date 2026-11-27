import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { duckDuckGoProvider } from "../src/server/search.ts";

describe("keyless web search fallback", () => {
	it("returns decoded result URLs and bounded snippets", async () => {
		const html = `<!doctype html><html><body>
			<div class="result">
				<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Flearnenglishkids.britishcouncil.org%2Flisten-watch%2Flistening-practice&amp;rut=x">Listening practice</a>
				<a class="result__snippet">A real British Council listening activity for children.</a>
			</div>
		</body></html>`;
		const provider = duckDuckGoProvider(async () => new Response(html, {
			status: 200,
			headers: { "content-type": "text/html" },
		}));
		const hits = await provider.search("British Council listening", 5);
		assert.equal(provider.id, "duckduckgo");
		assert.deepEqual(hits, [{
			title: "Listening practice",
			url: "https://learnenglishkids.britishcouncil.org/listen-watch/listening-practice",
			snippet: "A real British Council listening activity for children.",
		}]);
	});

	it("fails honestly when the fallback search page is unavailable", async () => {
		const provider = duckDuckGoProvider(async () => new Response("blocked", { status: 429 }));
		await assert.rejects(() => provider.search("listening", 5), /fallback search.*429/i);
	});
});
