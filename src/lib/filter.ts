/**
 * Parseur de filtres syntaxe `champ:valeur`.
 */

export interface FilterTerm {
	field: string;
	operator: "eq" | "like" | "min" | "max" | "bool";
	value: string | number | boolean;
}

export interface FilterResult {
	terms: FilterTerm[];
	sql: string;
	params: any[];
	error: string | null;
}

const NUMERIC_FIELDS = new Set(["prix", "caution"]);
const BOOL_FIELDS = new Set(["favori", "cours_eau", "foret_proximite", "batiment"]);
const EXACT_FIELDS = new Set(["statut", "province"]);

const FIELD_TO_COLUMN: Record<string, string> = {
	nom: "p.nom",
	proprietaire: "p.proprietaire",
	localite: "p.localite",
	adresse: "p.adresse",
	superficie: "p.superficie",
	email: "p.email",
	description: "p.description",
	telephone: "p.telephone",
	province: "p.province",
	statut: "s.nom",
	favori: "p.favori",
	cours_eau: "p.cours_eau",
	foret_proximite: "p.foret_proximite",
	batiment: "p.batiment",
	prix: "p.prix_cents",
	caution: "p.caution_cents",
	dernier_contact: "p.dernier_contact",
	derniere_visite: "p.derniere_visite",
};

export const FILTER_FIELD_NAMES = [
	"nom", "proprietaire", "localite", "adresse", "superficie", "email",
	"description", "telephone", "province", "statut", "favori", "cours_eau",
	"foret_proximite", "batiment", "prix", "caution", "dernier_contact",
	"derniere_visite",
];

export const FILTER_KNOWN_VALUES: Record<string, string[]> = {
	statut: ["À appeler", "Non disponible", "Disponible en 2027", "Disponible en 2028", "Déjà été"],
	favori: ["0", "1", "oui", "non"],
	cours_eau: ["0", "1", "oui", "non"],
	foret_proximite: ["0", "1", "oui", "non"],
	batiment: ["0", "1", "oui", "non"],
};

function normalizeBool(value: string): number | null {
	const v = value.trim().toLowerCase();
	if (v === "1" || v === "oui" || v === "true" || v === "yes") return 1;
	if (v === "0" || v === "non" || v === "false" || v === "no") return 0;
	return null;
}

/**
 * Parse un terme `champ:valeur` ou `champ:operateur:valeur`.
 */
function parseTerm(raw: string): FilterTerm | { error: string } {
	raw = raw.trim();
	if (!raw) {
		return { error: "Terme vide." };
	}

	// Détecter `champ:operateur:valeur` (prix:min:250)
	const parts = raw.split(":");
	if (parts.length === 3) {
		const [field, operateur, valeur] = parts;
		if (!FIELD_TO_COLUMN[field]) {
			return { error: `Champ inconnu : ${field}` };
		}
		if (operateur === "min" || operateur === "max") {
			if (!NUMERIC_FIELDS.has(field)) {
				return { error: `L'opérateur ${operateur} ne s'applique qu'à prix et caution.` };
			}
			const num = parseFloat(valeur.replace(",", "."));
			if (!Number.isFinite(num)) {
				return { error: `Valeur numérique invalide : ${valeur}` };
			}
			return {
				field,
				operator: operateur === "min" ? "min" : "max",
				value: Math.round(num * 100),
			};
		}
		return { error: `Syntaxe invalide : ${raw}` };
	}

	// Détecter `champ:valeur` (2 parties ou plus si la valeur contient des ':')
	const colonIndex = raw.indexOf(":");
	if (colonIndex === -1) {
		return { error: `Syntaxe attendue : champ:valeur (reçu : ${raw})` };
	}

	const field = raw.slice(0, colonIndex).trim();
	let valeur = raw.slice(colonIndex + 1).trim();

	// Supprimer les guillemets doubles entourant la valeur
	if (valeur.startsWith('"') && valeur.endsWith('"') && valeur.length >= 2) {
		valeur = valeur.slice(1, -1);
	}

	if (!FIELD_TO_COLUMN[field]) {
		return { error: `Champ inconnu : ${field}` };
	}

	if (BOOL_FIELDS.has(field)) {
		const b = normalizeBool(valeur);
		if (b === null) {
			return { error: `Valeur booléenne invalide pour ${field} : ${valeur}` };
		}
		return { field, operator: "bool", value: b };
	}

	if (NUMERIC_FIELDS.has(field)) {
		const num = parseFloat(valeur.replace(",", "."));
		if (!Number.isFinite(num)) {
			return { error: `Valeur numérique invalide pour ${field} : ${valeur}` };
		}
		return { field, operator: "eq", value: Math.round(num * 100) };
	}

	if (EXACT_FIELDS.has(field)) {
		return { field, operator: "eq", value: valeur };
	}

	// Texte : LIKE
	return { field, operator: "like", value: valeur };
}

/**
 * Parse une chaîne de filtres complète (termes séparés par des espaces).
 * Les espaces à l'intérieur de guillemets doubles sont préservés.
 */
export function parseFilter(input: string): FilterResult {
	if (!input || input.trim() === "") {
		return { terms: [], sql: "1=1", params: [], error: null };
	}

	const tokens: string[] = [];
	let current = "";
	let inQuotes = false;
	for (const ch of input) {
		if (ch === '"') {
			inQuotes = !inQuotes;
			current += ch;
		} else if (ch === " " && !inQuotes) {
			if (current.trim()) {
				tokens.push(current.trim());
			}
			current = "";
		} else {
			current += ch;
		}
	}
	if (current.trim()) {
		tokens.push(current.trim());
	}

	const terms: FilterTerm[] = [];
	const conditions: string[] = [];
	const params: any[] = [];

	for (const token of tokens) {
		const parsed = parseTerm(token);
		if ("error" in parsed) {
			return { terms, sql: "", params: [], error: parsed.error };
		}
		const { field, operator, value } = parsed;
		const column = FIELD_TO_COLUMN[field];

		let condition: string;
		switch (operator) {
			case "like":
				condition = `${column} LIKE ?`;
				params.push(`%${value}%`);
				break;
			case "eq":
				condition = `${column} = ?`;
				params.push(value);
				break;
			case "min":
				condition = `${column} >= ?`;
				params.push(value);
				break;
			case "max":
				condition = `${column} <= ?`;
				params.push(value);
				break;
			case "bool":
				condition = `${column} = ?`;
				params.push(value as number);
				break;
		}
		conditions.push(condition);
		terms.push({ field, operator, value });
	}

	return {
		terms,
		sql: conditions.join(" AND "),
		params,
		error: null,
	};
}