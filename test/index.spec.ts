import { describe, it, expect } from "vitest";
import { handleHtmlRoute } from "../src/routes/html";

describe("html router", () => {
	it("redirige vers /login pour une route inconnue quand non connecté", async () => {
		const request = new Request("http://example.com/inconnu");
		const env = { DB: undefined as any };
		const result = await handleHtmlRoute(request, env);
		expect(result).not.toBeNull();
		expect(result!.status).toBe(302);
		expect(result!.headers.get("Location")).toContain("/login");
	});
});
