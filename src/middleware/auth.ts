/**
 * Middleware d'authentification et d'autorisation.
 * Extrait la session depuis le cookie, résout l'utilisateur, vérifie les rôles.
 */

import type { Env, User } from "../schema";
import { readSessionCookie, getSession } from "../lib/session";

export interface AuthContext {
	user: User | null;
	isAuthenticated: boolean;
	isAdmin: boolean;
}

export async function getUserFromRequest(
	request: Request,
	env: Env
): Promise<User | null> {
	const token = readSessionCookie(request);
	if (!token) {
		return null;
	}

	const session = await getSession(env, token);
	if (!session) {
		return null;
	}

	return {
		id: session.userId,
		username: "",
		role: session.role as User["role"],
	};
}

export async function buildAuthContext(
	request: Request,
	env: Env
): Promise<AuthContext> {
	const user = await getUserFromRequest(request, env);
	return {
		user,
		isAuthenticated: !!user,
		isAdmin: user?.role === "admin",
	};
}

function redirectLogin(request: Request): Response {
	return Response.redirect(new URL("/login", request.url).toString(), 302);
}

export function withAuth(
	handler: (request: Request, env: Env, auth: AuthContext) => Promise<Response>,
	options?: { acceptHtml?: boolean }
) {
	return async (request: Request, env: Env): Promise<Response> => {
		const auth = await buildAuthContext(request, env);
		if (!auth.isAuthenticated) {
			const acceptHtml = options?.acceptHtml
				? request.headers.get("Accept")?.includes("text/html")
				: true;
			if (acceptHtml) {
				return redirectLogin(request);
			}
			return new Response(JSON.stringify({ error: "Non authentifié" }), {
				status: 401,
				headers: { "Content-Type": "application/json" },
			});
		}
		return handler(request, env, auth);
	};
}

export function withRole(
	allowedRoles: ("admin" | "editeur" | "lecteur")[],
	handler: (request: Request, env: Env, auth: AuthContext) => Promise<Response>,
	options?: { acceptHtml?: boolean }
) {
	return async (request: Request, env: Env): Promise<Response> => {
		const auth = await buildAuthContext(request, env);
		const acceptHtml = options?.acceptHtml
			? request.headers.get("Accept")?.includes("text/html")
			: true;
		if (!auth.isAuthenticated || !auth.user) {
			if (acceptHtml) {
				return redirectLogin(request);
			}
			return new Response(JSON.stringify({ error: "Non authentifié" }), {
				status: 401,
				headers: { "Content-Type": "application/json" },
			});
		}
		if (!allowedRoles.includes(auth.user.role)) {
			if (acceptHtml) {
				return new Response(
					"<h1>Accès interdit</h1><p>Vous n'avez pas le rôle requis pour cette page.</p><a href='/'>Retour à l'accueil</a>",
					{
						status: 403,
						headers: { "Content-Type": "text/html; charset=utf-8" },
					}
				);
			}
			return new Response(JSON.stringify({ error: "Accès interdit" }), {
				status: 403,
				headers: { "Content-Type": "application/json" },
			});
		}
		return handler(request, env, auth);
	};
}