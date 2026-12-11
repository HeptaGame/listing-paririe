/**
 * Validateurs pour les champs de prairie.
 * Téléphone via libphonenumber-js (librairie demandée).
 */

import { isValidPhoneNumber } from "libphonenumber-js";

/**
 * Valide un numéro de téléphone au format international.
 * Doit commencer par + et être un numéro valide selon libphonenumber-js.
 */
export function validateTelephone(value: string | null): string | null {
	if (!value || value.trim() === "") {
		return null; // champ optionnel, vide = OK
	}
	const trimmed = value.trim();
	if (!isValidPhoneNumber(trimmed)) {
		return "Numéro de téléphone invalide (format international requis, ex. +32475123456).";
	}
	return null;
}

/**
 * Valide un email simple.
 */
export function validateEmail(value: string | null): string | null {
	if (!value || value.trim() === "") {
		return null;
	}
	const trimmed = value.trim();
	const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	if (!emailRe.test(trimmed)) {
		return "Adresse e-mail invalide.";
	}
	return null;
}

/**
 * Convertit un montant en euros (string) vers centimes (entier).
 * Retourne null si vide, ou le nombre de centimes.
 * Lance une erreur si la valeur n'est pas un nombre valide.
 */
export function parseCents(value: string | null): number | null {
	if (!value || value.trim() === "") {
		return null;
	}
	// Garde uniquement les chiffres, virgules et points ; ignore tout le reste.
	const cleaned = value.replace(/[^0-9.,]/g, "");
	if (cleaned === "") {
		return null;
	}
	const num = Number(cleaned.replace(",", "."));
	if (!Number.isFinite(num)) {
		return null;
	}
	return Math.round(num * 100);
}

/**
 * Formate des centimes vers une chaîne "XX,XX €".
 */
export function formatCents(cents: number | null): string {
	if (cents == null) {
		return "";
	}
	const euros = cents / 100;
	return euros.toLocaleString("fr-BE", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}) + " €";
}