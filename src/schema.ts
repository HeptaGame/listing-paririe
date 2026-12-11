export type UserRole = "admin" | "editeur" | "lecteur";

export interface User {
	id: number;
	username: string;
	role: UserRole;
}

export interface Prairie {
	id: number;
	favori: number;
	cours_eau: number;
	foret_proximite: number;
	batiment: number;
	nom: string;
	proprietaire: string | null;
	localite: string | null;
	adresse: string | null;
	superficie: string | null;
	email: string | null;
	description: string | null;
	prix_cents: number | null;
	caution_cents: number | null;
	telephone: string | null;
	dernier_contact: string | null;
	derniere_visite: string | null;
	province: string | null;
	statut_id: number;
	statut_nom: string | null;
	attribution_user_id: number | null;
	attribution_username: string | null;
	created_at: string;
	updated_at: string;
	created_by: number | null;
	updated_by: number | null;
}

export interface Statut {
	id: number;
	nom: string;
	couleur: string | null;
	position: number;
}

export interface HistoriqueEntry {
	id: number;
	prairie_id: number;
	utilisateur_id: number | null;
	utilisateur_username: string | null;
	action: "create" | "update" | "delete";
	champ: string;
	valeur_avant: string | null;
	valeur_apres: string | null;
	created_at: string;
}

export interface ApiError {
	error: string;
}

export interface ApiOk<T = unknown> {
	ok: true;
	data?: T;
}

export interface LogAdminEntry {
	id: number;
	utilisateur_id: number | null;
	utilisateur_username: string | null;
	action: string;
	ressource_type: string | null;
	ressource_id: number | null;
	details: string | null;
	created_at: string;
}

export type Env = {
	DB: D1Database;
};