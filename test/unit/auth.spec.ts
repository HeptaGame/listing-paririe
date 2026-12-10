import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "../../src/lib/auth";

describe("auth", () => {
	it("hashPassword produit un hash au format attendu", async () => {
		const hash = await hashPassword("MonMotDePasse123!");
		expect(hash).toMatch(/^pbkdf2\$\d+\$[0-9a-f]+\$[0-9a-f]+$/);
	});

	it("verifyPassword retourne true pour le bon mot de passe", async () => {
		const hash = await hashPassword("MonMotDePasse123!");
		expect(await verifyPassword("MonMotDePasse123!", hash)).toBe(true);
	});

	it("verifyPassword retourne false pour un mauvais mot de passe", async () => {
		const hash = await hashPassword("MonMotDePasse123!");
		expect(await verifyPassword("MauvaisMotDePasse!", hash)).toBe(false);
	});

	it("verifyPassword retourne false pour un hash invalide", async () => {
		expect(await verifyPassword("tout", "n'importe quoi")).toBe(false);
		expect(await verifyPassword("tout", "$pbkdf2$100$")).toBe(false);
	});

	it("deux mots de passe différents produisent des hash différents (sel aléatoire)", async () => {
		const h1 = await hashPassword("meme mdp");
		const h2 = await hashPassword("meme mdp");
		expect(h1).not.toBe(h2);
		expect(await verifyPassword("meme mdp", h1)).toBe(true);
		expect(await verifyPassword("meme mdp", h2)).toBe(true);
	});
});