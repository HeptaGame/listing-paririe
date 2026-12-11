import { describe, it, expect } from "vitest";
import { validateTelephone, validateEmail, parseCents, formatCents } from "../../src/lib/validator";

describe("validator", () => {
	describe("validateTelephone", () => {
		it("accepte un numéro belge valide", () => {
			expect(validateTelephone("+32475123456")).toBeNull();
		});

		it("accepte un numéro français valide", () => {
			expect(validateTelephone("+33612345678")).toBeNull();
		});

		it("rejette un numéro sans +", () => {
			const err = validateTelephone("32475123456");
			expect(err).not.toBeNull();
			expect(err).toContain("invalide");
		});

		it("rejette un numéro trop court", () => {
			const err = validateTelephone("+32");
			expect(err).not.toBeNull();
		});

		it("accepte un numéro vide (optionnel)", () => {
			expect(validateTelephone(null)).toBeNull();
			expect(validateTelephone("")).toBeNull();
		});
	});

	describe("validateEmail", () => {
		it("accepte un email valide", () => {
			expect(validateEmail("test@example.com")).toBeNull();
		});

		it("rejette un email invalide", () => {
			const err = validateEmail("pas-un-email");
			expect(err).not.toBeNull();
		});

		it("accepte un email vide (optionnel)", () => {
			expect(validateEmail(null)).toBeNull();
			expect(validateEmail("")).toBeNull();
		});
	});

	describe("parseCents", () => {
		it("convertit 250.00 en 25000 centimes", () => {
			expect(parseCents("250.00")).toBe(25000);
		});

		it("convertit 250,00 en 25000 centimes (virgule)", () => {
			expect(parseCents("250,00")).toBe(25000);
		});

		it("retourne null pour une valeur vide", () => {
			expect(parseCents(null)).toBeNull();
			expect(parseCents("")).toBeNull();
		});

		it("lance une erreur pour une valeur invalide", () => {
			expect(parseCents("abc")).toBeNull();
		});

		it("nettoie les caractères parasites et ignore le symbole €", () => {
			expect(parseCents("a0,00 €")).toBe(0);
			expect(parseCents("12,34 €")).toBe(1234);
			expect(parseCents("1234")).toBe(123400);
			expect(parseCents("250,00")).toBe(25000);
			expect(parseCents("250.00")).toBe(25000);
			expect(parseCents("0,00")).toBe(0);
		});
	});

	describe("formatCents", () => {
		it("formate 25000 centimes en 250,00 €", () => {
			const formatted = formatCents(25000);
			expect(formatted).toContain("250");
			expect(formatted).toContain("€");
		});

		it("retourne une chaîne vide pour null", () => {
			expect(formatCents(null)).toBe("");
		});
	});
});