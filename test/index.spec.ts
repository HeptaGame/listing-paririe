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

	it("redirige la page d'accueil vers le rapport quand connecté", async () => {
		const env = {
			DB: {
				prepare: () => ({
					bind: () => ({
						first: async () => ({
							user_id: 1,
							role: "admin",
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
					}),
				}),
			},
		} as any;
		const request = new Request("http://example.com/", {
			headers: { Cookie: "lp_session=test-token" },
		});

		const result = await handleHtmlRoute(request, env);

		expect(result!.status).toBe(302);
		expect(result!.headers.get("Location")).toBe("http://example.com/rapport");
	});

	it("affiche les vues dans le menu et renomme la page utilisateur", async () => {
		const env = {
			DB: {
				prepare: () => ({
					bind: () => ({
						first: async () => ({
							user_id: 1,
							role: "admin",
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
					}),
					all: async () => ({ results: [] }),
				}),
			},
		} as any;
		const request = new Request("http://example.com/users", {
			headers: { Cookie: "lp_session=test-token" },
		});

		const result = await handleHtmlRoute(request, env);
		const html = await result!.text();

		expect(html).toContain('<summary aria-label="Menu des vues" title="Menu des vues">≡</summary>');
		expect(html).toContain('href="/prairies">Tableau</a>');
		expect(html).toContain('href="/kanban">Kanban</a>');
		expect(html).toContain('href="/rapport">Rapport</a>');
		expect(html).toContain('href="/users">Panneau administrateur</a>');
		expect(html).toContain("<h1>Panneau administrateur</h1>");
		expect(html.indexOf('href="/rapport">Rapport</a>')).toBeLessThan(html.indexOf('href="/prairies">Tableau</a>'));
		expect(html).toContain('action="/prairies/export"');
		expect(html).toContain('action="/prairies/import"');
	});

	it("retire les actions CSV du Tableau", async () => {
		const env = {
			DB: {
				prepare: () => ({
					bind: () => ({
						first: async () => ({
							user_id: 1,
							role: "admin",
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
						all: async () => ({ results: [] }),
					}),
					all: async () => ({ results: [] }),
				}),
			},
		} as any;
		const request = new Request("http://example.com/prairies", {
			headers: { Cookie: "lp_session=test-token" },
		});

		const result = await handleHtmlRoute(request, env);
		const html = await result!.text();

		expect(html).toContain("+ Nouvelle prairie");
		expect(html).not.toContain("Exporter CSV");
		expect(html).not.toContain("Importer CSV");
	});

	it("filtre les cartes du Kanban en réutilisant la syntaxe du tableau", async () => {
		const queries: { query: string; values: unknown[] }[] = [];
		const env = {
			DB: {
				prepare: (query: string) => ({
					bind: (...values: unknown[]) => ({
						first: async () => ({
							user_id: 1,
							role: "admin",
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
						all: async () => {
							queries.push({ query, values });
							return { results: [] };
						},
					}),
					all: async () => ({ results: [] }),
				}),
			},
		} as any;
		const request = new Request("http://example.com/kanban?q=localite%3ABruxelles", {
			headers: { Cookie: "lp_session=test-token" },
		});

		const result = await handleHtmlRoute(request, env);
		const html = await result!.text();
		const prairieQuery = queries.find(({ query }) => query.includes("FROM prairies p"));

		expect(prairieQuery?.query).toContain("p.localite LIKE ?");
		expect(prairieQuery?.values).toEqual(["%Bruxelles%"]);
		expect(html).toContain('name="q"');
		expect(html).toContain("+ Nouvelle carte");
	});
});
