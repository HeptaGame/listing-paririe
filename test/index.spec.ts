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
				prepare: (query: string) => ({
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
				prepare: (query: string) => ({
					bind: () => ({
						first: async () => ({
							user_id: 1,
							role: "admin",
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
					}),
					all: async () => ({
						results: query.includes("FROM account_applications")
							? [{ id: 8, username: "nouveau", created_at: "2026-01-01" }]
							: [],
					}),
					first: async () => null,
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
		expect(html).toContain("<h2>Candidatures en attente (1)</h2>");
		expect(html).toContain('<option value="lecteur">Lecture</option>');
		expect(html).toContain('<option value="editeur">Écriture</option>');
		expect(html).toContain('<option value="admin">Clés du royaume (admin)</option>');
		expect(html.indexOf('href="/rapport">Rapport</a>')).toBeLessThan(html.indexOf('href="/prairies">Tableau</a>'));
		expect(html).toContain('action="/prairies/export"');
		expect(html).toContain('action="/prairies/import"');
	});

	it("crée une candidature et ouvre uniquement la page d'attente", async () => {
		const inserted: string[] = [];
		const env = {
			DB: {
				prepare: (query: string) => ({
					bind: (...values: unknown[]) => ({
						first: async () => {
							if (query.includes("FROM users WHERE username")) return null;
							if (query.includes("FROM account_applications WHERE username")) return null;
							return null;
						},
						run: async () => {
							inserted.push(query);
							return { meta: { last_row_id: 23 } };
						},
					}),
				}),
			},
		} as any;
		const request = new Request("http://example.com/login", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: "username=nouveau&password=motdepasse",
		});

		const result = await handleHtmlRoute(request, env);

		expect(result!.status).toBe(302);
		expect(result!.headers.get("Location")).toBe("http://example.com/candidature");
		expect(result!.headers.get("Set-Cookie")).toContain("lp_application=");
		expect(inserted.some((query) => query.includes("INSERT INTO account_applications"))).toBe(true);
		expect(inserted.some((query) => query.includes("INSERT INTO users"))).toBe(false);
	});

	it("affiche le message admin au candidat sans accès aux vues", async () => {
		const env = {
			DB: {
				prepare: (query: string) => {
					const first = async () => query.includes("app_settings")
						? { value: "Votre demande est bien reçue." }
						: null;
					return {
						first,
						bind: () => ({
						first: async () => {
							if (query.includes("account_application_sessions")) {
								return {
									application_id: 23,
									expires_at: new Date(Date.now() + 60_000).toISOString(),
								};
							}
							if (query.includes("FROM account_applications WHERE id")) {
								return { username: "nouveau", created_at: "2026-01-01" };
							}
							return null;
						},
						}),
					};
				},
			},
		} as any;
		const request = new Request("http://example.com/login", {
			headers: { Cookie: "lp_application=application-token" },
		});

		const result = await handleHtmlRoute(request, env);
		const html = await result!.text();

		expect(html).toContain("Votre demande est bien reçue.");
		expect(html).toContain("nouveau");
		expect(html).toContain('action="/candidature/supprimer"');
		expect(html).not.toContain('href="/prairies">Tableau</a>');
		expect(html).not.toContain("<nav>");
		expect(html).not.toContain('href="/login"');
	});

	it("réserve la lecture seule aux rôles lecteur et autorise l’écriture à l’éditeur", async () => {
		const makeEnv = (role: string) => ({
			DB: {
				prepare: () => ({
					bind: () => ({
						first: async () => ({
							user_id: 1,
							role,
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
					}),
					all: async () => ({ results: [] }),
				}),
			},
		} as any);

		const readerResponse = await handleHtmlRoute(
			new Request("http://example.com/prairie/new", { headers: { Cookie: "lp_session=reader" } }),
			makeEnv("lecteur")
		);
		const writerResponse = await handleHtmlRoute(
			new Request("http://example.com/prairie/new", { headers: { Cookie: "lp_session=writer" } }),
			makeEnv("editeur")
		);

		expect(readerResponse!.status).toBe(403);
		expect(writerResponse!.status).toBe(200);
		expect(await writerResponse!.text()).toContain("<h1>Nouvelle prairie</h1>");
	});

	it("permet au candidat de supprimer sa candidature", async () => {
		const queries: string[] = [];
		const env = {
			DB: {
				prepare: (query: string) => ({
					bind: () => ({
						first: async () => ({
							application_id: 23,
							expires_at: new Date(Date.now() + 60_000).toISOString(),
						}),
						run: async () => {
							queries.push(query);
							return {};
						},
					}),
				}),
			},
		} as any;
		const request = new Request("http://example.com/candidature/supprimer", {
			method: "POST",
			headers: { Cookie: "lp_application=application-token" },
		});

		const result = await handleHtmlRoute(request, env);

		expect(result!.status).toBe(302);
		expect(result!.headers.get("Location")).toBe("http://example.com/login");
		expect(result!.headers.get("Set-Cookie")).toContain("lp_application=;");
		expect(queries).toContain("DELETE FROM account_applications WHERE id = ?");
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
