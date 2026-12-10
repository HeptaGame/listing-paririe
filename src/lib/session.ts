/**
 * Gestion des sessions côté serveur.
 * Jeton aléatoire stocké en base, cookie côté client (HttpOnly, SameSite=Lax, Secure).
 */

import type { Env, User } from "../schema";

const SESSION_COOKIE_NAME = "lp_session";
const SESSION_DURATION_DAYS = 365; // durée très longue comme spécifié

export function generateToken(): string {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	return Array.from(bytes)
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

export async function createSession(
	env: Env,
	userId: number,
	durationDays: number = SESSION_DURATION_DAYS
): Promise<string> {
	const token = generateToken();
	const expiresAt = new Date();
	expiresAt.setDate(expiresAt.getDate() + durationDays);

	await env.DB.prepare(
		"INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)"
	)
		.bind(token, userId, expiresAt.toISOString())
		.run();

	return token;
}

export async function getSession(
	env: Env,
	token: string
): Promise<{ userId: number; role: string } | null> {
	const row = await env.DB.prepare(
		`SELECT s.user_id, u.role, s.expires_at
		 FROM sessions s
		 JOIN users u ON u.id = s.user_id
		 WHERE s.token = ?`
	)
		.bind(token)
		.first<{ user_id: number; role: string; expires_at: string }>();

	if (!row) {
		return null;
	}

	if (new Date(row.expires_at) < new Date()) {
		await env.DB.prepare("DELETE FROM sessions WHERE token = ?")
			.bind(token)
			.run();
		return null;
	}

	return { userId: row.user_id, role: row.role };
}

export async function destroySession(env: Env, token: string): Promise<void> {
	await env.DB.prepare("DELETE FROM sessions WHERE token = ?")
		.bind(token)
		.run();
}

export function setSessionCookie(
	response: Response,
	token: string,
	expiresAt: Date
): Response {
	const cookie = `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Secure; Path=/; Expires=${expiresAt.toUTCString()}`;
	const headers = new Headers(response.headers);
	headers.append("Set-Cookie", cookie);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export function clearSessionCookie(response: Response): Response {
	const cookie = `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Secure; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
	const headers = new Headers(response.headers);
	headers.append("Set-Cookie", cookie);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export function readSessionCookie(request: Request): string | null {
	const cookie = request.headers.get("Cookie");
	if (!cookie) {
		return null;
	}
	const match = cookie.match(
		new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]+)`)
	);
	return match ? match[1] : null;
}