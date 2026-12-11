import type { Env } from "../schema";
import { verifyPassword, hashPassword } from "../lib/auth";
import {
	createSession,
	destroySession,
	setSessionCookie,
	clearSessionCookie,
	readSessionCookie,
	generateToken,
} from "../lib/session";
import { buildAuthContext, type AuthContext } from "../middleware/auth";
import {
	validateTelephone,
	validateEmail,
	parseCents,
	formatCents,
} from "../lib/validator";
import { parseFilter, FILTER_FIELD_NAMES, FILTER_KNOWN_VALUES } from "../lib/filter";

const HTML = (body: string, title: string = "Listing Prairie", auth?: AuthContext, applicationPage = false) => `<!DOCTYPE html>
<html lang="fr">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${title} — Listing Prairie</title>
	<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@picocss/pico@2.0.6/css/pico.classless.min.css">
	<style>
		body { max-width: 1200px; margin: 2rem auto; padding: 0 1rem; font-family: system-ui, -apple-system, sans-serif; }
		.flash { padding: 0.75rem 1rem; border-radius: 0.5rem; margin-bottom: 1rem; }
		.flash.error { background: #fee2e2; color: #991b1b; border: 1px solid #fecaca; }
		.flash.success { background: #dcfce7; color: #166534; border: 1px solid #bbf7d0; }
		table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
		th, td { border: 1px solid #ddd; padding: 0.5rem; text-align: left; font-size: 0.9rem; }
		th { background: #f5f5f5; }
		.btn { text-decoration: none; padding: 0.4rem 0.8rem; border-radius: 0.4rem; border: 1px solid #999; display: inline-block; font-size: 0.9rem; }
		.btn.primary { background: #2563eb; color: white; border-color: #2563eb; }
		.btn.danger { background: #dc2626; color: white; border-color: #dc2626; }
		.btn.small { padding: 0.2rem 0.5rem; font-size: 0.8rem; }
		.checkbox { width: 1.2rem; height: 1.2rem; }
		nav { display: flex; gap: 1rem; align-items: center; margin-bottom: 1.5rem; flex-wrap: wrap; }
		nav a { text-decoration: none; padding: 0.5rem 1rem; border-radius: 0.4rem; border: 1px solid #999; }
		nav .spacer { flex: 1; }
		nav .view-menu { position: relative; order: -1; }
		nav .view-menu summary { list-style: none; cursor: pointer; padding: 0.5rem 1rem; border: 1px solid #999; border-radius: 0.4rem; }
		nav .view-menu summary::-webkit-details-marker { display: none; }
		nav .view-menu-links { position: absolute; z-index: 1; top: calc(100% + 0.35rem); left: 0; display: grid; min-width: 13rem; gap: 0.4rem; padding: 0.5rem; border: 1px solid #ddd; border-radius: 0.5rem; background: white; box-shadow: 0 0.25rem 0.75rem #0002; }
		nav .view-menu-links a { white-space: nowrap; }
		.form-group { margin-bottom: 1rem; }
		label { display: block; margin-bottom: 0.3rem; font-weight: 600; }
		input:not([type="checkbox"]), select, textarea { width: 100%; padding: 0.5rem; border: 1px solid #ccc; border-radius: 0.4rem; font-size: 1rem; box-sizing: border-box; }
		input[type="checkbox"] { width: 1.2rem; height: 1.2rem; padding: 0; }
		.badge { padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.75rem; border: 1px solid #999; }
	</style>
</head>
<body>
	${applicationPage ? "" : `<header>
		<nav>
			<a href="/" style="font-weight:bold; font-size:1.2rem;">🌿 Listing Prairie</a>
			${auth ? navLinks(auth) : `<a href="/login">Connexion</a>`}
		</nav>
	</header>`}
	${body}
</body>
</html>`;

function flashHtml(message: string | null, type: "error" | "success" = "error"): string {
	if (!message) return "";
	return `<div class="flash ${type}">${escapeHtml(message)}</div>`;
}

function escapeHtml(s: string): string {
	return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function navLinks(auth: AuthContext): string {
	if (!auth.isAuthenticated) {
		return `<div class="spacer"></div><a href="/login">Connexion</a>`;
	}
	const roleLabel = auth.isAdmin ? "Admin" : auth.user?.username || "Utilisateur";
	const historiqueLink = (auth.isAdmin || auth.user?.role === "editeur")
		? `<a href="/historique">Historique de Modification</a>`
		: "";
	return `<details class="view-menu"><summary aria-label="Menu des vues" title="Menu des vues">≡</summary><div class="view-menu-links"><a href="/rapport">Rapport</a><a href="/prairies">Tableau</a><a href="/kanban">Kanban</a>${historiqueLink}${auth.isAdmin ? `<a href="/users">Panneau administrateur</a>` : ""}</div></details><div class="spacer"></div><span style="color:#666;">${roleLabel}</span><a href="/logout" style="color:#dc2626;">Déconnexion</a>`;
}

function canWrite(auth: AuthContext): boolean {
	return auth.user?.role === "admin" || auth.user?.role === "editeur";
}

/* ------------------------------------------------------------------ */
/* LOGIN                                                              */
/* ------------------------------------------------------------------ */

const loginPage = (error: string | null) => HTML(`
	<h1>Connexion</h1>
	${flashHtml(error, "error")}
	<form method="POST" action="/login">
		<div class="form-group">
			<label>Identifiant</label>
			<input type="text" name="username" required autofocus>
		</div>
		<div class="form-group">
			<label>Mot de passe</label>
			<input type="password" name="password" required>
		</div>
		<button type="submit" class="btn primary">Se connecter</button>
	</form>
	<p style="margin-top:1rem; color:#666; font-size:0.9rem;">
		Pas encore de compte ? Saisissez l’identifiant et le mot de passe que vous souhaitez utiliser : votre demande sera envoyée aux administrateurs.
	</p>
`, "Connexion");

const APPLICATION_COOKIE_NAME = "lp_application";
const APPLICATION_SESSION_DAYS = 30;

function setApplicationCookie(response: Response, token: string): Response {
	const expiresAt = new Date();
	expiresAt.setDate(expiresAt.getDate() + APPLICATION_SESSION_DAYS);
	const headers = new Headers(response.headers);
	headers.append("Set-Cookie", `${APPLICATION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Secure; Path=/; Expires=${expiresAt.toUTCString()}`);
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function clearApplicationCookie(response: Response): Response {
	const headers = new Headers(response.headers);
	headers.append("Set-Cookie", `${APPLICATION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Secure; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function readApplicationCookie(request: Request): string | null {
	const cookie = request.headers.get("Cookie");
	const match = cookie?.match(new RegExp(`(?:^|; )${APPLICATION_COOKIE_NAME}=([^;]+)`));
	return match?.[1] ?? null;
}

async function getApplicationSession(request: Request, env: Env): Promise<number | null> {
	const token = readApplicationCookie(request);
	if (!token) return null;

	const session = await env.DB.prepare(
		"SELECT application_id, expires_at FROM account_application_sessions WHERE token = ?"
	).bind(token).first<{ application_id: number; expires_at: string }>();

	if (!session) return null;
	if (new Date(session.expires_at) < new Date()) {
		await env.DB.prepare("DELETE FROM account_application_sessions WHERE token = ?").bind(token).run();
		return null;
	}
	return session.application_id;
}

async function createApplicationSession(env: Env, applicationId: number): Promise<string> {
	const token = generateToken();
	const expiresAt = new Date();
	expiresAt.setDate(expiresAt.getDate() + APPLICATION_SESSION_DAYS);
	await env.DB.prepare(
		"INSERT INTO account_application_sessions (token, application_id, expires_at) VALUES (?, ?, ?)"
	).bind(token, applicationId, expiresAt.toISOString()).run();
	return token;
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
	const formData = await request.formData();
	const username = (formData.get("username") as string) || "";
	const password = (formData.get("password") as string) || "";
	const invalidCredentials = () => new Response(loginPage("Identifiant ou mot de passe incorrect."), {
		status: 200,
		headers: { "Content-Type": "text/html; charset=utf-8" },
	});

	if (!username.trim() || !password) return invalidCredentials();

	const user = await env.DB.prepare(
		"SELECT id, username, password_hash, role FROM users WHERE username = ?"
	)
		.bind(username)
		.first<{ id: number; username: string; password_hash: string; role: string }>();

	if (!user || !(await verifyPassword(password, user.password_hash))) {
		if (user) return invalidCredentials();

		const application = await env.DB.prepare(
			"SELECT id, password_hash FROM account_applications WHERE username = ?"
		).bind(username).first<{ id: number; password_hash: string }>();

		if (application) {
			if (!(await verifyPassword(password, application.password_hash))) return invalidCredentials();
			const token = await createApplicationSession(env, application.id);
			return setApplicationCookie(
				Response.redirect(new URL("/candidature", request.url).toString(), 302),
				token
			);
		}

		if (username.length > 100 || password.length > 1024) return invalidCredentials();
		const passwordHash = await hashPassword(password);
		const result = await env.DB.prepare(
			"INSERT INTO account_applications (username, password_hash) VALUES (?, ?)"
		).bind(username, passwordHash).run();
		const applicationId = Number(result.meta.last_row_id);
		const token = await createApplicationSession(env, applicationId);
		return setApplicationCookie(
			Response.redirect(new URL("/candidature", request.url).toString(), 302),
			token
		);
	}

	const expiresAt = new Date();
	expiresAt.setDate(expiresAt.getDate() + 365);

	const token = await createSession(env, user.id, 365);

	const response = Response.redirect(new URL("/", request.url).toString(), 302);
	return setSessionCookie(response, token, expiresAt);
}

/* ------------------------------------------------------------------ */
/* LOGOUT                                                             */
/* ------------------------------------------------------------------ */

async function handleLogout(request: Request, env: Env): Promise<Response> {
	const token = readSessionCookie(request);
	if (token) {
		await destroySession(env, token);
	}
	const applicationToken = readApplicationCookie(request);
	if (applicationToken) {
		await env.DB.prepare("DELETE FROM account_application_sessions WHERE token = ?")
			.bind(applicationToken).run();
	}
	const response = Response.redirect(new URL("/login", request.url).toString(), 302);
	return clearApplicationCookie(clearSessionCookie(response));
}

async function handleApplicationPage(request: Request, env: Env, applicationId: number): Promise<Response> {
	const [application, messageRow] = await Promise.all([
		env.DB.prepare("SELECT username, created_at FROM account_applications WHERE id = ?")
			.bind(applicationId).first<{ username: string; created_at: string }>(),
		env.DB.prepare("SELECT value FROM app_settings WHERE key = 'application_message'")
			.first<{ value: string }>(),
	]);
	if (!application) {
		return clearApplicationCookie(Response.redirect(new URL("/login", request.url).toString(), 302));
	}
	return new Response(HTML(`
		<h1>Candidature en attente</h1>
		<p>${escapeHtml(messageRow?.value ?? "Votre demande est en attente de validation par un administrateur.")}</p>
		<p>Identifiant demandé : <strong>${escapeHtml(application.username)}</strong></p>
		<form method="POST" action="/candidature/supprimer" onsubmit="return confirm('Supprimer votre candidature ?')">
			<button type="submit" class="btn danger">Supprimer ma candidature</button>
		</form>
	`, "Candidature en attente", undefined, true), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function handleApplicationDelete(request: Request, env: Env, applicationId: number): Promise<Response> {
	const token = readApplicationCookie(request);
	await env.DB.prepare("DELETE FROM account_applications WHERE id = ?").bind(applicationId).run();
	const response = Response.redirect(new URL("/login", request.url).toString(), 302);
	return token ? clearApplicationCookie(response) : response;
}

async function handleApplicationApproval(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) return new Response("Accès réservé aux administrateurs", { status: 403 });

	const match = new URL(request.url).pathname.match(/^\/applications\/(\d+)\/approve$/);
	if (!match) return new Response("Candidature invalide", { status: 400 });
	const formData = await request.formData();
	const role = String(formData.get("role") || "");
	if (!["admin", "editeur", "lecteur"].includes(role)) {
		return new Response("Rôle invalide", { status: 400 });
	}

	const applicationId = Number(match[1]);
	const application = await env.DB.prepare(
		"SELECT id, username FROM account_applications WHERE id = ?"
	).bind(applicationId).first<{ id: number; username: string }>();
	if (!application) return new Response("Candidature introuvable", { status: 404 });

	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO users (username, password_hash, role) SELECT username, password_hash, ? FROM account_applications WHERE id = ?"
		).bind(role, applicationId),
		env.DB.prepare("DELETE FROM account_applications WHERE id = ?").bind(applicationId),
	]);
	await logAdminAction(env, auth.user?.id ?? null, "application_approve", "candidature", applicationId, `Candidature "${application.username}" approuvée avec rôle: ${role}`);
	return Response.redirect(new URL("/users", request.url).toString(), 302);
}

async function handleApplicationRejection(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) return new Response("Accès réservé aux administrateurs", { status: 403 });
	const match = new URL(request.url).pathname.match(/^\/applications\/(\d+)\/delete$/);
	if (!match) return new Response("Candidature invalide", { status: 400 });
	const applicationId = Number(match[1]);
	await env.DB.prepare("DELETE FROM account_applications WHERE id = ?").bind(applicationId).run();
	await logAdminAction(env, auth.user?.id ?? null, "application_reject", "candidature", applicationId, "Candidature rejetée");
	return Response.redirect(new URL("/users", request.url).toString(), 302);
}

async function handleApplicationMessageUpdate(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) return new Response("Accès réservé aux administrateurs", { status: 403 });
	const formData = await request.formData();
	const message = String(formData.get("message") || "").trim();
	if (!message || message.length > 2000) {
		return new Response("Le message est requis et doit faire au maximum 2000 caractères.", { status: 400 });
	}
	await env.DB.prepare(
		"INSERT INTO app_settings (key, value) VALUES ('application_message', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
	).bind(message).run();
	return Response.redirect(new URL("/users", request.url).toString(), 302);
}

/* ------------------------------------------------------------------ */
/* INIT ADMIN (premier compte)                                        */
/* ------------------------------------------------------------------ */

const initAdminPage = (error: string | null, success: string | null) => HTML(`
	<h1>Initialisation du premier administrateur</h1>
	${flashHtml(error, "error")}
	${flashHtml(success, "success")}
	<form method="POST" action="/init-admin">
		<div class="form-group">
			<label>Identifiant (admin)</label>
			<input type="text" name="username" required autofocus>
		</div>
		<div class="form-group">
			<label>Mot de passe</label>
			<input type="password" name="password" required>
		</div>
		<button type="submit" class="btn primary">Créer le compte admin</button>
	</form>
	<p style="margin-top:1rem; color:#666; font-size:0.9rem;">
		Cette page n'est accessible que s'il n'existe encore aucun utilisateur.
	</p>
`, "Initialisation admin");

async function handleInitAdmin(request: Request, env: Env): Promise<Response> {
	const count = await env.DB.prepare("SELECT COUNT(*) as c FROM users").first<{ c: number }>();
	if (count!.c > 0) {
		return Response.redirect(new URL("/login", request.url).toString(), 302);
	}

	if (request.method === "GET") {
		return new Response(initAdminPage(null, null), { headers: { "Content-Type": "text/html; charset=utf-8" } });
	}

	const formData = await request.formData();
	const username = (formData.get("username") as string) || "";
	const password = (formData.get("password") as string) || "";

	if (!username || !password) {
		return new Response(initAdminPage("Identifiant et mot de passe requis.", null), { headers: { "Content-Type": "text/html; charset=utf-8" } });
	}

	const passwordHash = await hashPassword(password);
	await env.DB.prepare(
		"INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')"
	)
		.bind(username, passwordHash)
		.run();

	await logAdminAction(env, null, "init_admin", "systeme", null, `Utilisateur admin créé: ${username}`);

	return new Response(initAdminPage(null, "Compte administrateur créé. Vous pouvez vous connecter."), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/* ------------------------------------------------------------------ */
/* TABLEAU DES PRAIRIES                                               */
/* ------------------------------------------------------------------ */

const prairiesListPage = (
	auth: AuthContext,
	prairies: any[],
	statuts: any[],
	filter: string | null,
	error: string | null
) => {
	const rows = prairies.map((p) => `
		<tr>
			<td><input type="checkbox" class="checkbox" ${p.favori ? "checked" : ""} disabled></td>
			<td>${p.cours_eau ? "✓" : ""}</td>
			<td>${p.foret_proximite ? "✓" : ""}</td>
			<td>${p.batiment ? "✓" : ""}</td>
			<td>${escapeHtml(p.nom)}</td>
			<td>${escapeHtml(p.proprietaire ?? "")}</td>
			<td>${escapeHtml(p.localite ?? "")}</td>
			<td>${escapeHtml(p.adresse ?? "")}</td>
			<td>${escapeHtml(p.superficie ?? "")}</td>
			<td>${escapeHtml(p.email ?? "")}</td>
			<td>${escapeHtml(p.description ?? "")}</td>
			<td>${p.prix_cents != null ? (p.prix_cents / 100).toFixed(2) + " €" : ""}</td>
			<td>${p.caution_cents != null ? (p.caution_cents / 100).toFixed(2) + " €" : ""}</td>
			<td>${escapeHtml(p.telephone ?? "")}</td>
			<td>${p.dernier_contact ?? ""}</td>
			<td>${p.derniere_visite ?? ""}</td>
			<td>${escapeHtml(p.province ?? "")}</td>
			<td><span class="badge" style="background:${p.statut_couleur || "#999"}; color:white;">${escapeHtml(p.statut_nom ?? "")}</span></td>
			<td>${escapeHtml(p.attribution_username ?? "")}</td>
			<td>
				${canWrite(auth) ? `<a href="/prairie/edit/${p.id}" class="btn small">Modifier</a>` : ""}
				${canWrite(auth) ? `<a href="/prairie/delete/${p.id}" class="btn small btn danger" onclick="return confirm('Supprimer cette prairie ?')">Supprimer</a>` : ""}
			</td>
		</tr>
	`).join("");

	const fieldsDatalist = FILTER_FIELD_NAMES
		.map((f) => `<option value="${escapeHtml(f)}">`)
		.join("");

	const knownValuesHtml = Object.entries(FILTER_KNOWN_VALUES)
		.map(([field, values]) => {
			const opts = values.map((v) => `<option value="${escapeHtml(v)}" data-field="${escapeHtml(field)}">`).join("");
			return `<datalist id="values-${field}">${opts}</datalist>`;
		})
		.join("");

	return HTML(`
		<h1>Tableau des prairies</h1>
		${flashHtml(error, "error")}
		<div style="margin-bottom:1rem; display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
			<input type="text" id="filter" list="filter-fields" placeholder="Filtre (champ:valeur, prix:min:250...)" value="${escapeHtml(filter ?? "")}" style="flex:1; min-width:200px;">
			<datalist id="filter-fields">${fieldsDatalist}</datalist>
			${knownValuesHtml}
			<button id="applyFilter" class="btn primary">Appliquer</button>
			${canWrite(auth) ? `<a href="/prairie/new" class="btn primary">+ Nouvelle prairie</a>` : ""}
		</div>
		<table>
			<thead>
				<tr>
					<th>Favori</th><th>Cours d'eau</th><th>Forêt</th><th>Bâtiment</th><th>Nom</th><th>Propriétaire</th><th>Localité</th><th>Adresse</th><th>Superficie</th><th>Email</th><th>Description</th><th>Prix</th><th>Caution</th><th>Téléphone</th><th>Dernier contact</th><th>Dernière visite</th><th>Province</th><th>Statut</th><th>Attribué à</th><th>Actions</th>
				</tr>
			</thead>
			<tbody>${rows}</tbody>
		</table>
		<p style="color:#666; font-size:0.9rem; margin-top:1rem;">${prairies.length} prairie(s) affichée(s).</p>
		<script>
			const filterInput = document.getElementById("filter");
			const fieldsDatalist = document.getElementById("filter-fields");
			let suggestions = [];
			let selectedIdx = -1;

			function getSuggestions(text) {
				const lastToken = text.trim().split(" ").pop();
				const colonIdx = lastToken.indexOf(":");
				if (colonIdx === -1) {
					// Proposer des noms de champs
					return FILTER_FIELD_NAMES.filter(f => f.toLowerCase().startsWith(lastToken.toLowerCase())).map(f => f + ":");
				} else {
					const field = lastToken.slice(0, colonIdx);
					const valPart = lastToken.slice(colonIdx + 1);
					const known = FILTER_KNOWN_VALUES[field];
					if (known) {
						return known.filter(v => v.toLowerCase().startsWith(valPart.toLowerCase())).map(v => field + ":" + v);
					}
					if (field === "prix" || field === "caution") {
						return ["min:", "max:"].filter(o => o.startsWith(valPart));
					}
					return [];
				}
			}

			function renderSuggestions() {
				if (!suggestions.length) {
					fieldsDatalist.innerHTML = "";
					return;
				}
				fieldsDatalist.innerHTML = suggestions.map((s, i) => \`<option value="\${escapeHtml(s)}" data-idx="\${i}">\`).join("");
			}

			filterInput.addEventListener("input", () => {
				suggestions = getSuggestions(filterInput.value);
				selectedIdx = -1;
				renderSuggestions();
			});

			filterInput.addEventListener("keydown", (e) => {
				if (e.key === "Tab") {
					e.preventDefault();
					if (suggestions.length && selectedIdx >= 0) {
						const sel = suggestions[selectedIdx];
						const before = filterInput.value.trim().split(" ").slice(0, -1).join(" ");
						filterInput.value = before ? before + " " + sel : sel;
						suggestions = [];
						renderSuggestions();
					}
				} else if (e.key === "ArrowDown") {
					e.preventDefault();
					selectedIdx = Math.min(selectedIdx + 1, suggestions.length - 1);
					updateHighlight();
				} else if (e.key === "ArrowUp") {
					e.preventDefault();
					selectedIdx = Math.max(selectedIdx - 1, -1);
					updateHighlight();
				} else if (e.key === "Enter") {
					e.preventDefault();
					document.getElementById("applyFilter").click();
				}
			});

			function updateHighlight() {
				const options = fieldsDatalist.querySelectorAll("option");
				options.forEach((o, i) => {
					o.selected = (i === selectedIdx);
				});
			}

			document.getElementById("applyFilter").addEventListener("click", () => {
				const f = filterInput.value;
				const url = new URL(window.location.href);
				url.searchParams.set("q", f);
				window.location.href = url.toString();
			});
			filterInput.addEventListener("keypress", (e) => { if (e.key === "Enter") { document.getElementById("applyFilter").click(); } });
		</script>
	`, "Tableau", auth);
};

/* ------------------------------------------------------------------ */
/* ROUTER PRINCIPAL                                                   */
/* ------------------------------------------------------------------ */

export async function handleHtmlRoute(
	request: Request,
	env: Env
): Promise<Response | null> {
	const url = new URL(request.url);
	const path = url.pathname;
	const method = request.method;

	const auth = await buildAuthContext(request, env);

	const applicationId = await getApplicationSession(request, env);
	if (applicationId !== null && path !== "/logout") {
		if (path === "/candidature/supprimer" && method === "POST") {
			return handleApplicationDelete(request, env, applicationId);
		}
		return handleApplicationPage(request, env, applicationId);
	}

	if (path === "/login") {
		if (method === "GET") {
			const count = await env.DB.prepare("SELECT COUNT(*) as c FROM users").first<{ c: number }>();
			if (count!.c === 0) {
				return Response.redirect(new URL("/init-admin", request.url).toString(), 302);
			}
			return new Response(loginPage(null), {
				headers: { "Content-Type": "text/html; charset=utf-8" },
			});
		}
		if (method === "POST") {
			return handleLogin(request, env);
		}
		return new Response("Méthode non autorisée", { status: 405 });
	}

	if (path === "/init-admin") {
		const count = await env.DB.prepare("SELECT COUNT(*) as c FROM users").first<{ c: number }>();
		if (count!.c > 0) {
			return Response.redirect(new URL("/login", request.url).toString(), 302);
		}
		return handleInitAdmin(request, env);
	}

	if (path === "/logout") {
		return handleLogout(request, env);
	}

	if (!auth.isAuthenticated) {
		return Response.redirect(new URL("/login", request.url).toString(), 302);
	}

	if (path === "/") {
		return Response.redirect(new URL("/rapport", request.url).toString(), 302);
	}

	if (path === "/prairies") {
		const q = url.searchParams.get("q") || null;
		let sql = `
			SELECT p.*, s.nom as statut_nom, s.couleur as statut_couleur, u.username as attribution_username
			FROM prairies p
			LEFT JOIN statuts s ON s.id = p.statut_id
			LEFT JOIN users u ON u.id = p.attribution_user_id
		`;
		let whereClause = "1=1";
		const params: any[] = [];
		let filterError: string | null = null;

		if (q) {
			const parsed = parseFilter(q);
			if (parsed.error) {
				filterError = parsed.error;
			} else {
				whereClause = parsed.sql;
				params.push(...parsed.params);
			}
		}

		sql += ` WHERE ${whereClause} ORDER BY p.nom ASC`;

		const prairies = await env.DB.prepare(sql).bind(...params).all<any>();
		const statuts = await env.DB.prepare("SELECT * FROM statuts ORDER BY position ASC").all<any>();

		return new Response(
			prairiesListPage(
				{ isAuthenticated: true, isAdmin: auth.isAdmin, user: auth.user },
				prairies.results,
				statuts.results,
				q,
				filterError
			),
			{ headers: { "Content-Type": "text/html; charset=utf-8" } }
		);
	}

	if (path === "/prairie/new") {
		return handlePrairieNew(request, env);
	}

	if (path.startsWith("/prairie/edit/")) {
		return handlePrairieEdit(request, env);
	}

	if (path.startsWith("/prairie/delete/")) {
		return handlePrairieDelete(request, env);
	}

	if (path === "/prairies/export") {
		return handlePrairiesExport(request, env);
	}

	if (path === "/prairies/import") {
		return handlePrairiesImport(request, env);
	}

	if (path === "/kanban") {
		return handleKanban(request, env);
	}

	if (path.startsWith("/api/prairies/") && path.endsWith("/statut")) {
		return handlePrairieStatutUpdate(request, env);
	}

	if (path === "/statuts/new") {
		return handleStatutNew(request, env);
	}

	if (path.startsWith("/statuts/edit/")) {
		return handleStatutEdit(request, env);
	}

	if (path.startsWith("/statuts/delete/")) {
		return handleStatutDelete(request, env);
	}

	if (path === "/statuts/transfer") {
		return handleStatutTransfer(request, env);
	}

	if (path === "/rapport") {
		return handleRapport(request, env);
	}

	if (path === "/users") {
		return handleUsers(request, env);
	}

	if (path.startsWith("/applications/") && path.endsWith("/approve") && method === "POST") {
		return handleApplicationApproval(request, env);
	}

	if (path.startsWith("/applications/") && path.endsWith("/delete") && method === "POST") {
		return handleApplicationRejection(request, env);
	}

	if (path === "/users/application-message" && method === "POST") {
		return handleApplicationMessageUpdate(request, env);
	}

	if (path.startsWith("/users/") && path.endsWith("/role")) {
		return handleUserRoleChange(request, env);
	}

	if (path.startsWith("/users/") && path.endsWith("/reset-password")) {
		return handleUserPasswordReset(request, env);
	}

	if (path.startsWith("/users/") && path.endsWith("/delete") && method === "POST") {
		return handleUserDelete(request, env);
	}

	if (path === "/historique") {
		return handleHistorique(request, env);
	}

	return null;
}

/* ------------------------------------------------------------------ */
/* HISTORIQUE DES MODIFICATIONS                                       */
/* ------------------------------------------------------------------ */

async function logHistory(
	env: Env,
	prairieId: number,
	utilisateurId: number | null,
	action: "create" | "update" | "delete",
	changes: { champ: string; valeur_avant: string | null; valeur_apres: string | null }[]
): Promise<void> {
	for (const c of changes) {
		await env.DB.prepare(
			"INSERT INTO historique (prairie_id, utilisateur_id, action, champ, valeur_avant, valeur_apres) VALUES (?, ?, ?, ?, ?, ?)"
		)
			.bind(
				prairieId,
				utilisateurId,
				action,
				c.champ,
				c.valeur_avant,
				c.valeur_apres
			)
			.run();
	}
}

/**
 * Enregistre une action administrative dans le journal logs_admin.
 */
async function logAdminAction(
	env: Env,
	utilisateurId: number | null,
	action: string,
	ressourceType: string | null,
	ressourceId: number | null,
	details: string | null
): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO logs_admin (utilisateur_id, action, ressource_type, ressource_id, details) VALUES (?, ?, ?, ?, ?)`
	)
		.bind(utilisateurId, action, ressourceType, ressourceId, details)
		.run();
}

/* ------------------------------------------------------------------ */
/* FORMULAIRE PRAIRIE (ajout / édition)                               */
/* ------------------------------------------------------------------ */

const prairieFormPage = (
	auth: AuthContext,
	mode: "new" | "edit",
	prairie: any | null,
	statuts: any[],
	error: string | null
) => {
	const isEdit = mode === "edit" && !!prairie;
	const p = prairie ?? {
		favori: 0,
		cours_eau: 0,
		foret_proximite: 0,
		batiment: 0,
		nom: "",
		proprietaire: "",
		localite: "",
		adresse: "",
		superficie: "",
		email: "",
		description: "",
		prix_cents: "",
		caution_cents: "",
		telephone: "",
		dernier_contact: "",
		derniere_visite: "",
		province: "",
		statut_id: "",
		attribution_user_id: "",
	};

	const statutsOptions = statuts
		.map(
			(s) =>
				`<option value="${s.id}" ${
					String(p.statut_id) === String(s.id) ? "selected" : ""
				}>${escapeHtml(s.nom)}</option>`
		)
		.join("");

	const checked = (v: number) => (v ? "checked" : "");

	return HTML(`
		<h1>${isEdit ? "Modifier" : "Nouvelle"} prairie</h1>
		${flashHtml(error, "error")}
		<form method="POST" action="${isEdit ? `/prairie/edit/${p.id}` : "/prairie/new"}">
			<div class="form-group">
				<label>Nom de la prairie <span style="color:red;">*</span></label>
				<input type="text" name="nom" value="${escapeHtml(p.nom)}" required autofocus>
			</div>
			<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1rem; margin-bottom:1rem;">
				<div>
					<label>Propriétaire</label>
					<input type="text" name="proprietaire" value="${escapeHtml(p.proprietaire ?? "")}">
				</div>
				<div>
					<label>Localité</label>
					<input type="text" name="localite" value="${escapeHtml(p.localite ?? "")}">
				</div>
				<div>
					<label>Province</label>
					<select name="province">
						<option value="">—</option>
						${["Hainaut", "Brabant Wallon", "Liège", "Luxembourg", "Namur"].map(prov => `<option value="${escapeHtml(prov)}" ${p.province === prov ? "selected" : ""}>${escapeHtml(prov)}</option>`).join("")}
					</select>
				</div>
				<div>
					<label>Adresse</label>
					<input type="text" name="adresse" value="${escapeHtml(p.adresse ?? "")}">
				</div>
			</div>
			<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1rem; margin-bottom:1rem;">
				<div>
					<label>Superficie</label>
					<input type="text" name="superficie" value="${escapeHtml(p.superficie ?? "")}">
				</div>
				<div>
					<label>Adresse e-mail</label>
					<input type="email" name="email" value="${escapeHtml(p.email ?? "")}">
				</div>
				<div>
					<label>Téléphone</label>
					<input type="tel" name="telephone" value="${escapeHtml(p.telephone ?? "")}" placeholder="+32...">
					<p style="font-size:0.8rem; color:#666;">Format : +, 12 caractères (ex. +32475123456)</p>
				</div>
				<div>
					<label>Prix (€)</label>
					<input type="text" name="prix_cents" value="${formatCents(
						p.prix_cents != null ? p.prix_cents : null
					)}" placeholder="250,00">
				</div>
				<div>
					<label>Caution (€)</label>
					<input type="text" name="caution_cents" value="${formatCents(
						p.caution_cents != null ? p.caution_cents : null
					)}" placeholder="500,00">
				</div>
			</div>
			<div style="margin-bottom:1rem;">
				<label>Description</label>
				<textarea name="description" rows="4">${escapeHtml(
					p.description ?? ""
				)}</textarea>
			</div>
			<div style="margin-bottom:1rem;">
				<label>Dernier contact</label>
				<input type="date" name="dernier_contact" value="${p.dernier_contact ?? ""}">
			</div>
			<div style="margin-bottom:1rem;">
				<label>Dernière visite</label>
				<input type="date" name="derniere_visite" value="${p.derniere_visite ?? ""}">
			</div>
			<div style="margin-bottom:1rem; display:flex; gap:1rem; align-items:center; flex-wrap:wrap;">
				<label style="display:flex; align-items:center; gap:0.5rem; margin:0;">
					<input type="checkbox" name="favori" value="1" ${checked(p.favori)}>
					Favori
				</label>
				<label style="display:flex; align-items:center; gap:0.5rem; margin:0;">
					<input type="checkbox" name="cours_eau" value="1" ${checked(p.cours_eau)}>
					Cours d'eau
				</label>
				<label style="display:flex; align-items:center; gap:0.5rem; margin:0;">
					<input type="checkbox" name="foret_proximite" value="1" ${checked(
						p.foret_proximite
					)}>
					Forêt à proximité
				</label>
				<label style="display:flex; align-items:center; gap:0.5rem; margin:0;">
					<input type="checkbox" name="batiment" value="1" ${checked(p.batiment)}>
					Bâtiment
				</label>
			</div>
			<div style="margin-bottom:1rem;">
				<label>Statut</label>
				<select name="statut_id">
					${statutsOptions}
				</select>
			</div>
			<div style="display:flex; gap:0.5rem;">
				<button type="submit" class="btn primary">Enregistrer</button>
				<a href="/prairies" class="btn">Annuler</a>
			</div>
		</form>
			<script>
				function validateField(input, regex, errorMsgId) {
					const value = input.value.trim();
					const errorEl = document.getElementById(errorMsgId);
					if (!value) {
						input.style.borderColor = '';
						if (errorEl) errorEl.textContent = '';
						return true;
					}
					if (regex.test(value)) {
						input.style.borderColor = '#10b981';
						if (errorEl) errorEl.textContent = '✓ Valide';
						errorEl.style.color = '#10b981';
						return true;
					} else {
						input.style.borderColor = '#dc2626';
						if (errorEl) errorEl.textContent = errorMsgId === 'email-error' ? 'E-mail invalide' : 'Téléphone invalide (ex. +32475123456)';
						errorEl.style.color = '#dc2626';
						return false;
					}
				}

				const emailInput = document.querySelector('input[name="email"]');
				if (emailInput) {
					emailInput.insertAdjacentHTML('afterend', '<span id="email-error" style="font-size:0.75rem; margin-top:0.25rem; display:block;"></span>');
					emailInput.addEventListener('input', () => validateField(emailInput, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email-error'));
				}

				const telInput = document.querySelector('input[name="telephone"]');
				if (telInput) {
					telInput.insertAdjacentHTML('afterend', '<span id="tel-error" style="font-size:0.75rem; margin-top:0.25rem; display:block;"></span>');
					telInput.addEventListener('input', () => validateField(telInput, /^\+\d{11,13}$/, 'tel-error'));
				}
			</script>
			<script>
				function validateField(input, regex, errorMsgId) {
					const value = input.value.trim();
					const errorEl = document.getElementById(errorMsgId);
					if (!value) {
						input.style.borderColor = '';
						if (errorEl) errorEl.textContent = '';
						return true;
					}
					if (regex.test(value)) {
						input.style.borderColor = '#10b981';
						if (errorEl) errorEl.textContent = '✓ Valide';
						errorEl.style.color = '#10b981';
						return true;
					} else {
						input.style.borderColor = '#dc2626';
						if (errorEl) errorEl.textContent = errorMsgId === 'email-error' ? 'E-mail invalide' : 'Téléphone invalide (ex. +32475123456)';
						errorEl.style.color = '#dc2626';
						return false;
					}
				}

				const emailInput = document.querySelector('input[name="email"]');
				if (emailInput) {
					emailInput.insertAdjacentHTML('afterend', '<span id="email-error" style="font-size:0.75rem; margin-top:0.25rem; display:block;"></span>');
					emailInput.addEventListener('input', () => validateField(emailInput, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email-error'));
				}

				const telInput = document.querySelector('input[name="telephone"]');
				if (telInput) {
					telInput.insertAdjacentHTML('afterend', '<span id="tel-error" style="font-size:0.75rem; margin-top:0.25rem; display:block;"></span>');
					telInput.addEventListener('input', () => validateField(telInput, /^\+\d{11,13}$/, 'tel-error'));
				}
			</script>
	`, isEdit ? "Modifier prairie" : "Nouvelle prairie", { isAuthenticated: true, isAdmin: auth.isAdmin, user: auth.user });
};

/* ------------------------------------------------------------------ */
/* HANDLERS CRUD PRAIRIES                                             */
/* ------------------------------------------------------------------ */

async function handlePrairieNew(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!canWrite(auth)) {
		return new Response("<h1>Accès réservé aux membres ayant les droits d’écriture</h1><a href='/prairies'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}
	const statuts = await env.DB.prepare("SELECT * FROM statuts ORDER BY position ASC").all<any>();
	if (request.method === "GET") {
		return new Response(prairieFormPage(auth, "new", null, statuts.results, null), {
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}
	return handlePrairieCreate(request, env, statuts.results);
}

async function handlePrairieCreate(
	request: Request,
	env: Env,
	statuts: any[]
): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!canWrite(auth)) {
		return new Response("<h1>Accès réservé aux membres ayant les droits d’écriture</h1>", { status: 403 });
	}
	const formData = await request.formData();
	const telephone = (formData.get("telephone") as string) || null;

	let prixCents: number | null = null;
	let cautionCents: number | null = null;
	prixCents = parseCents(formData.get("prix_cents") as string | null);
	cautionCents = parseCents(formData.get("caution_cents") as string | null);

	const statutId = parseInt((formData.get("statut_id") as string) || "0", 10);
	const now = new Date().toISOString();

	const result = await env.DB.prepare(
		`INSERT INTO prairies (favori, cours_eau, foret_proximite, batiment, nom, proprietaire, localite, adresse, superficie, email, description, prix_cents, caution_cents, telephone, dernier_contact, derniere_visite, province, statut_id, attribution_user_id, created_at, updated_at, created_by, updated_by)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	)
		.bind(
			formData.get("favori") === "1" ? 1 : 0,
			formData.get("cours_eau") === "1" ? 1 : 0,
			formData.get("foret_proximite") === "1" ? 1 : 0,
			formData.get("batiment") === "1" ? 1 : 0,
			formData.get("nom") as string,
			(formData.get("proprietaire") as string) || null,
			(formData.get("localite") as string) || null,
			(formData.get("adresse") as string) || null,
			(formData.get("superficie") as string) || null,
			(formData.get("email") as string) || null,
			(formData.get("description") as string) || null,
			prixCents,
			cautionCents,
			telephone || null,
			(formData.get("dernier_contact") as string) || null,
			(formData.get("derniere_visite") as string) || null,
			(formData.get("province") as string) || null,
			statutId,
			(formData.get("attribution_user_id") as string) || null,
			now,
			now,
			auth.user?.id ?? null,
			auth.user?.id ?? null
		)
		.run();

	const prairieId = (result.meta as any)?.last_row_id ?? 0;

	await logHistory(env, prairieId, auth.user?.id ?? null, "create", [
		{ champ: "nom", valeur_avant: null, valeur_apres: formData.get("nom") as string },
		{ champ: "statut_id", valeur_avant: null, valeur_apres: String(statutId) },
	]);

	return Response.redirect(new URL("/prairies", request.url).toString(), 302);
}

async function handlePrairieEdit(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!canWrite(auth)) {
		return new Response("<h1>Accès réservé aux membres ayant les droits d’écriture</h1><a href='/prairies'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}
	const url = new URL(request.url);
	const id = parseInt(url.pathname.split("/").pop() || "0", 10);

	const prairie = await env.DB.prepare(
		"SELECT * FROM prairies WHERE id = ?"
	).bind(id).first<any>();
	if (!prairie) {
		return new Response("Prairie introuvable", { status: 404 });
	}

	const statuts = await env.DB.prepare("SELECT * FROM statuts ORDER BY position ASC").all<any>();

	if (request.method === "GET") {
		return new Response(prairieFormPage(auth, "edit", prairie, statuts.results, null), {
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}
	return handlePrairieUpdate(request, env, id, prairie, statuts.results);
}

async function handlePrairieUpdate(
	request: Request,
	env: Env,
	id: number,
	oldPrairie: any,
	statuts: any[]
): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!canWrite(auth)) {
		return new Response("<h1>Accès réservé aux membres ayant les droits d’écriture</h1>", { status: 403 });
	}
	const formData = await request.formData();
	const telephone = (formData.get("telephone") as string) || null;

	let prixCents: number | null = null;
	let cautionCents: number | null = null;
	prixCents = parseCents(formData.get("prix_cents") as string | null);
	cautionCents = parseCents(formData.get("caution_cents") as string | null);

	const now = new Date().toISOString();

	const changes: { champ: string; valeur_avant: string | null; valeur_apres: string | null }[] = [];

	const addChange = (champ: string, avant: any, apres: any) => {
		const avantS = avant == null ? null : String(avant);
		const apresS = apres == null ? null : String(apres);
		if (avantS !== apresS) {
			changes.push({ champ, valeur_avant: avantS, valeur_apres: apresS });
		}
	};

	addChange("nom", oldPrairie.nom, formData.get("nom"));
	addChange("proprietaire", oldPrairie.proprietaire, (formData.get("proprietaire") as string) || null);
	addChange("localite", oldPrairie.localite, (formData.get("localite") as string) || null);
	addChange("adresse", oldPrairie.adresse, (formData.get("adresse") as string) || null);
	addChange("superficie", oldPrairie.superficie, (formData.get("superficie") as string) || null);
	addChange("email", oldPrairie.email, (formData.get("email") as string) || null);
	addChange("description", oldPrairie.description, (formData.get("description") as string) || null);
	addChange("prix_cents", oldPrairie.prix_cents, prixCents);
	addChange("caution_cents", oldPrairie.caution_cents, cautionCents);
	addChange("telephone", oldPrairie.telephone, telephone || null);
	addChange("dernier_contact", oldPrairie.dernier_contact, (formData.get("dernier_contact") as string) || null);
	addChange("derniere_visite", oldPrairie.derniere_visite, (formData.get("derniere_visite") as string) || null);
	addChange("province", oldPrairie.province, (formData.get("province") as string) || null);
	addChange("statut_id", oldPrairie.statut_id, parseInt((formData.get("statut_id") as string) || "0", 10));
	addChange("attribution_user_id", oldPrairie.attribution_user_id, (formData.get("attribution_user_id") as string) || null);
	addChange("favori", oldPrairie.favori, formData.get("favori") === "1" ? 1 : 0);
	addChange("cours_eau", oldPrairie.cours_eau, formData.get("cours_eau") === "1" ? 1 : 0);
	addChange("foret_proximite", oldPrairie.foret_proximite, formData.get("foret_proximite") === "1" ? 1 : 0);
	addChange("batiment", oldPrairie.batiment, formData.get("batiment") === "1" ? 1 : 0);

	await env.DB.prepare(
		`UPDATE prairies SET
			favori=?, cours_eau=?, foret_proximite=?, batiment=?,
			nom=?, proprietaire=?, localite=?, adresse=?, superficie=?,
			email=?, description=?, prix_cents=?, caution_cents=?, telephone=?,
			dernier_contact=?, derniere_visite=?, province=?,
			statut_id=?, attribution_user_id=?,
			updated_at=?, updated_by=?
		 WHERE id=?`
	)
		.bind(
			formData.get("favori") === "1" ? 1 : 0,
			formData.get("cours_eau") === "1" ? 1 : 0,
			formData.get("foret_proximite") === "1" ? 1 : 0,
			formData.get("batiment") === "1" ? 1 : 0,
			formData.get("nom") as string,
			(formData.get("proprietaire") as string) || null,
			(formData.get("localite") as string) || null,
			(formData.get("adresse") as string) || null,
			(formData.get("superficie") as string) || null,
			(formData.get("email") as string) || null,
			(formData.get("description") as string) || null,
			prixCents,
			cautionCents,
			telephone || null,
			(formData.get("dernier_contact") as string) || null,
			(formData.get("derniere_visite") as string) || null,
			(formData.get("province") as string) || null,
			parseInt((formData.get("statut_id") as string) || "0", 10),
			(formData.get("attribution_user_id") as string) || null,
			now,
			auth.user?.id ?? null,
			id
		)
		.run();

	if (changes.length > 0) {
		await logHistory(env, id, auth.user?.id ?? null, "update", changes);
	}

	return Response.redirect(new URL("/prairies", request.url).toString(), 302);
}

async function handlePrairieDelete(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!canWrite(auth)) {
		return new Response("<h1>Accès réservé aux membres ayant les droits d’écriture</h1><a href='/prairies'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}
	const url = new URL(request.url);
	const id = parseInt(url.pathname.split("/").pop() || "0", 10);

	const prairie = await env.DB.prepare("SELECT * FROM prairies WHERE id = ?").bind(id).first<any>();
	if (!prairie) {
		return new Response("Prairie introuvable", { status: 404 });
	}

	await logHistory(env, id, auth.user?.id ?? null, "delete", [
		{ champ: "nom", valeur_avant: prairie.nom, valeur_apres: null },
		{ champ: "statut_id", valeur_avant: String(prairie.statut_id), valeur_apres: null },
	]);

	await env.DB.prepare("DELETE FROM prairies WHERE id = ?").bind(id).run();

	return Response.redirect(new URL("/prairies", request.url).toString(), 302);
}

/* ------------------------------------------------------------------ */
/* VUE KANBAN                                                         */
/* ------------------------------------------------------------------ */

const kanbanPage = (
	auth: AuthContext,
	statuts: any[],
	prairiesByStatut: Map<number, any[]>,
	filter: string | null,
	error: string | null
) => {
	const columnsHtml = statuts
		.map((s) => {
			const cols = prairiesByStatut.get(s.id) ?? [];
			const cardsHtml = cols
				.map((p) => {
					const inner = `<strong>${escapeHtml(p.nom)}</strong><br><small style="color:#666;">${escapeHtml(p.localite ?? "")} — ${escapeHtml(p.attribution_username ?? "non attribué")}</small><div style="margin-top:0.5rem; font-size:0.75rem; color:#888;">ID: ${p.id}</div>`;
					if (canWrite(auth)) {
						return `<a href="/prairie/edit/${p.id}" draggable="true" data-id="${p.id}" data-statut="${p.statut_id}" style="display:block; text-decoration:none; color:inherit; border:1px solid #ccc; border-radius:0.5rem; padding:0.5rem; margin-bottom:0.5rem; background:${s.couleur || "#fff"}22; cursor:move;" title="Modifier cette prairie">${inner}</a>`;
					}
					return `<div draggable="false" data-id="${p.id}" data-statut="${p.statut_id}" style="border:1px solid #ccc; border-radius:0.5rem; padding:0.5rem; margin-bottom:0.5rem; background:${s.couleur || "#fff"}22;">${inner}</div>`;
				})
				.join("");

			return `
				<div style="flex:1; min-width:220px; border:1px solid #ddd; border-radius:0.5rem; padding:0.5rem; background:#fafafa; display:flex; flex-direction:column;">
					<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
						<h3 style="margin:0; font-size:1rem;">${escapeHtml(s.nom)}</h3>
						<span style="background:${s.couleur || "#999"}; color:white; padding:0.1rem 0.4rem; border-radius:0.25rem; font-size:0.7rem;">${cols.length}</span>
					</div>
					<div class="kanban-column" data-statut-id="${s.id}" style="flex:1; display:flex; flex-direction:column; gap:0.5rem; min-height:100px;">
						${cols.length > 0 ? cardsHtml : `<div style="font-size:0.75rem; color:#999; padding:0.5rem;">(vide)</div>`}
					</div>
				</div>
			`;
		})
		.join("");

	return HTML(`
		<h1>Kanban des prairies</h1>
		<p style="color:#666; font-size:0.9rem; margin-bottom:1rem;">
			Glissez une prairie d'une colonne à l'autre pour changer son statut.
		</p>
		${flashHtml(error, "error")}
		<form method="GET" action="/kanban" style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap; margin-bottom:1rem;">
			<input type="text" name="q" placeholder="Filtre (champ:valeur, prix:min:250...)" value="${escapeHtml(filter ?? "")}" style="flex:1; min-width:200px;">
			<button type="submit" class="btn primary">Appliquer</button>
			${canWrite(auth) ? `<a href="/prairie/new" class="btn primary">+ Nouvelle carte</a>` : ""}
		</form>
		<div style="display:flex; gap:1rem; flex-wrap:wrap;">${columnsHtml}</div>
		<p style="margin-top:1rem;"><a href="/prairies" class="btn">Retour au tableau</a></p>
		<script>
			const columns = document.querySelectorAll(".kanban-column");
			let draggedCard = null;
			let justDragged = false;

			document.querySelectorAll("[draggable=true]").forEach(card => {
				card.addEventListener("dragstart", (e) => {
					draggedCard = card;
					justDragged = true;
					e.dataTransfer.setData("text/plain", card.dataset.id);
					e.dataTransfer.setData("statut", card.dataset.statut);
					card.style.opacity = "0.4";
				});
				card.addEventListener("dragend", () => {
					card.style.opacity = "1";
			
					justDragged = false;
				});
				card.addEventListener("click", (e) => {
					if (justDragged) {
						justDragged = false;
						e.preventDefault();
					}
				});
			});

			columns.forEach(col => {
				col.addEventListener("dragover", (e) => {
					e.preventDefault();
					col.style.background = "#e0e7ff";
				});
				col.addEventListener("dragleave", () => {
					col.style.background = "";
				});
				col.addEventListener("drop", async (e) => {
					e.preventDefault();
					col.style.background = "";
					const prairieId = e.dataTransfer.getData("text/plain");
					const ancienStatut = e.dataTransfer.getData("statut");
					const nouveauStatut = col.dataset.statutId;

					if (!prairieId || ancienStatut === nouveauStatut) return;

					try {
						const response = await fetch(\`/api/prairies/\${prairieId}/statut\`, {
						credentials: "include",
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ statut_id: parseInt(nouveauStatut, 10) })
						});
						if (!response.ok) {
							alert("Erreur lors du changement de statut.");
							location.reload();
							return;
						}
						draggedCard.dataset.statut = nouveauStatut;
						col.appendChild(draggedCard);
					} catch (err) {
						alert("Erreur réseau.");
						location.reload();
					}
				});
			});
		</script>
	`, "Kanban", auth);
};

async function handleKanban(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	const url = new URL(request.url);
	const filter = url.searchParams.get("q") || null;
	const parsedFilter = filter ? parseFilter(filter) : null;
	const filterError = parsedFilter?.error ?? null;
	const whereClause = parsedFilter && !parsedFilter.error ? parsedFilter.sql : "1=1";
	const params = parsedFilter && !parsedFilter.error ? parsedFilter.params : [];

	const statuts = await env.DB.prepare("SELECT * FROM statuts ORDER BY position ASC").all<any>();
	const prairies = await env.DB.prepare(`
		SELECT p.*, s.nom as statut_nom, s.couleur as statut_couleur, u.username as attribution_username
		FROM prairies p
		LEFT JOIN statuts s ON s.id = p.statut_id
		LEFT JOIN users u ON u.id = p.attribution_user_id
		WHERE ${whereClause}
		ORDER BY p.nom ASC
	`).bind(...params).all<any>();

	const prairiesByStatut = new Map<number, any[]>();
	statuts.results.forEach((s) => prairiesByStatut.set(s.id, []));
	prairies.results.forEach((p: any) => {
		const arr = prairiesByStatut.get(p.statut_id) ?? [];
		arr.push(p);
		prairiesByStatut.set(p.statut_id, arr);
	});

	return new Response(
		kanbanPage(auth, statuts.results, prairiesByStatut, filter, filterError),
		{ headers: { "Content-Type": "text/html; charset=utf-8" } }
	);
}

async function handlePrairieStatutUpdate(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);

	if (!canWrite(auth)) {
		return new Response(JSON.stringify({ error: auth.isAuthenticated ? "Droits d’écriture requis" : "Non authentifié" }), {
			status: auth.isAuthenticated ? 403 : 401,
			headers: { "Content-Type": "application/json" },
		});
	}

	const url = new URL(request.url);
	const idMatch = url.pathname.match(/^\/api\/prairies\/(\d+)\/statut$/);
	if (!idMatch) {
		return new Response(JSON.stringify({ error: "ID invalide" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	const prairieId = parseInt(idMatch[1], 10);
	const body = await request.json() as { statut_id?: number };
	const nouveauStatutId = body.statut_id;

	if (!nouveauStatutId || isNaN(nouveauStatutId)) {
		return new Response(JSON.stringify({ error: "statut_id requis" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	const prairie = await env.DB.prepare("SELECT * FROM prairies WHERE id = ?")
		.bind(prairieId)
		.first<any>();
	if (!prairie) {
		return new Response(JSON.stringify({ error: "Prairie introuvable" }), {
			status: 404,
			headers: { "Content-Type": "application/json" },
		});
	}

	const statut = await env.DB.prepare("SELECT * FROM statuts WHERE id = ?")
		.bind(nouveauStatutId)
		.first<any>();
	if (!statut) {
		return new Response(JSON.stringify({ error: "Statut introuvable" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	if (prairie.statut_id === nouveauStatutId) {
		return new Response(JSON.stringify({ ok: true }), {
			headers: { "Content-Type": "application/json" },
		});
	}

	const now = new Date().toISOString();

	await env.DB.prepare(
		"UPDATE prairies SET statut_id = ?, updated_at = ?, updated_by = ? WHERE id = ?"
	)
		.bind(nouveauStatutId, now, auth.user?.id ?? null, prairieId)
		.run();

	await logHistory(env, prairieId, auth.user?.id ?? null, "update", [
		{
			champ: "statut_id",
			valeur_avant: String(prairie.statut_id),
			valeur_apres: String(nouveauStatutId),
		},
	]);

	return new Response(JSON.stringify({ ok: true }), {
		headers: { "Content-Type": "application/json" },
	});
}

/* ------------------------------------------------------------------ */
/* GESTION DES STATUTS                                                */
/* ------------------------------------------------------------------ */

const statutsPage = (
	auth: AuthContext,
	statuts: any[],
	error: string | null,
	success: string | null
) => {
	const rows = statuts
		.map((s) => {
			const prairieCount = (s as any)._prairie_count ?? 0;
			return `
			<tr>
				<td>${escapeHtml(s.nom)}</td>
				<td><span class="badge" style="background:${escapeHtml(s.couleur ?? "#999")}; color:white;">${escapeHtml(s.couleur ?? "—")}</span></td>
				<td>${s.position}</td>
				<td>${prairieCount}</td>
				<td>
					<a href="/statuts/edit/${s.id}" class="btn small">Modifier</a>
					${prairieCount === 0 ? `<a href="/statuts/delete/${s.id}" class="btn small btn danger" onclick="return confirm('Supprimer ce statut ?')">Supprimer</a>` : `<span style="color:#dc2626; font-size:0.8rem;">${prairieCount} prairie(s)</span>`}
				</td>
			</tr>
		`;
		})
		.join("");

	return HTML(`
		<h1>Gestion des statuts</h1>
		${flashHtml(error, "error")}
		${flashHtml(success, "success")}
		<div style="margin-bottom:1rem; display:flex; gap:0.5rem; align-items:center;">
			<form method="POST" action="/statuts/new" style="display:flex; gap:0.5rem; align-items:center;">
				<input type="text" name="nom" placeholder="Nom du nouveau statut" required style="flex:1;">
				<input type="color" name="couleur" value="#3b82f6">
				<button type="submit" class="btn primary">Ajouter</button>
			</form>
			<a href="/rapport" class="btn">Retour au rapport</a>
		</div>
		<table>
			<thead>
				<tr><th>Nom</th><th>Couleur</th><th>Position</th><th>Prairies</th><th>Actions</th></tr>
			</thead>
			<tbody>${rows}</tbody>
		</table>
		<p style="color:#666; font-size:0.9rem; margin-top:1rem;">
			Un statut ne peut être supprimé que s'il n'est utilisé par aucune prairie.
			Utilisez le transfert pour déplacer toutes les prairies d'un statut vers un autre avant suppression.
		</p>
	`, "Statuts", auth);
};

async function handleStatutNew(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response("<h1>Accès réservé aux administrateurs</h1><a href='/rapport'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const statuts = await env.DB.prepare("SELECT * FROM statuts ORDER BY position ASC").all<any>();

	if (request.method === "GET") {
		return new Response(statutsPage(auth, statuts.results, null, null), {
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const formData = await request.formData();
	const nom = (formData.get("nom") as string) || "";
	const couleur = (formData.get("couleur") as string) || "#3b82f6";

	if (!nom.trim()) {
		return new Response(statutsPage(auth, statuts.results, "Le nom du statut est requis.", null), {
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const last = await env.DB.prepare("SELECT MAX(position) as maxPos FROM statuts").first<{ maxPos: number | null }>();
	const newPosition = (last!.maxPos ?? -1) + 1;

	let newStatutId: number | null = null;
	try {
		const result = await env.DB.prepare(
			"INSERT INTO statuts (nom, couleur, position) VALUES (?, ?, ?)"
		)
			.bind(nom.trim(), couleur, newPosition)
			.run();
		newStatutId = (result.meta as any)?.last_row_id ?? null;
	} catch (e) {
		return new Response(statutsPage(auth, statuts.results, "Un statut avec ce nom existe déjà.", null), {
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	await logAdminAction(env, auth.user?.id ?? null, "statut_create", "statut", newStatutId, `Statut créé: ${nom.trim()}`);

	return Response.redirect(new URL("/statuts/new", request.url).toString(), 302);
}

async function handleStatutEdit(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response("<h1>Accès réservé aux administrateurs</h1><a href='/rapport'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const url = new URL(request.url);
	const id = parseInt(url.pathname.split("/").pop() || "0", 10);

	const statut = await env.DB.prepare("SELECT * FROM statuts WHERE id = ?").bind(id).first<any>();
	if (!statut) {
		return new Response("Statut introuvable", { status: 404 });
	}

	if (request.method === "GET") {
		return new Response(HTML(`
			<h1>Modifier le statut</h1>
			<form method="POST" action="/statuts/edit/${id}">
				<div class="form-group">
					<label>Nom</label>
					<input type="text" name="nom" value="${escapeHtml(statut.nom)}" required autofocus>
				</div>
				<div class="form-group">
					<label>Couleur</label>
					<input type="color" name="couleur" value="${escapeHtml(statut.couleur ?? "#3b82f6")}">
				</div>
				<div class="form-group">
					<label>Position</label>
					<input type="number" name="position" value="${statut.position}" required>
				</div>
				<button type="submit" class="btn primary">Enregistrer</button>
				<a href="/statuts/new" class="btn">Annuler</a>
			</form>
		`, "Modifier statut", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
	}

	const formData = await request.formData();
	const nom = (formData.get("nom") as string) || "";
	const couleur = (formData.get("couleur") as string) || "#3b82f6";
	const position = parseInt((formData.get("position") as string) || "0", 10);

	if (!nom.trim()) {
		return new Response(HTML(`
			<h1>Modifier le statut</h1>
			<div class="flash error">Le nom du statut est requis.</div>
			<form method="POST" action="/statuts/edit/${id}">
				<div class="form-group">
					<label>Nom</label>
					<input type="text" name="nom" value="${escapeHtml(nom)}" required autofocus>
				</div>
				<div class="form-group">
					<label>Couleur</label>
					<input type="color" name="couleur" value="${escapeHtml(couleur)}">
				</div>
				<div class="form-group">
					<label>Position</label>
					<input type="number" name="position" value="${position}" required>
				</div>
				<button type="submit" class="btn primary">Enregistrer</button>
				<a href="/statuts/new" class="btn">Annuler</a>
			</form>
		`, "Modifier statut", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
	}

	await env.DB.prepare(
		"UPDATE statuts SET nom = ?, couleur = ?, position = ? WHERE id = ?"
	)
		.bind(nom.trim(), couleur, position, id)
		.run();

	await logAdminAction(env, auth.user?.id ?? null, "statut_edit", "statut", id, `Statut modifié: ${nom.trim()}`);

	return Response.redirect(new URL("/statuts/new", request.url).toString(), 302);
}

async function handleStatutDelete(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response("<h1>Accès réservé aux administrateurs</h1><a href='/rapport'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const url = new URL(request.url);
	const id = parseInt(url.pathname.split("/").pop() || "0", 10);

	const statut = await env.DB.prepare("SELECT * FROM statuts WHERE id = ?").bind(id).first<any>();
	if (!statut) {
		return new Response("Statut introuvable", { status: 404 });
	}

	const count = await env.DB.prepare("SELECT COUNT(*) as c FROM prairies WHERE statut_id = ?")
		.bind(id)
		.first<{ c: number }>();
	if (count!.c > 0) {
		return Response.redirect(new URL("/statuts/new", request.url).toString(), 302);
	}

	await env.DB.prepare("DELETE FROM statuts WHERE id = ?").bind(id).run();

	await logAdminAction(env, auth.user?.id ?? null, "statut_delete", "statut", id, `Statut supprimé (ID: ${id})`);

	return Response.redirect(new URL("/statuts/new", request.url).toString(), 302);
}

async function handleStatutTransfer(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response(JSON.stringify({ error: "Accès réservé aux administrateurs" }), {
			status: 403,
			headers: { "Content-Type": "application/json" },
		});
	}

	if (request.method === "GET") {
		const statuts = await env.DB.prepare("SELECT * FROM statuts ORDER BY position ASC").all<any>();
		const counts = await env.DB.prepare(`
			SELECT s.id, s.nom, COUNT(p.id) as nb
			FROM statuts s
			LEFT JOIN prairies p ON p.statut_id = s.id
			GROUP BY s.id, s.nom
			ORDER BY s.position ASC
		`).all<any>();

	return new Response(HTML(`
			<h1>Transfert de prairies entre statuts</h1>
			<form method="POST" action="/statuts/transfer" onsubmit="return confirmTransfert()">
				<div class="form-group">
					<label>Statut source <span style="color:red;">*</span></label>
					<select name="from_statut_id" required>
						${counts.results.map((s: any) => `<option value="${s.id}">${escapeHtml(s.nom)} (${s.nb} prairie(s))</option>`).join("")}
					</select>
				</div>
				<div class="form-group">
					<label>Statut cible <span style="color:red;">*</span></label>
					<select name="to_statut_id" required>
						${counts.results.map((s: any) => `<option value="${s.id}">${escapeHtml(s.nom)}</option>`).join("")}
					</select>
				</div>
				<div style="margin:1rem 0; padding:1rem; background:#fef3c7; border-radius:0.5rem; border:1px solid #f59e0b;">
					<p style="margin:0; font-weight:600;">Double confirmation requise :</p>
					<p>Écrivez le nom exact du statut <strong>source</strong> dans le champ ci-dessous :</p>
					<input type="text" name="confirm_name" id="confirm_name" placeholder="Nom du statut source" style="width:100%; margin-top:0.5rem;">
					<p id="confirm_msg" style="color:#dc2626; font-size:0.9rem; margin-top:0.5rem;"></p>
				</div>
				<button type="submit" class="btn danger">Transférer toutes les prairies</button>
				<a href="/rapport" class="btn">Annuler</a>
			</form>
			<script>
				function confirmTransfert() {
					const fromSelect = document.querySelector('select[name="from_statut_id"]');
					const confirmInput = document.getElementById("confirm_name");
					const msg = document.getElementById("confirm_msg");
					const fromName = fromSelect.options[fromSelect.selectedIndex].text.split(" (")[0];
					if (confirmInput.value.trim() !== fromName) {
						msg.textContent = "Le nom saisi ne correspond pas au statut source.";
						return false;
					}
					return confirm("Confirmez-vous le transfert de toutes les prairies de ce statut vers l'autre ? Cette action est irréversible.");
				}
			</script>
		`, "Transfert de statuts", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
	}

	if (request.method === "POST") {
		const formData = await request.formData();
		const fromStatutId = parseInt((formData.get("from_statut_id") as string) || "0", 10);
		const toStatutId = parseInt((formData.get("to_statut_id") as string) || "0", 10);
		const confirmName = (formData.get("confirm_name") as string) || "";

		if (fromStatutId === toStatutId) {
			return new Response(JSON.stringify({ error: "Les statuts source et cible doivent être différents." }), {
				status: 400,
				headers: { "Content-Type": "application/json" },
			});
		}

		const fromStatut = await env.DB.prepare("SELECT nom FROM statuts WHERE id = ?").bind(fromStatutId).first<any>();
		if (!fromStatut || fromStatut.nom !== confirmName.trim()) {
			return new Response(JSON.stringify({ error: "Le nom de confirmation ne correspond pas au statut source." }), {
				status: 400,
				headers: { "Content-Type": "application/json" },
			});
		}

		const toStatut = await env.DB.prepare("SELECT id FROM statuts WHERE id = ?").bind(toStatutId).first<any>();
		if (!toStatut) {
			return new Response(JSON.stringify({ error: "Statut cible introuvable." }), {
				status: 400,
				headers: { "Content-Type": "application/json" },
			});
		}

		const now = new Date().toISOString();

		const countResult = await env.DB.prepare("SELECT COUNT(*) as c FROM prairies WHERE statut_id = ?")
			.bind(fromStatutId)
			.first<{ c: number }>();
		const nbPrairies = countResult!.c;

		if (nbPrairies === 0) {
			return Response.redirect(new URL("/statuts/new", request.url).toString(), 302);
		}

		await env.DB.prepare(
			"UPDATE prairies SET statut_id = ?, updated_at = ?, updated_by = ? WHERE statut_id = ?"
		)
			.bind(toStatutId, now, auth.user?.id ?? null, fromStatutId)
			.run();

		const prairies = await env.DB.prepare("SELECT id FROM prairies WHERE statut_id = ?")
			.bind(toStatutId)
			.all<any>();

		for (const p of prairies.results) {
			await logHistory(env, p.id, auth.user?.id ?? null, "update", [
				{
					champ: "statut_id",
					valeur_avant: String(fromStatutId),
					valeur_apres: String(toStatutId),
				},
			]);
		}

		await logAdminAction(env, auth.user?.id ?? null, "statut_transfer", "statut", toStatutId, `${nbPrairies} prairie(s) transférées du statut ${fromStatutId} vers ${toStatutId}`);

		return Response.redirect(new URL("/statuts/new", request.url).toString(), 302);
	}

	return new Response("Méthode non autorisée", { status: 405 });
}


/* ------------------------------------------------------------------ */
/* RAPPORT                                                            */
/* ------------------------------------------------------------------ */

async function handleRapport(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);

	const total = await env.DB.prepare("SELECT COUNT(*) as c FROM prairies").first<{ c: number }>();
	const byStatut = await env.DB.prepare(`
		SELECT s.nom, s.couleur, COUNT(p.id) as nb
		FROM statuts s
		LEFT JOIN prairies p ON p.statut_id = s.id
		GROUP BY s.id, s.nom, s.couleur
		ORDER BY s.position ASC
	`).all<any>();
	const byProvince = await env.DB.prepare(`
		SELECT province, COUNT(p.id) as nb
		FROM prairies p
		WHERE province IS NOT NULL AND province != ''
		GROUP BY province
		ORDER BY nb DESC
	`).all<any>();

	const statutRows = byStatut.results.map((r: any) => `
		<tr>
			<td><span class="badge" style="background:${escapeHtml(r.couleur ?? "#999")}; color:white;">${escapeHtml(r.nom)}</span></td>
			<td>${r.nb}</td>
		</tr>
	`).join("");

	const provinceRows = byProvince.results.map((r: any) => `
		<tr>
			<td>${escapeHtml(r.province)}</td>
			<td>${r.nb}</td>
		</tr>
	`).join("");

	return new Response(HTML(`
		<h1>Rapport</h1>
		<p><strong>Total des prairies :</strong> ${total!.c}</p>

		<h2>Répartition par statut</h2>
		<table>
			<thead><tr><th>Statut</th><th>Nombre</th></tr></thead>
			<tbody>${statutRows}</tbody>
		</table>

		<h2>Répartition par province</h2>
		<table>
			<thead><tr><th>Province</th><th>Nombre</th></tr></thead>
			<tbody>${provinceRows}</tbody>
		</table>

		<div style="margin-top:1.5rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
			<a href="/statuts/new" class="btn primary">Gérer les statuts</a>
			<a href="/statuts/transfer" class="btn">Transférer des prairies</a>
			<a href="/prairies" class="btn">Voir le tableau</a>
		</div>
	`, "Rapport", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/* ------------------------------------------------------------------ */
/* GESTION DES UTILISATEURS                                           */
/* ------------------------------------------------------------------ */

async function handleUsers(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response("<h1>Accès réservé aux administrateurs</h1><a href='/rapport'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const url = new URL(request.url);
	const deleted = url.searchParams.get("deleted") === "1";

	const users = await env.DB.prepare("SELECT id, username, role, created_at FROM users ORDER BY username ASC").all<any>();
	const applications = await env.DB.prepare(
		"SELECT id, username, created_at FROM account_applications ORDER BY created_at ASC"
	).all<{ id: number; username: string; created_at: string }>();
	const messageRow = await env.DB.prepare(
		"SELECT value FROM app_settings WHERE key = 'application_message'"
	).first<{ value: string }>();

	const rows = users.results.map((u: any) => `
		<tr>
			<td>${escapeHtml(u.username)}</td>
			<td>${u.role}</td>
			<td>${u.created_at}</td>
			<td>
				<form method="POST" action="/users/${u.id}/role" style="display:inline;" onsubmit="return confirm('Changer le rôle ?')">
					<select name="role">
						<option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option>
						<option value="editeur" ${u.role === "editeur" ? "selected" : ""}>Écriture</option>
						<option value="lecteur" ${u.role === "lecteur" ? "selected" : ""}>Lecteur</option>
					</select>
					<button type="submit" class="btn small">OK</button>
				</form>
			</td>
			<td>
				${u.id !== (auth.user?.id) ? `<form method="POST" action="/users/${u.id}/reset-password" style="display:inline;" onsubmit="return confirm('Réinitialiser le mot de passe ?')"><button type="submit" class="btn small btn danger">Réinit MDP</button></form><form method="POST" action="/users/${u.id}/delete" style="display:inline;" onsubmit="return confirm('Supprimer ce compte ?')"><button type="submit" class="btn small btn danger">Supprimer</button></form>` : ""}
			</td>
		</tr>
	`).join("");
	const applicationRows = applications.results.map((application) => `
		<tr>
			<td>${escapeHtml(application.username)}</td>
			<td>${escapeHtml(application.created_at)}</td>
			<td>
				<form method="POST" action="/applications/${application.id}/approve" style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
					<select name="role" aria-label="Rôle à attribuer">
						<option value="lecteur">Lecture</option>
						<option value="editeur">Écriture</option>
						<option value="admin">Clés du royaume (admin)</option>
					</select>
					<button type="submit" class="btn small btn primary">Accepter</button>
				</form>
				<form method="POST" action="/applications/${application.id}/delete" onsubmit="return confirm('Refuser et supprimer cette candidature ?')">
					<button type="submit" class="btn small btn danger">Refuser</button>
				</form>
			</td>
		</tr>
	`).join("");

	return new Response(HTML(`
		<h1>Panneau administrateur</h1>
		<h2>Candidatures en attente (${applications.results.length})</h2>
		${applications.results.length ? `<table>
			<thead><tr><th>Identifiant</th><th>Demandée le</th><th>Décision</th></tr></thead>
			<tbody>${applicationRows}</tbody>
		</table>` : "<p>Aucune candidature en attente.</p>"}
		<h2>Message affiché aux candidats</h2>
		<form method="POST" action="/users/application-message">
			<label for="application-message">Message</label>
			<textarea id="application-message" name="message" rows="4" maxlength="2000" required>${escapeHtml(messageRow?.value ?? "Votre demande de compte est en attente de validation par un administrateur.")}</textarea>
			<button type="submit" class="btn">Enregistrer le message</button>
		</form>
		<h2>Comptes actifs</h2>
		${flashHtml(deleted ? "Compte supprimé avec succès." : null, "success")}
		<div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap; margin-bottom:1rem;">
			<form method="GET" action="/prairies/export" style="display:inline;">
				<button type="submit" class="btn">📥 Exporter CSV</button>
			</form>
			<form method="POST" action="/prairies/import" enctype="multipart/form-data" style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
				<input type="file" name="file" accept=".csv" required style="margin:0;">
				<button type="submit" class="btn">📤 Importer CSV</button>
			</form>
		</div>
		<table>
			<thead><tr><th>Identifiant</th><th>Rôle</th><th>Créé le</th><th>Modifier rôle</th><th>Actions</th></tr></thead>
			<tbody>${rows}</tbody>
		</table>
		<p style="color:#666; font-size:0.9rem; margin-top:1rem;">
			Un administrateur peut réinitialiser le mot de passe de tout utilisateur.
		</p>
	`, "Panneau administrateur", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/* ------------------------------------------------------------------ */
/* HISTORIQUE DES MODIFICATIONS                                       */
/* ------------------------------------------------------------------ */

async function handleHistorique(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin && auth.user?.role !== "editeur") {
		return new Response("<h1>Accès réservé aux administrateurs et éditeurs</h1><a href='/rapport'>Retour</a>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	const url = new URL(request.url);
	const exportType = url.searchParams.get("export");

	// Export CSV : modifications de prairies
	if (exportType === "prairies") {
		const historique = await env.DB.prepare(`
			SELECT h.*, p.nom as prairie_nom, u.username as utilisateur_username
			FROM historique h
			LEFT JOIN prairies p ON p.id = h.prairie_id
			LEFT JOIN users u ON u.id = h.utilisateur_id
			ORDER BY h.created_at DESC
		`).all<any>();

		const lines = ["Date,Prairie,Utilisateur,Action,Champ,Avant,Après"];
		const escapeCsv = (v: any) => {
			if (v === null || v === undefined) return '';
			const s = String(v);
			if (s.includes(',') || s.includes('"') || s.includes('\n')) {
				return '"' + s.replace(/"/g, '""') + '"';
			}
			return s;
		};
		for (const h of historique.results) {
			lines.push([
				escapeCsv(h.created_at),
				escapeCsv(h.prairie_nom ?? ""),
				escapeCsv(h.utilisateur_username ?? ""),
				escapeCsv(h.action),
				escapeCsv(h.champ),
				escapeCsv(h.valeur_avant ?? ""),
				escapeCsv(h.valeur_apres ?? ""),
			].join(','));
		}

		return new Response(lines.join('\n'), {
			headers: {
				'Content-Type': 'text/csv; charset=utf-8',
				'Content-Disposition': 'attachment; filename="historique_prairies.csv"',
			},
		});
	}

	// Export CSV : actions administratives
	if (exportType === "admin") {
		const logs = await env.DB.prepare(`
			SELECT l.*, u.username as utilisateur_username
			FROM logs_admin l
			LEFT JOIN users u ON u.id = l.utilisateur_id
			ORDER BY l.created_at DESC
		`).all<any>();

		const lines = ["Date,Utilisateur,Action,Ressource Type,Ressource ID,Détails"];
		const escapeCsv = (v: any) => {
			if (v === null || v === undefined) return '';
			const s = String(v);
			if (s.includes(',') || s.includes('"') || s.includes('\n')) {
				return '"' + s.replace(/"/g, '""') + '"';
			}
			return s;
		};
		for (const l of logs.results) {
			lines.push([
				escapeCsv(l.created_at),
				escapeCsv(l.utilisateur_username ?? ""),
				escapeCsv(l.action),
				escapeCsv(l.ressource_type ?? ""),
				escapeCsv(l.ressource_id ?? ""),
				escapeCsv(l.details ?? ""),
			].join(','));
		}

		return new Response(lines.join('\n'), {
			headers: {
				'Content-Type': 'text/csv; charset=utf-8',
				'Content-Disposition': 'attachment; filename="historique_admin.csv"',
			},
		});
	}

	// Affichage normal : les deux types mélangés
	const historique = await env.DB.prepare(`
		SELECT h.*, p.nom as prairie_nom, u.username as utilisateur_username, 'prairie' as type
		FROM historique h
		LEFT JOIN prairies p ON p.id = h.prairie_id
		LEFT JOIN users u ON u.id = h.utilisateur_id
		ORDER BY h.created_at DESC
		LIMIT 200
	`).all<any>();

	const logsAdmin = await env.DB.prepare(`
		SELECT l.*, u.username as utilisateur_username, 'admin' as type
		FROM logs_admin l
		LEFT JOIN users u ON u.id = l.utilisateur_id
		ORDER BY l.created_at DESC
		LIMIT 200
	`).all<any>();

	// Fusionner et trier par date décroissante, prendre les 200 plus récents
	const allEntries = [...historique.results, ...logsAdmin.results]
		.sort((a, b) => b.created_at.localeCompare(a.created_at))
		.slice(0, 200);

	const rows = allEntries.map((h: any) => {
		const isPrairie = h.type === 'prairie';
		return `
		<tr>
			<td>${h.created_at}</td>
			<td>${isPrairie ? escapeHtml(h.prairie_nom ?? "—") : escapeHtml(h.ressource_type ?? "—")}</td>
			<td>${escapeHtml(h.utilisateur_username ?? "—")}</td>
			<td>${h.action}</td>
			<td>${isPrairie ? escapeHtml(h.champ) : escapeHtml(h.details ?? "")}</td>
			<td>${isPrairie ? escapeHtml(h.valeur_avant ?? "") : ""}</td>
			<td>${isPrairie ? escapeHtml(h.valeur_apres ?? "") : ""}</td>
			<td><span class="badge" style="background:${isPrairie ? "#10b981" : "#3b82f6"}; color:white;">${isPrairie ? "Prairie" : "Admin"}</span></td>
		</tr>
		`;
	}).join("");

	return new Response(HTML(`
		<h1>Historique de Modification</h1>
		<div style="margin-bottom:1rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
			<a href="/historique?export=prairies" class="btn small">📥 Exporter prairies (CSV)</a>
			<a href="/historique?export=admin" class="btn small">📥 Exporter admin (CSV)</a>
		</div>
		<table>
			<thead><tr><th>Date</th><th>Ressource</th><th>Utilisateur</th><th>Action</th><th>Détail / Champ</th><th>Avant</th><th>Après</th><th>Type</th></tr></thead>
			<tbody>${rows}</tbody>
		</table>
		<p style="color:#666; font-size:0.9rem; margin-top:1rem;">Dernières 200 entrées (modifications prairies et actions administratives).</p>
	`, "Historique", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/* ------------------------------------------------------------------ */
/* MODIFICATION DU RÔLE UTILISATEUR                                   */
/* ------------------------------------------------------------------ */

async function handleUserRoleChange(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response(JSON.stringify({ error: "Accès réservé aux administrateurs" }), {
			status: 403,
			headers: { "Content-Type": "application/json" },
		});
	}

	const url = new URL(request.url);
	const idMatch = url.pathname.match(/^\/users\/(\d+)\/role$/);
	if (!idMatch) {
		return new Response(JSON.stringify({ error: "ID invalide" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	const userId = parseInt(idMatch[1], 10);
	const formData = await request.formData();
	const role = (formData.get("role") as string) || "";

	if (!["admin", "editeur", "lecteur"].includes(role)) {
		return new Response(JSON.stringify({ error: "Rôle invalide" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	await env.DB.prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?")
		.bind(role, new Date().toISOString(), userId)
		.run();

	await logAdminAction(env, auth.user?.id ?? null, "user_role_change", "utilisateur", userId, `Rôle changé vers: ${role}`);

	return Response.redirect(new URL("/users", request.url).toString(), 302);
}

/* ------------------------------------------------------------------ */
/* RÉINITIALISATION DU MOT DE PASSE                                   */
/* ------------------------------------------------------------------ */

async function handleUserPasswordReset(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response(JSON.stringify({ error: "Accès réservé aux administrateurs" }), {
			status: 403,
			headers: { "Content-Type": "application/json" },
		});
	}

	const url = new URL(request.url);
	const idMatch = url.pathname.match(/^\/users\/(\d+)\/reset-password$/);
	if (!idMatch) {
		return new Response(JSON.stringify({ error: "ID invalide" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	const userId = parseInt(idMatch[1], 10);

	// Générer un mot de passe temporaire aléatoire
	const tempPassword = Array.from(crypto.getRandomValues(new Uint8Array(10)))
		.map((b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[b % 62])
		.join("");

	const passwordHash = await hashPassword(tempPassword);

	const targetUser = await env.DB.prepare("SELECT username FROM users WHERE id = ?")
		.bind(userId)
		.first<{ username: string }>();

	await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
		.bind(passwordHash, new Date().toISOString(), userId)
		.run();

	await logAdminAction(env, auth.user?.id ?? null, "user_password_reset", "utilisateur", userId, `Mot de passe réinitialisé pour ${targetUser?.username ?? "utilisateur #" + userId}`);

	// Afficher le mot de passe temporaire à l'admin
	return new Response(HTML(`
		<h1>Mot de passe réinitialisé</h1>
		<p>Le nouveau mot de passe temporaire est : <strong style="font-family:monospace;">${escapeHtml(tempPassword)}</strong></p>
		<p>Communiquez-le à l'utilisateur. Il devra le changer à sa prochaine connexion.</p>
		<a href="/users" class="btn">Retour aux utilisateurs</a>
	`, "Réinitialisation MDP", auth), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/* ------------------------------------------------------------------ */
/* SUPPRESSION D'UN COMPTE UTILISATEUR                                */
/* ------------------------------------------------------------------ */

async function handleUserDelete(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response(
			"<h1>Accès réservé aux administrateurs</h1><a href='/users'>Retour</a>",
			{ status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } }
		);
	}

	const url = new URL(request.url);
	const idMatch = url.pathname.match(/^\/users\/(\d+)\/delete$/);
	if (!idMatch) {
		return new Response("ID invalide", { status: 400 });
	}

	const userId = parseInt(idMatch[1], 10);

	// On ne peut pas supprimer son propre compte
	if (userId === (auth.user?.id ?? 0)) {
		return new Response(
			"<h1>Action interdite</h1><p>Vous ne pouvez pas supprimer votre propre compte.</p><a href='/users'>Retour</a>",
			{ status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
		);
	}

	const user = await env.DB.prepare("SELECT username, role FROM users WHERE id = ?")
		.bind(userId)
		.first<{ username: string; role: string }>();
	if (!user) {
		return new Response("Utilisateur introuvable", { status: 404 });
	}

	// Empêcher de supprimer le dernier administrateur (évite de se verrouiller hors de l'application)
	if (user.role === "admin") {
		const adminCount = await env.DB.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'")
			.first<{ c: number }>();
		if (adminCount!.c <= 1) {
			return new Response(
				"<h1>Action interdite</h1><p>Impossible de supprimer le dernier administrateur.</p><a href='/users'>Retour</a>",
				{ status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
			);
		}
	}

	// Révoquer les sessions et lever les références vers ce compte avant la suppression.
	// L'historique des modifications est conservé (l'utilisateur y devient anonyme).
	await env.DB.batch([
		env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
		env.DB.prepare("UPDATE historique SET utilisateur_id = NULL WHERE utilisateur_id = ?").bind(userId),
		env.DB.prepare("UPDATE prairies SET attribution_user_id = NULL WHERE attribution_user_id = ?").bind(userId),
		env.DB.prepare("UPDATE prairies SET created_by = NULL WHERE created_by = ?").bind(userId),
		env.DB.prepare("UPDATE prairies SET updated_by = NULL WHERE updated_by = ?").bind(userId),
		env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId),
	]);

	await logAdminAction(env, auth.user?.id ?? null, "user_delete", "utilisateur", userId, `Utilisateur supprimé: ${user.username}`);

	return Response.redirect(new URL("/users?deleted=1", request.url).toString(), 302);
}

/* ------------------------------------------------------------------ */
/* EXPORT / IMPORT CSV                                                */
/* ------------------------------------------------------------------ */

async function handlePrairiesExport(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAuthenticated) {
		return new Response(JSON.stringify({ error: "Non authentifié" }), {
			status: 401,
			headers: { "Content-Type": "application/json" },
		});
	}

	const prairies = await env.DB.prepare(`
		SELECT p.*, s.nom as statut_nom, u.username as attribution_username
		FROM prairies p
		LEFT JOIN statuts s ON s.id = p.statut_id
		LEFT JOIN users u ON u.id = p.attribution_user_id
		ORDER BY p.nom ASC
	`).all<any>();

	const headers = [
		'favori', 'cours_eau', 'foret_proximite', 'batiment', 'nom', 'proprietaire',
		'localite', 'adresse', 'superficie', 'email', 'description', 'prix_cents',
		'caution_cents', 'telephone', 'dernier_contact', 'derniere_visite', 'province',
		'statut_nom', 'attribution_username'
	];

	const escapeCsv = (v: any) => {
		if (v === null || v === undefined) return '';
		const s = String(v);
		if (s.includes(',') || s.includes('"') || s.includes('\n')) {
			return '"' + s.replace(/"/g, '""') + '"';
		}
		return s;
	};

	const lines = [headers.join(',')];
	for (const p of prairies.results) {
		const row = headers.map(h => escapeCsv(p[h])).join(',');
		lines.push(row);
	}

	const csv = lines.join('\n');

	await logAdminAction(env, auth.user?.id ?? null, "csv_export", "systeme", null, `Export de ${prairies.results.length} prairie(s) en CSV`);

	return new Response(csv, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': 'attachment; filename="prairies_export.csv"',
		},
	});
}

async function handlePrairiesImport(request: Request, env: Env): Promise<Response> {
	const auth = await buildAuthContext(request, env);
	if (!auth.isAdmin) {
		return new Response(JSON.stringify({ error: "Accès réservé aux administrateurs" }), {
			status: 403,
			headers: { "Content-Type": "application/json" },
		});
	}

	const formData = await request.formData();
	const file = formData.get("file") as File | null;
	if (!file) {
		return new Response(JSON.stringify({ error: "Aucun fichier" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	const text = await file.text();
	const lines = text.split('\n').filter(l => l.trim());
	if (lines.length < 2) {
		return new Response(JSON.stringify({ error: "Fichier CSV vide" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		});
	}

	const headerLine = lines[0];
	const headers = headerLine.split(',').map(h => h.trim().replace(/^"|"$/g, ''));

	const statuts = await env.DB.prepare("SELECT id, nom FROM statuts").all<any>();
	const statutMap = new Map<string, number>();
	for (const s of statuts.results) {
		statutMap.set(s.nom, s.id);
	}

	const users = await env.DB.prepare("SELECT id, username FROM users").all<any>();
	const userMap = new Map<string, number>();
	for (const u of users.results) {
		userMap.set(u.username, u.id);
	}

	const now = new Date().toISOString();
	let imported = 0;
	let errors: string[] = [];

	for (let i = 1; i < lines.length; i++) {
		const values = parseCsvLine(lines[i]);
		const row: Record<string, string> = {};
		for (let j = 0; j < headers.length; j++) {
			row[headers[j]] = values[j] || '';
		}

		const statutNom = row['statut_nom'] || row['statut'] || '';
		const statutId = statutMap.get(statutNom) || 1;

		try {
			await env.DB.prepare(
				`INSERT INTO prairies (favori, cours_eau, foret_proximite, batiment, nom, proprietaire, localite, adresse, superficie, email, description, prix_cents, caution_cents, telephone, dernier_contact, derniere_visite, province, statut_id, attribution_user_id, created_at, updated_at, created_by, updated_by)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
				.bind(
					row['favori'] === '1' || row['favori'] === 'true' ? 1 : 0,
					row['cours_eau'] === '1' || row['cours_eau'] === 'true' ? 1 : 0,
					row['foret_proximite'] === '1' || row['foret_proximite'] === 'true' ? 1 : 0,
					row['batiment'] === '1' || row['batiment'] === 'true' ? 1 : 0,
					row['nom'] || 'Sans nom',
					row['proprietaire'] || null,
					row['localite'] || null,
					row['adresse'] || null,
					row['superficie'] || null,
					row['email'] || null,
					row['description'] || null,
					row['prix_cents'] ? parseInt(row['prix_cents'], 10) : null,
					row['caution_cents'] ? parseInt(row['caution_cents'], 10) : null,
					row['telephone'] || null,
					row['dernier_contact'] || null,
					row['derniere_visite'] || null,
					row['province'] || null,
					statutId,
					row['attribution_username'] ? (userMap.get(row['attribution_username']) ?? null) : null,
					now, now,
					auth.user?.id ?? null,
					auth.user?.id ?? null
				)
				.run();
			imported++;
		} catch (e) {
			errors.push(`Ligne ${i + 1}: ${e instanceof Error ? e.message : String(e)}`);
		}
	}

	await logAdminAction(env, auth.user?.id ?? null, "csv_import", "systeme", null, `Import CSV: ${imported} prairie(s) importée(s), ${errors.length} erreur(s)`);

	return new Response(JSON.stringify({ imported, errors }), {
		headers: { "Content-Type": "application/json" },
	});
}

function parseCsvLine(line: string): string[] {
	const fields: string[] = [];
	let i = 0;
	while (i < line.length) {
		if (line[i] === '"') {
			i++;
			let field = '';
			while (i < line.length) {
				if (line[i] === '"' && i + 1 < line.length && line[i + 1] === '"') {
					field += '"';
					i += 2;
				} else if (line[i] === '"') {
					i++;
					break;
				} else {
					field += line[i];
					i++;
				}
			}
			fields.push(field);
		} else {
			let end = line.indexOf(',', i);
			if (end === -1) end = line.length;
			fields.push(line.slice(i, end));
			i = end;
		}
		if (i < line.length && line[i] === ',') i++;
	}
	if (line.endsWith(',')) fields.push('');
	return fields;
}

export { handleLogin, handleLogout };


