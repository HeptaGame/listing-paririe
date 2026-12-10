import { describe, it, expect } from "vitest";
import { parseFilter, FILTER_FIELD_NAMES } from "../../src/lib/filter";

describe("parseFilter", () => {
	it("retourne 1=1 pour une entrée vide", () => {
		const r = parseFilter("");
		expect(r.sql).toBe("1=1");
		expect(r.params).toEqual([]);
		expect(r.error).toBeNull();
	});

	it("parse un filtre texte simple champ:valeur", () => {
		const r = parseFilter('nom:"ma prairie"');
		expect(r.error).toBeNull();
		expect(r.sql).toBe("p.nom LIKE ?");
		expect(r.params).toEqual(["%ma prairie%"]);
		expect(r.terms).toHaveLength(1);
		expect(r.terms[0].field).toBe("nom");
		expect(r.terms[0].operator).toBe("like");
		expect(r.terms[0].value).toBe("ma prairie");
	});

	it("parse plusieurs filtres avec AND", () => {
		const r = parseFilter('nom:"ma" statut:"À appeler"');
		expect(r.error).toBeNull();
		expect(r.sql).toBe("p.nom LIKE ? AND s.nom = ?");
		expect(r.params).toEqual(["%ma%", "À appeler"]);
		expect(r.terms).toHaveLength(2);
	});

	it("parse prix:min:X et prix:max:X", () => {
		const r = parseFilter("prix:min:250 prix:max:1000");
		expect(r.error).toBeNull();
		expect(r.sql).toBe("p.prix_cents >= ? AND p.prix_cents <= ?");
		expect(r.params).toEqual([25000, 100000]);
	});

	it("parse caution:min avec virgule", () => {
		const r = parseFilter("caution:min:500,50");
		expect(r.error).toBeNull();
		expect(r.params).toEqual([50050]);
	});

	it("parse favori:oui comme booléen", () => {
		const r = parseFilter("favori:oui");
		expect(r.error).toBeNull();
		expect(r.sql).toBe("p.favori = ?");
		expect(r.params).toEqual([1]);
		expect(r.terms[0].operator).toBe("bool");
		expect(r.terms[0].value).toBe(1);
	});

	it("rejette un champ inconnu", () => {
		const r = parseFilter("champinconnu:valeur");
		expect(r.error).not.toBeNull();
		expect(r.error).toContain("Champ inconnu");
	});

	it("rejette un terme sans deux-points", () => {
		const r = parseFilter("justemot");
		expect(r.error).not.toBeNull();
		expect(r.error).toContain("Syntaxe attendue");
	});

	it("rejette un opérateur min/max sur un champ non numérique", () => {
		const r = parseFilter("nom:min:250");
		expect(r.error).not.toBeNull();
		expect(r.error).toContain("ne s'applique qu'à prix et caution");
	});

	it("gère les guillemets pour les valeurs avec espaces", () => {
		const r = parseFilter('nom:"ma prairie" statut:"À appeler"');
		expect(r.error).toBeNull();
		expect(r.params).toEqual(["%ma prairie%", "À appeler"]);
	});

	it("FILTER_FIELD_NAMES contient les champs attendus", () => {
		expect(FILTER_FIELD_NAMES).toContain("nom");
		expect(FILTER_FIELD_NAMES).toContain("statut");
		expect(FILTER_FIELD_NAMES).toContain("prix");
		expect(FILTER_FIELD_NAMES).toContain("favori");
		expect(FILTER_FIELD_NAMES.length).toBeGreaterThan(0);
	});
});