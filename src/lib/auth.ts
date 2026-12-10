/**
 * hachage de mot de passe avec l'API Web Crypto native (PBKDF2-HMAC-SHA256).
 * Pas de dépendance tierce, fonctionne dans Cloudflare Workers.
 *
 * Format stocké : $pbkdf2$<iterations>$<salt hex>$<hash hex>
 */

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function toHex(buffer: ArrayBuffer | Uint8Array): string {
	const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
	return Array.from(bytes)
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

function fromHex(hex: string): Uint8Array {
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i++) {
		bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));

	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(password),
		{ name: "PBKDF2" },
		false,
		["deriveKey"]
	);

	const key = await crypto.subtle.deriveKey(
		{
			name: "PBKDF2",
			salt,
			iterations: PBKDF2_ITERATIONS,
			hash: "SHA-256",
		},
		keyMaterial,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"]
	);

	const hashBuffer = await crypto.subtle.sign("HMAC", key, new Uint8Array(0));
	const hashHex = toHex(hashBuffer);
	const saltHex = toHex(salt);

	return `pbkdf2$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

export async function verifyPassword(
	password: string,
	storedHash: string
): Promise<boolean> {
	const parts = storedHash.split("$");
	if (parts.length !== 4 || parts[0] !== "pbkdf2") {
		return false;
	}

	const iterations = parseInt(parts[1], 10);
	const saltHex = parts[2];
	const expectedHashHex = parts[3];

	if (!iterations || !saltHex || !expectedHashHex) {
		return false;
	}

	const salt = fromHex(saltHex);

	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(password),
		{ name: "PBKDF2" },
		false,
		["deriveKey"]
	);

	const key = await crypto.subtle.deriveKey(
		{
			name: "PBKDF2",
			salt,
			iterations,
			hash: "SHA-256",
		},
		keyMaterial,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"]
	);

	const hashBuffer = await crypto.subtle.sign("HMAC", key, new Uint8Array(0));
	const hashHex = toHex(hashBuffer);

	// comparaison à temps constant pour éviter les attaques par timing
	if (hashHex.length !== expectedHashHex.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < hashHex.length; i++) {
		diff |= hashHex.charCodeAt(i) ^ expectedHashHex.charCodeAt(i);
	}
	return diff === 0;
}