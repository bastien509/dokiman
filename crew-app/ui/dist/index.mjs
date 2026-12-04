import { activeLocale, useAppApi } from "@kirocrew/app-sdk";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Btn, Card, CardTitle, PageHeader } from "@kirocrew/app-sdk/ui";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
// src/api.ts
var API_BASE = "/apps/dokiman-desk/api";
var DeskError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.code = code;
	}
};
/** The backend's `{error, code}` from a refusal, whatever shape the host gives it in. */
function toDeskError(e) {
	const body = e?.body;
	if (typeof body === "string") try {
		const parsed = JSON.parse(body);
		return new DeskError(parsed.code ?? "ERROR", parsed.error ?? body.slice(0, 200));
	} catch {
		return new DeskError("ERROR", body.slice(0, 200));
	}
	return new DeskError("ERROR", e instanceof Error ? e.message : String(e));
}
function deskApi(api) {
	const post = async (path, body) => {
		try {
			return await api.request(`${API_BASE}${path}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body)
			});
		} catch (e) {
			throw toDeskError(e);
		}
	};
	const get = async (path) => {
		try {
			return await api.get(`${API_BASE}${path}`);
		} catch (e) {
			throw toDeskError(e);
		}
	};
	return {
		health: () => get("/health"),
		keys: () => get("/keys"),
		createKeystore: (passphrase) => post("/keystore/create", { passphrase }),
		unlock: (passphrase) => post("/keystore/unlock", { passphrase }),
		lock: () => post("/keystore/lock", {}),
		generateKey: (label, issuerId) => post("/keys", {
			label,
			issuerId,
			demo: true
		}),
		importKey: (label, issuerId, seedHex) => post("/keys/import", {
			label,
			issuerId,
			seedHex,
			demo: true
		}),
		sign: (keyId, card, body) => post("/records", {
			keyId,
			card,
			...body ? { body } : {}
		}),
		revoke: (keyId, recordId, reason) => post("/revocations", {
			keyId,
			recordId,
			reason
		}),
		outbox: () => get("/outbox"),
		flush: () => post("/outbox/flush", {})
	};
}
// src/i18n/en.json
var en_default = {
	"app.title": "Dokiman Desk",
	"app.subtitle": "Sign school and civil-registry records. The signing key stays on this machine.",
	"lang.label": "Language",
	"notice.demo": "DEMO, not a real document. Every key and record made here is for demonstration only.",
	"notice.keysLocal": "Private keys are stored encrypted on this computer. They are never sent to Dokiman.",
	"notice.unreviewed": "Translation not yet reviewed by a native speaker. English text shown below.",
	"health.cryptoMissing": "Signing is turned off: the Python 'cryptography' module is missing on this computer.",
	"health.hostGaps": "Kiro Crew features not available to this app:",
	"keystore.title": "Keystore",
	"keystore.create": "Create keystore",
	"keystore.unlock": "Unlock",
	"keystore.lock": "Lock",
	"keystore.passphrase": "Desk passphrase",
	"keystore.passphraseHint": "At least 12 characters. If it is lost, the keys cannot be recovered.",
	"keystore.locked": "Locked",
	"keystore.unlocked": "Unlocked (locks itself after 15 minutes without use)",
	"keystore.none": "No keystore yet on this computer.",
	"keys.title": "Signing keys",
	"keys.none": "No keys yet.",
	"keys.label": "Label (must contain DEMO)",
	"keys.issuerId": "Issuer ID in the registry",
	"keys.generate": "Generate a new DEMO key",
	"keys.import": "Import a DEMO key",
	"keys.seedHex": "Seed (64 hex characters)",
	"keys.registryNote": "A new key gives Valid only after the registry operator adds it to the issuer registry.",
	"sign.title": "Sign a record",
	"sign.key": "Signing key",
	"sign.type": "Record type",
	"sign.trust": "Trust level",
	"sign.recordId": "Record ID",
	"sign.issued": "Issue date",
	"sign.holderName": "Holder's full name (must contain DEMO)",
	"sign.holderBorn": "Holder's date of birth",
	"sign.title.field": "Diploma title",
	"sign.year": "Year",
	"sign.level": "Level",
	"sign.fromYear": "From year",
	"sign.toYear": "To year",
	"sign.place": "Place of birth",
	"sign.mother": "Mother's name (optional)",
	"sign.father": "Father's name (optional)",
	"sign.evidenceNote": "Evidence used (shown to every verifier)",
	"sign.evidenceFiles": "Evidence files (hashed on this computer, never uploaded)",
	"sign.evidenceDescription": "Short description of this file",
	"sign.submit": "Sign record",
	"sign.declaredNote": "DECLARED records are made by the holder in the wallet, not by an institution.",
	"type.DIPLOMA": "Diploma",
	"type.TRANSCRIPT": "Transcript",
	"type.BIRTH_CERTIFICATE": "Birth certificate",
	"trust.ISSUED": "ISSUED",
	"trust.RECONSTRUCTED": "RECONSTRUCTED",
	"trust.ISSUED.notice": "Issued by the institution from its own records.",
	"trust.RECONSTRUCTED.notice": "Rebuilt from surviving evidence and confirmed by the institution.",
	"result.title": "Signed record",
	"result.link": "Verification link",
	"result.copy": "Copy link",
	"result.download": "Download .dokiman.json",
	"result.qrAlt": "QR code with the verification link for record",
	"result.meaning": "A valid check means this record is unchanged, was signed by a key the registry lists for this issuer, and has not been revoked, as of the time shown. It does not mean the facts in it are true, or that any government, university or employer recognizes it.",
	"revoke.title": "Revoke a record",
	"revoke.reason": "Reason",
	"revoke.submit": "Sign and send revocation",
	"reason.SUPERSEDED": "Replaced by a newer record",
	"reason.ERROR": "Issued in error",
	"reason.FRAUD": "Fraud",
	"error.prefix": "Could not complete:",
	"outbox.title": "Revocations sent from this desk",
	"outbox.sent": "in the public registry",
	"outbox.queued": "waiting: the registry could not be reached; it will be sent again",
	"outbox.already": "already revoked",
	"outbox.rejected": "refused by the registry",
	"outbox.flush": "Send waiting revocations now"
};
// src/i18n/es.json
var es_default = {
	"app.title": {
		"text": "Dokiman Desk",
		"needsReview": true
	},
	"app.subtitle": {
		"text": "Firme registros escolares y del registro civil. La clave de firma se queda en esta computadora.",
		"needsReview": true
	},
	"lang.label": {
		"text": "Idioma",
		"needsReview": true
	},
	"notice.demo": {
		"text": "DEMO, no es un documento real. Todas las claves y registros creados aquí son solo para demostración.",
		"needsReview": true
	},
	"notice.keysLocal": {
		"text": "Las claves privadas se guardan cifradas en esta computadora. Nunca se envían a Dokiman.",
		"needsReview": true
	},
	"notice.unreviewed": {
		"text": "Traducción aún no revisada por un hablante nativo. Abajo se muestra el texto en inglés.",
		"needsReview": true
	},
	"health.cryptoMissing": {
		"text": "La firma está desactivada: falta el módulo de Python 'cryptography' en esta computadora.",
		"needsReview": true
	},
	"health.hostGaps": {
		"text": "Funciones de Kiro Crew no disponibles para esta app:",
		"needsReview": true
	},
	"keystore.title": {
		"text": "Almacén de claves",
		"needsReview": true
	},
	"keystore.create": {
		"text": "Crear almacén",
		"needsReview": true
	},
	"keystore.unlock": {
		"text": "Desbloquear",
		"needsReview": true
	},
	"keystore.lock": {
		"text": "Bloquear",
		"needsReview": true
	},
	"keystore.passphrase": {
		"text": "Frase secreta del escritorio",
		"needsReview": true
	},
	"keystore.passphraseHint": {
		"text": "Al menos 12 caracteres. Si se pierde, las claves no se pueden recuperar.",
		"needsReview": true
	},
	"keystore.locked": {
		"text": "Bloqueado",
		"needsReview": true
	},
	"keystore.unlocked": {
		"text": "Desbloqueado (se bloquea solo tras 15 minutos sin uso)",
		"needsReview": true
	},
	"keystore.none": {
		"text": "Todavía no hay almacén en esta computadora.",
		"needsReview": true
	},
	"keys.title": {
		"text": "Claves de firma",
		"needsReview": true
	},
	"keys.none": {
		"text": "Todavía no hay claves.",
		"needsReview": true
	},
	"keys.label": {
		"text": "Etiqueta (debe contener DEMO)",
		"needsReview": true
	},
	"keys.issuerId": {
		"text": "ID del emisor en el registro",
		"needsReview": true
	},
	"keys.generate": {
		"text": "Generar una nueva clave DEMO",
		"needsReview": true
	},
	"keys.import": {
		"text": "Importar una clave DEMO",
		"needsReview": true
	},
	"keys.seedHex": {
		"text": "Semilla (64 caracteres hexadecimales)",
		"needsReview": true
	},
	"keys.registryNote": {
		"text": "Una clave nueva da Válido solo después de que el operador la agregue al registro de emisores.",
		"needsReview": true
	},
	"sign.title": {
		"text": "Firmar un registro",
		"needsReview": true
	},
	"sign.key": {
		"text": "Clave de firma",
		"needsReview": true
	},
	"sign.type": {
		"text": "Tipo de registro",
		"needsReview": true
	},
	"sign.trust": {
		"text": "Nivel de confianza",
		"needsReview": true
	},
	"sign.recordId": {
		"text": "ID del registro",
		"needsReview": true
	},
	"sign.issued": {
		"text": "Fecha de emisión",
		"needsReview": true
	},
	"sign.holderName": {
		"text": "Nombre completo del titular (debe contener DEMO)",
		"needsReview": true
	},
	"sign.holderBorn": {
		"text": "Fecha de nacimiento del titular",
		"needsReview": true
	},
	"sign.title.field": {
		"text": "Título del diploma",
		"needsReview": true
	},
	"sign.year": {
		"text": "Año",
		"needsReview": true
	},
	"sign.level": {
		"text": "Nivel",
		"needsReview": true
	},
	"sign.fromYear": {
		"text": "Desde el año",
		"needsReview": true
	},
	"sign.toYear": {
		"text": "Hasta el año",
		"needsReview": true
	},
	"sign.place": {
		"text": "Lugar de nacimiento",
		"needsReview": true
	},
	"sign.mother": {
		"text": "Nombre de la madre (opcional)",
		"needsReview": true
	},
	"sign.father": {
		"text": "Nombre del padre (opcional)",
		"needsReview": true
	},
	"sign.evidenceNote": {
		"text": "Evidencia usada (la ve cada verificador)",
		"needsReview": true
	},
	"sign.evidenceFiles": {
		"text": "Archivos de evidencia (la huella se calcula en esta computadora, nunca se suben)",
		"needsReview": true
	},
	"sign.evidenceDescription": {
		"text": "Breve descripción de este archivo",
		"needsReview": true
	},
	"sign.submit": {
		"text": "Firmar registro",
		"needsReview": true
	},
	"sign.declaredNote": {
		"text": "Los registros DECLARED los crea el titular en su billetera, no una institución.",
		"needsReview": true
	},
	"type.DIPLOMA": {
		"text": "Diploma",
		"needsReview": true
	},
	"type.TRANSCRIPT": {
		"text": "Certificado de notas",
		"needsReview": true
	},
	"type.BIRTH_CERTIFICATE": {
		"text": "Acta de nacimiento",
		"needsReview": true
	},
	"trust.ISSUED": {
		"text": "ISSUED",
		"needsReview": true
	},
	"trust.RECONSTRUCTED": {
		"text": "RECONSTRUCTED",
		"needsReview": true
	},
	"trust.ISSUED.notice": {
		"text": "Emitido por la institución a partir de sus propios registros.",
		"needsReview": true
	},
	"trust.RECONSTRUCTED.notice": {
		"text": "Reconstruido a partir de evidencia conservada y confirmado por la institución.",
		"needsReview": true
	},
	"result.title": {
		"text": "Registro firmado",
		"needsReview": true
	},
	"result.link": {
		"text": "Enlace de verificación",
		"needsReview": true
	},
	"result.copy": {
		"text": "Copiar enlace",
		"needsReview": true
	},
	"result.download": {
		"text": "Descargar .dokiman.json",
		"needsReview": true
	},
	"result.qrAlt": {
		"text": "Código QR con el enlace de verificación del registro",
		"needsReview": true
	},
	"result.meaning": {
		"text": "Una verificaci?n v?lida significa que el registro no ha cambiado, que lo firm? una clave que el registro asigna a este emisor y que no ha sido revocado, a la hora indicada. No significa que los hechos que contiene sean ciertos, ni que un gobierno, universidad o empleador lo reconozca.",
		"needsReview": true
	},
	"revoke.title": {
		"text": "Revocar un registro",
		"needsReview": true
	},
	"revoke.reason": {
		"text": "Motivo",
		"needsReview": true
	},
	"revoke.submit": {
		"text": "Firmar y enviar la revocación",
		"needsReview": true
	},
	"reason.SUPERSEDED": {
		"text": "Reemplazado por un registro más reciente",
		"needsReview": true
	},
	"reason.ERROR": {
		"text": "Emitido por error",
		"needsReview": true
	},
	"reason.FRAUD": {
		"text": "Fraude",
		"needsReview": true
	},
	"error.prefix": {
		"text": "No se pudo completar:",
		"needsReview": true
	},
	"outbox.title": {
		"text": "Revocaciones enviadas desde este escritorio",
		"needsReview": true
	},
	"outbox.sent": {
		"text": "en el registro público",
		"needsReview": true
	},
	"outbox.queued": {
		"text": "en espera: no se pudo contactar el registro; se enviará de nuevo",
		"needsReview": true
	},
	"outbox.already": {
		"text": "ya revocado",
		"needsReview": true
	},
	"outbox.rejected": {
		"text": "rechazado por el registro",
		"needsReview": true
	},
	"outbox.flush": {
		"text": "Enviar ahora las revocaciones en espera",
		"needsReview": true
	}
};
// src/i18n/fr.json
var fr_default = {
	"app.title": {
		"text": "Dokiman Desk",
		"needsReview": true
	},
	"app.subtitle": {
		"text": "Signer des actes scolaires et d'état civil. La clé de signature reste sur cet ordinateur.",
		"needsReview": true
	},
	"lang.label": {
		"text": "Langue",
		"needsReview": true
	},
	"notice.demo": {
		"text": "DÉMO, pas un vrai document. Toutes les clés et tous les actes créés ici servent uniquement à la démonstration.",
		"needsReview": true
	},
	"notice.keysLocal": {
		"text": "Les clés privées sont enregistrées chiffrées sur cet ordinateur. Elles ne sont jamais envoyées à Dokiman.",
		"needsReview": true
	},
	"notice.unreviewed": {
		"text": "Traduction pas encore relue par un locuteur natif. Le texte anglais suit.",
		"needsReview": true
	},
	"health.cryptoMissing": {
		"text": "La signature est désactivée : le module Python « cryptography » est absent de cet ordinateur.",
		"needsReview": true
	},
	"health.hostGaps": {
		"text": "Fonctions de Kiro Crew non disponibles pour cette app :",
		"needsReview": true
	},
	"keystore.title": {
		"text": "Coffre à clés",
		"needsReview": true
	},
	"keystore.create": {
		"text": "Créer le coffre",
		"needsReview": true
	},
	"keystore.unlock": {
		"text": "Déverrouiller",
		"needsReview": true
	},
	"keystore.lock": {
		"text": "Verrouiller",
		"needsReview": true
	},
	"keystore.passphrase": {
		"text": "Phrase secrète du bureau",
		"needsReview": true
	},
	"keystore.passphraseHint": {
		"text": "Au moins 12 caractères. Si elle est perdue, les clés ne peuvent pas être récupérées.",
		"needsReview": true
	},
	"keystore.locked": {
		"text": "Verrouillé",
		"needsReview": true
	},
	"keystore.unlocked": {
		"text": "Déverrouillé (se verrouille seul après 15 minutes sans usage)",
		"needsReview": true
	},
	"keystore.none": {
		"text": "Pas encore de coffre sur cet ordinateur.",
		"needsReview": true
	},
	"keys.title": {
		"text": "Clés de signature",
		"needsReview": true
	},
	"keys.none": {
		"text": "Pas encore de clé.",
		"needsReview": true
	},
	"keys.label": {
		"text": "Libellé (doit contenir DEMO)",
		"needsReview": true
	},
	"keys.issuerId": {
		"text": "Identifiant de l'émetteur dans le registre",
		"needsReview": true
	},
	"keys.generate": {
		"text": "Générer une nouvelle clé DEMO",
		"needsReview": true
	},
	"keys.import": {
		"text": "Importer une clé DEMO",
		"needsReview": true
	},
	"keys.seedHex": {
		"text": "Graine (64 caractères hexadécimaux)",
		"needsReview": true
	},
	"keys.registryNote": {
		"text": "Une nouvelle clé ne donne Valide qu'après son ajout au registre des émetteurs par l'opérateur.",
		"needsReview": true
	},
	"sign.title": {
		"text": "Signer un acte",
		"needsReview": true
	},
	"sign.key": {
		"text": "Clé de signature",
		"needsReview": true
	},
	"sign.type": {
		"text": "Type d'acte",
		"needsReview": true
	},
	"sign.trust": {
		"text": "Niveau de confiance",
		"needsReview": true
	},
	"sign.recordId": {
		"text": "Identifiant de l'acte",
		"needsReview": true
	},
	"sign.issued": {
		"text": "Date d'émission",
		"needsReview": true
	},
	"sign.holderName": {
		"text": "Nom complet du titulaire (doit contenir DEMO)",
		"needsReview": true
	},
	"sign.holderBorn": {
		"text": "Date de naissance du titulaire",
		"needsReview": true
	},
	"sign.title.field": {
		"text": "Intitulé du diplôme",
		"needsReview": true
	},
	"sign.year": {
		"text": "Année",
		"needsReview": true
	},
	"sign.level": {
		"text": "Niveau",
		"needsReview": true
	},
	"sign.fromYear": {
		"text": "De l'année",
		"needsReview": true
	},
	"sign.toYear": {
		"text": "À l'année",
		"needsReview": true
	},
	"sign.place": {
		"text": "Lieu de naissance",
		"needsReview": true
	},
	"sign.mother": {
		"text": "Nom de la mère (facultatif)",
		"needsReview": true
	},
	"sign.father": {
		"text": "Nom du père (facultatif)",
		"needsReview": true
	},
	"sign.evidenceNote": {
		"text": "Preuves utilisées (visibles par chaque vérificateur)",
		"needsReview": true
	},
	"sign.evidenceFiles": {
		"text": "Fichiers de preuve (empreinte calculée sur cet ordinateur, jamais envoyés)",
		"needsReview": true
	},
	"sign.evidenceDescription": {
		"text": "Brève description de ce fichier",
		"needsReview": true
	},
	"sign.submit": {
		"text": "Signer l'acte",
		"needsReview": true
	},
	"sign.declaredNote": {
		"text": "Les actes DECLARED sont créés par le titulaire dans son portefeuille, pas par une institution.",
		"needsReview": true
	},
	"type.DIPLOMA": {
		"text": "Diplôme",
		"needsReview": true
	},
	"type.TRANSCRIPT": {
		"text": "Relevé de notes",
		"needsReview": true
	},
	"type.BIRTH_CERTIFICATE": {
		"text": "Acte de naissance",
		"needsReview": true
	},
	"trust.ISSUED": {
		"text": "ISSUED",
		"needsReview": true
	},
	"trust.RECONSTRUCTED": {
		"text": "RECONSTRUCTED",
		"needsReview": true
	},
	"trust.ISSUED.notice": {
		"text": "Émis par l'institution à partir de ses propres registres.",
		"needsReview": true
	},
	"trust.RECONSTRUCTED.notice": {
		"text": "Reconstitué à partir de preuves conservées et confirmé par l'institution.",
		"needsReview": true
	},
	"result.title": {
		"text": "Acte signé",
		"needsReview": true
	},
	"result.link": {
		"text": "Lien de vérification",
		"needsReview": true
	},
	"result.copy": {
		"text": "Copier le lien",
		"needsReview": true
	},
	"result.download": {
		"text": "Télécharger .dokiman.json",
		"needsReview": true
	},
	"result.qrAlt": {
		"text": "Code QR avec le lien de vérification de l'acte",
		"needsReview": true
	},
	"result.meaning": {
		"text": "Une v?rification valide signifie que l'acte n'a pas chang?, qu'il a ?t? sign? par une cl? que le registre attribue ? cet ?metteur et qu'il n'a pas ?t? r?voqu?, ? l'heure indiqu?e. Cela ne veut pas dire que les faits qu'il contient sont vrais, ni qu'un gouvernement, une universit? ou un employeur le reconna?t.",
		"needsReview": true
	},
	"revoke.title": {
		"text": "Révoquer un acte",
		"needsReview": true
	},
	"revoke.reason": {
		"text": "Motif",
		"needsReview": true
	},
	"revoke.submit": {
		"text": "Signer et envoyer la révocation",
		"needsReview": true
	},
	"reason.SUPERSEDED": {
		"text": "Remplacé par un acte plus récent",
		"needsReview": true
	},
	"reason.ERROR": {
		"text": "Émis par erreur",
		"needsReview": true
	},
	"reason.FRAUD": {
		"text": "Fraude",
		"needsReview": true
	},
	"error.prefix": {
		"text": "Impossible de terminer :",
		"needsReview": true
	},
	"outbox.title": {
		"text": "Révocations envoyées depuis ce bureau",
		"needsReview": true
	},
	"outbox.sent": {
		"text": "dans le registre public",
		"needsReview": true
	},
	"outbox.queued": {
		"text": "en attente : registre injoignable ; nouvel envoi prévu",
		"needsReview": true
	},
	"outbox.already": {
		"text": "déjà révoqué",
		"needsReview": true
	},
	"outbox.rejected": {
		"text": "refusé par le registre",
		"needsReview": true
	},
	"outbox.flush": {
		"text": "Envoyer maintenant les révocations en attente",
		"needsReview": true
	}
};
// src/i18n/ht.json
var ht_default = {
	"app.title": {
		"text": "Dokiman Desk",
		"needsReview": true
	},
	"app.subtitle": {
		"text": "Siyen dosye lekòl ak dosye eta sivil. Kle siyati a rete sou òdinatè sa a.",
		"needsReview": true
	},
	"lang.label": {
		"text": "Lang",
		"needsReview": true
	},
	"notice.demo": {
		"text": "DEMO, se pa yon vrè dokiman. Tout kle ak dosye ki fèt isit la se pou demonstrasyon sèlman.",
		"needsReview": true
	},
	"notice.keysLocal": {
		"text": "Kle prive yo anrejistre an kachèt sou òdinatè sa a. Yo pa janm voye bay Dokiman.",
		"needsReview": true
	},
	"notice.unreviewed": {
		"text": "Yon moun ki pale lang lan poko verifye tradiksyon sa a. Tèks angle a anba a.",
		"needsReview": true
	},
	"health.cryptoMissing": {
		"text": "Siyati fèmen: modil Python 'cryptography' a pa sou òdinatè sa a.",
		"needsReview": true
	},
	"health.hostGaps": {
		"text": "Fonksyon Kiro Crew ki pa disponib pou app sa a:",
		"needsReview": true
	},
	"keystore.title": {
		"text": "Bwat kle",
		"needsReview": true
	},
	"keystore.create": {
		"text": "Kreye bwat kle a",
		"needsReview": true
	},
	"keystore.unlock": {
		"text": "Louvri",
		"needsReview": true
	},
	"keystore.lock": {
		"text": "Fèmen",
		"needsReview": true
	},
	"keystore.passphrase": {
		"text": "Fraz sekrè biwo a",
		"needsReview": true
	},
	"keystore.passphraseHint": {
		"text": "Omwen 12 karaktè. Si ou pèdi l, pa gen mwayen pou jwenn kle yo ankò.",
		"needsReview": true
	},
	"keystore.locked": {
		"text": "Fèmen",
		"needsReview": true
	},
	"keystore.unlocked": {
		"text": "Louvri (l ap fèmen poukont li apre 15 minit san itilize)",
		"needsReview": true
	},
	"keystore.none": {
		"text": "Poko gen bwat kle sou òdinatè sa a.",
		"needsReview": true
	},
	"keys.title": {
		"text": "Kle siyati",
		"needsReview": true
	},
	"keys.none": {
		"text": "Poko gen kle.",
		"needsReview": true
	},
	"keys.label": {
		"text": "Non kle a (fòk li gen DEMO ladan l)",
		"needsReview": true
	},
	"keys.issuerId": {
		"text": "ID enstitisyon an nan rejis la",
		"needsReview": true
	},
	"keys.generate": {
		"text": "Kreye yon nouvo kle DEMO",
		"needsReview": true
	},
	"keys.import": {
		"text": "Enpòte yon kle DEMO",
		"needsReview": true
	},
	"keys.seedHex": {
		"text": "Semans (64 karaktè hex)",
		"needsReview": true
	},
	"keys.registryNote": {
		"text": "Yon nouvo kle ap bay Valab sèlman apre operatè rejis la mete l nan rejis enstitisyon yo.",
		"needsReview": true
	},
	"sign.title": {
		"text": "Siyen yon dosye",
		"needsReview": true
	},
	"sign.key": {
		"text": "Kle siyati",
		"needsReview": true
	},
	"sign.type": {
		"text": "Kalite dosye",
		"needsReview": true
	},
	"sign.trust": {
		"text": "Nivo konfyans",
		"needsReview": true
	},
	"sign.recordId": {
		"text": "ID dosye a",
		"needsReview": true
	},
	"sign.issued": {
		"text": "Dat li bay",
		"needsReview": true
	},
	"sign.holderName": {
		"text": "Non konpl? moun nan (f?k li gen DEMO ladan l)",
		"needsReview": true
	},
	"sign.holderBorn": {
		"text": "Dat nesans moun nan",
		"needsReview": true
	},
	"sign.title.field": {
		"text": "Tit diplòm nan",
		"needsReview": true
	},
	"sign.year": {
		"text": "Ane",
		"needsReview": true
	},
	"sign.level": {
		"text": "Nivo",
		"needsReview": true
	},
	"sign.fromYear": {
		"text": "Depi ane",
		"needsReview": true
	},
	"sign.toYear": {
		"text": "Jis ane",
		"needsReview": true
	},
	"sign.place": {
		"text": "Kote li fèt",
		"needsReview": true
	},
	"sign.mother": {
		"text": "Non manman (si ou vle)",
		"needsReview": true
	},
	"sign.father": {
		"text": "Non papa (si ou vle)",
		"needsReview": true
	},
	"sign.evidenceNote": {
		"text": "Prèv yo itilize (tout moun k ap verifye ap wè sa)",
		"needsReview": true
	},
	"sign.evidenceFiles": {
		"text": "Fichye prèv (yo kalkile anprent yo sou òdinatè sa a, yo pa janm voye yo)",
		"needsReview": true
	},
	"sign.evidenceDescription": {
		"text": "Ti deskripsyon fichye sa a",
		"needsReview": true
	},
	"sign.submit": {
		"text": "Siyen dosye a",
		"needsReview": true
	},
	"sign.declaredNote": {
		"text": "Se moun nan ki fè dosye DECLARED nan bous li, se pa yon enstitisyon.",
		"needsReview": true
	},
	"type.DIPLOMA": {
		"text": "Diplòm",
		"needsReview": true
	},
	"type.TRANSCRIPT": {
		"text": "Relve nòt",
		"needsReview": true
	},
	"type.BIRTH_CERTIFICATE": {
		"text": "Batistè",
		"needsReview": true
	},
	"trust.ISSUED": {
		"text": "ISSUED",
		"needsReview": true
	},
	"trust.RECONSTRUCTED": {
		"text": "RECONSTRUCTED",
		"needsReview": true
	},
	"trust.ISSUED.notice": {
		"text": "Enstitisyon an bay li apati pwòp dosye pa l.",
		"needsReview": true
	},
	"trust.RECONSTRUCTED.notice": {
		"text": "Yo rebati l ak prèv ki te rete, epi enstitisyon an konfime l.",
		"needsReview": true
	},
	"result.title": {
		"text": "Dosye siyen",
		"needsReview": true
	},
	"result.link": {
		"text": "Lyen verifikasyon",
		"needsReview": true
	},
	"result.copy": {
		"text": "Kopye lyen an",
		"needsReview": true
	},
	"result.download": {
		"text": "Telechaje .dokiman.json",
		"needsReview": true
	},
	"result.qrAlt": {
		"text": "Kòd QR ak lyen verifikasyon pou dosye",
		"needsReview": true
	},
	"result.meaning": {
		"text": "Yon verifikasyon valab vle di dosye a pa chanje, se yon kle rejis la konnen pou enstitisyon sa a ki siyen l, epi li pa anile, jiska l? ki make a. Sa pa vle di sa ki ekri ladan l vre, ni okenn gouv?nman, iniv?site oswa patwon rekon?t li.",
		"needsReview": true
	},
	"revoke.title": {
		"text": "Anile yon dosye",
		"needsReview": true
	},
	"revoke.reason": {
		"text": "Rezon",
		"needsReview": true
	},
	"revoke.submit": {
		"text": "Siyen epi voye anilasyon an",
		"needsReview": true
	},
	"reason.SUPERSEDED": {
		"text": "Yon dosye ki pi nouvo ranplase l",
		"needsReview": true
	},
	"reason.ERROR": {
		"text": "Yo te bay li pa erè",
		"needsReview": true
	},
	"reason.FRAUD": {
		"text": "Fwod",
		"needsReview": true
	},
	"error.prefix": {
		"text": "Pa t kapab fini:",
		"needsReview": true
	},
	"outbox.title": {
		"text": "Anilasyon biwo sa a voye",
		"needsReview": true
	},
	"outbox.sent": {
		"text": "nan rejis piblik la",
		"needsReview": true
	},
	"outbox.queued": {
		"text": "ap tann: pa t ka jwenn rejis la; l ap voye ankò",
		"needsReview": true
	},
	"outbox.already": {
		"text": "te deja anile",
		"needsReview": true
	},
	"outbox.rejected": {
		"text": "rejis la refize l",
		"needsReview": true
	},
	"outbox.flush": {
		"text": "Voye anilasyon k ap tann yo kounye a",
		"needsReview": true
	}
};
// src/i18n.ts
/**
* Four catalogs with the same keys (checked by crew-app/tests/test_i18n.py).
* English is the source; the others are `{ text, needsReview }` until the founder
* reviews them. Kiro Crew has no Kreyòl locale, so the page has its own switcher and
* starts from the host locale when it is one of ours.
*/
var LANGS = [
	"en",
	"ht",
	"fr",
	"es"
];
var CATALOGS = {
	ht: ht_default,
	fr: fr_default,
	es: es_default
};
var LANG_NAMES = {
	en: "English",
	ht: "Kreyòl",
	fr: "Français",
	es: "Español"
};
function initialLang() {
	let host = "en";
	try {
		host = activeLocale().slice(0, 2).toLowerCase();
	} catch {}
	return LANGS.includes(host) ? host : "en";
}
function message(lang, key) {
	const english = en_default[key];
	if (lang === "en") return {
		text: english,
		needsReview: false,
		english
	};
	const m = CATALOGS[lang][key];
	return m ? {
		text: m.text,
		needsReview: m.needsReview,
		english
	} : {
		text: english,
		needsReview: false,
		english
	};
}
var translator = (lang) => (key) => message(lang, key).text;
// node_modules/qrcode-generator/dist/qrcode.mjs
/**
* qrcode
* @param typeNumber 1 to 40
* @param errorCorrectionLevel 'L','M','Q','H'
*/
var qrcode = function(typeNumber, errorCorrectionLevel) {
	const PAD0 = 236;
	const PAD1 = 17;
	let _typeNumber = typeNumber;
	const _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
	let _modules = null;
	let _moduleCount = 0;
	let _dataCache = null;
	const _dataList = [];
	const _this = {};
	const makeImpl = function(test, maskPattern) {
		_moduleCount = _typeNumber * 4 + 17;
		_modules = function(moduleCount) {
			const modules = new Array(moduleCount);
			for (let row = 0; row < moduleCount; row += 1) {
				modules[row] = new Array(moduleCount);
				for (let col = 0; col < moduleCount; col += 1) modules[row][col] = null;
			}
			return modules;
		}(_moduleCount);
		setupPositionProbePattern(0, 0);
		setupPositionProbePattern(_moduleCount - 7, 0);
		setupPositionProbePattern(0, _moduleCount - 7);
		setupPositionAdjustPattern();
		setupTimingPattern();
		setupTypeInfo(test, maskPattern);
		if (_typeNumber >= 7) setupTypeNumber(test);
		if (_dataCache == null) _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
		mapData(_dataCache, maskPattern);
	};
	const setupPositionProbePattern = function(row, col) {
		for (let r = -1; r <= 7; r += 1) {
			if (row + r <= -1 || _moduleCount <= row + r) continue;
			for (let c = -1; c <= 7; c += 1) {
				if (col + c <= -1 || _moduleCount <= col + c) continue;
				if (0 <= r && r <= 6 && (c == 0 || c == 6) || 0 <= c && c <= 6 && (r == 0 || r == 6) || 2 <= r && r <= 4 && 2 <= c && c <= 4) _modules[row + r][col + c] = true;
				else _modules[row + r][col + c] = false;
			}
		}
	};
	const getBestMaskPattern = function() {
		let minLostPoint = 0;
		let pattern = 0;
		for (let i = 0; i < 8; i += 1) {
			makeImpl(true, i);
			const lostPoint = QRUtil.getLostPoint(_this);
			if (i == 0 || minLostPoint > lostPoint) {
				minLostPoint = lostPoint;
				pattern = i;
			}
		}
		return pattern;
	};
	const setupTimingPattern = function() {
		for (let r = 8; r < _moduleCount - 8; r += 1) {
			if (_modules[r][6] != null) continue;
			_modules[r][6] = r % 2 == 0;
		}
		for (let c = 8; c < _moduleCount - 8; c += 1) {
			if (_modules[6][c] != null) continue;
			_modules[6][c] = c % 2 == 0;
		}
	};
	const setupPositionAdjustPattern = function() {
		const pos = QRUtil.getPatternPosition(_typeNumber);
		for (let i = 0; i < pos.length; i += 1) for (let j = 0; j < pos.length; j += 1) {
			const row = pos[i];
			const col = pos[j];
			if (_modules[row][col] != null) continue;
			for (let r = -2; r <= 2; r += 1) for (let c = -2; c <= 2; c += 1) if (r == -2 || r == 2 || c == -2 || c == 2 || r == 0 && c == 0) _modules[row + r][col + c] = true;
			else _modules[row + r][col + c] = false;
		}
	};
	const setupTypeNumber = function(test) {
		const bits = QRUtil.getBCHTypeNumber(_typeNumber);
		for (let i = 0; i < 18; i += 1) {
			const mod = !test && (bits >> i & 1) == 1;
			_modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
		}
		for (let i = 0; i < 18; i += 1) {
			const mod = !test && (bits >> i & 1) == 1;
			_modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
		}
	};
	const setupTypeInfo = function(test, maskPattern) {
		const data = _errorCorrectionLevel << 3 | maskPattern;
		const bits = QRUtil.getBCHTypeInfo(data);
		for (let i = 0; i < 15; i += 1) {
			const mod = !test && (bits >> i & 1) == 1;
			if (i < 6) _modules[i][8] = mod;
			else if (i < 8) _modules[i + 1][8] = mod;
			else _modules[_moduleCount - 15 + i][8] = mod;
		}
		for (let i = 0; i < 15; i += 1) {
			const mod = !test && (bits >> i & 1) == 1;
			if (i < 8) _modules[8][_moduleCount - i - 1] = mod;
			else if (i < 9) _modules[8][15 - i - 1 + 1] = mod;
			else _modules[8][15 - i - 1] = mod;
		}
		_modules[_moduleCount - 8][8] = !test;
	};
	const mapData = function(data, maskPattern) {
		let inc = -1;
		let row = _moduleCount - 1;
		let bitIndex = 7;
		let byteIndex = 0;
		const maskFunc = QRUtil.getMaskFunction(maskPattern);
		for (let col = _moduleCount - 1; col > 0; col -= 2) {
			if (col == 6) col -= 1;
			while (true) {
				for (let c = 0; c < 2; c += 1) if (_modules[row][col - c] == null) {
					let dark = false;
					if (byteIndex < data.length) dark = (data[byteIndex] >>> bitIndex & 1) == 1;
					if (maskFunc(row, col - c)) dark = !dark;
					_modules[row][col - c] = dark;
					bitIndex -= 1;
					if (bitIndex == -1) {
						byteIndex += 1;
						bitIndex = 7;
					}
				}
				row += inc;
				if (row < 0 || _moduleCount <= row) {
					row -= inc;
					inc = -inc;
					break;
				}
			}
		}
	};
	const createBytes = function(buffer, rsBlocks) {
		let offset = 0;
		let maxDcCount = 0;
		let maxEcCount = 0;
		const dcdata = new Array(rsBlocks.length);
		const ecdata = new Array(rsBlocks.length);
		for (let r = 0; r < rsBlocks.length; r += 1) {
			const dcCount = rsBlocks[r].dataCount;
			const ecCount = rsBlocks[r].totalCount - dcCount;
			maxDcCount = Math.max(maxDcCount, dcCount);
			maxEcCount = Math.max(maxEcCount, ecCount);
			dcdata[r] = new Array(dcCount);
			for (let i = 0; i < dcdata[r].length; i += 1) dcdata[r][i] = 255 & buffer.getBuffer()[i + offset];
			offset += dcCount;
			const rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
			const modPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1).mod(rsPoly);
			ecdata[r] = new Array(rsPoly.getLength() - 1);
			for (let i = 0; i < ecdata[r].length; i += 1) {
				const modIndex = i + modPoly.getLength() - ecdata[r].length;
				ecdata[r][i] = modIndex >= 0 ? modPoly.getAt(modIndex) : 0;
			}
		}
		let totalCodeCount = 0;
		for (let i = 0; i < rsBlocks.length; i += 1) totalCodeCount += rsBlocks[i].totalCount;
		const data = new Array(totalCodeCount);
		let index = 0;
		for (let i = 0; i < maxDcCount; i += 1) for (let r = 0; r < rsBlocks.length; r += 1) if (i < dcdata[r].length) {
			data[index] = dcdata[r][i];
			index += 1;
		}
		for (let i = 0; i < maxEcCount; i += 1) for (let r = 0; r < rsBlocks.length; r += 1) if (i < ecdata[r].length) {
			data[index] = ecdata[r][i];
			index += 1;
		}
		return data;
	};
	const createData = function(typeNumber, errorCorrectionLevel, dataList) {
		const rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);
		const buffer = qrBitBuffer();
		for (let i = 0; i < dataList.length; i += 1) {
			const data = dataList[i];
			buffer.put(data.getMode(), 4);
			buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber));
			data.write(buffer);
		}
		let totalDataCount = 0;
		for (let i = 0; i < rsBlocks.length; i += 1) totalDataCount += rsBlocks[i].dataCount;
		if (buffer.getLengthInBits() > totalDataCount * 8) throw "code length overflow. (" + buffer.getLengthInBits() + ">" + totalDataCount * 8 + ")";
		if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) buffer.put(0, 4);
		while (buffer.getLengthInBits() % 8 != 0) buffer.putBit(false);
		while (true) {
			if (buffer.getLengthInBits() >= totalDataCount * 8) break;
			buffer.put(PAD0, 8);
			if (buffer.getLengthInBits() >= totalDataCount * 8) break;
			buffer.put(PAD1, 8);
		}
		return createBytes(buffer, rsBlocks);
	};
	_this.addData = function(data, mode) {
		mode = mode || "Byte";
		let newData = null;
		switch (mode) {
			case "Numeric":
				newData = qrNumber(data);
				break;
			case "Alphanumeric":
				newData = qrAlphaNum(data);
				break;
			case "Byte":
				newData = qr8BitByte(data);
				break;
			case "Kanji":
				newData = qrKanji(data);
				break;
			default: throw "mode:" + mode;
		}
		_dataList.push(newData);
		_dataCache = null;
	};
	_this.isDark = function(row, col) {
		if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) throw row + "," + col;
		return _modules[row][col];
	};
	_this.getModuleCount = function() {
		return _moduleCount;
	};
	_this.make = function() {
		if (_typeNumber < 1) {
			let typeNumber = 1;
			for (; typeNumber < 40; typeNumber++) {
				const rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
				const buffer = qrBitBuffer();
				for (let i = 0; i < _dataList.length; i++) {
					const data = _dataList[i];
					buffer.put(data.getMode(), 4);
					buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber));
					data.write(buffer);
				}
				let totalDataCount = 0;
				for (let i = 0; i < rsBlocks.length; i++) totalDataCount += rsBlocks[i].dataCount;
				if (buffer.getLengthInBits() <= totalDataCount * 8) break;
			}
			_typeNumber = typeNumber;
		}
		makeImpl(false, getBestMaskPattern());
	};
	_this.createTableTag = function(cellSize, margin) {
		cellSize = cellSize || 2;
		margin = typeof margin == "undefined" ? cellSize * 4 : margin;
		let qrHtml = "";
		qrHtml += "<table style=\"";
		qrHtml += " border-width: 0px; border-style: none;";
		qrHtml += " border-collapse: collapse;";
		qrHtml += " padding: 0px; margin: " + margin + "px;";
		qrHtml += "\">";
		qrHtml += "<tbody>";
		for (let r = 0; r < _this.getModuleCount(); r += 1) {
			qrHtml += "<tr>";
			for (let c = 0; c < _this.getModuleCount(); c += 1) {
				qrHtml += "<td style=\"";
				qrHtml += " border-width: 0px; border-style: none;";
				qrHtml += " border-collapse: collapse;";
				qrHtml += " padding: 0px; margin: 0px;";
				qrHtml += " width: " + cellSize + "px;";
				qrHtml += " height: " + cellSize + "px;";
				qrHtml += " background-color: ";
				qrHtml += _this.isDark(r, c) ? "#000000" : "#ffffff";
				qrHtml += ";";
				qrHtml += "\"/>";
			}
			qrHtml += "</tr>";
		}
		qrHtml += "</tbody>";
		qrHtml += "</table>";
		return qrHtml;
	};
	_this.createSvgTag = function(cellSize, margin, alt, title) {
		let opts = {};
		if (typeof arguments[0] == "object") {
			opts = arguments[0];
			cellSize = opts.cellSize;
			margin = opts.margin;
			alt = opts.alt;
			title = opts.title;
		}
		cellSize = cellSize || 2;
		margin = typeof margin == "undefined" ? cellSize * 4 : margin;
		alt = typeof alt === "string" ? { text: alt } : alt || {};
		alt.text = alt.text || null;
		alt.id = alt.text ? alt.id || "qrcode-description" : null;
		title = typeof title === "string" ? { text: title } : title || {};
		title.text = title.text || null;
		title.id = title.text ? title.id || "qrcode-title" : null;
		const size = _this.getModuleCount() * cellSize + margin * 2;
		let c, mc, r, mr, qrSvg = "", rect;
		rect = "l" + cellSize + ",0 0," + cellSize + " -" + cellSize + ",0 0,-" + cellSize + "z ";
		qrSvg += "<svg version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\"";
		qrSvg += !opts.scalable ? " width=\"" + size + "px\" height=\"" + size + "px\"" : "";
		qrSvg += " viewBox=\"0 0 " + size + " " + size + "\" ";
		qrSvg += " preserveAspectRatio=\"xMinYMin meet\"";
		qrSvg += title.text || alt.text ? " role=\"img\" aria-labelledby=\"" + escapeXml([title.id, alt.id].join(" ").trim()) + "\"" : "";
		qrSvg += ">";
		qrSvg += title.text ? "<title id=\"" + escapeXml(title.id) + "\">" + escapeXml(title.text) + "</title>" : "";
		qrSvg += alt.text ? "<description id=\"" + escapeXml(alt.id) + "\">" + escapeXml(alt.text) + "</description>" : "";
		qrSvg += "<rect width=\"100%\" height=\"100%\" fill=\"white\" cx=\"0\" cy=\"0\"/>";
		qrSvg += "<path d=\"";
		for (r = 0; r < _this.getModuleCount(); r += 1) {
			mr = r * cellSize + margin;
			for (c = 0; c < _this.getModuleCount(); c += 1) if (_this.isDark(r, c)) {
				mc = c * cellSize + margin;
				qrSvg += "M" + mc + "," + mr + rect;
			}
		}
		qrSvg += "\" stroke=\"transparent\" fill=\"black\"/>";
		qrSvg += "</svg>";
		return qrSvg;
	};
	_this.createDataURL = function(cellSize, margin) {
		cellSize = cellSize || 2;
		margin = typeof margin == "undefined" ? cellSize * 4 : margin;
		const size = _this.getModuleCount() * cellSize + margin * 2;
		const min = margin;
		const max = size - margin;
		return createDataURL(size, size, function(x, y) {
			if (min <= x && x < max && min <= y && y < max) {
				const c = Math.floor((x - min) / cellSize);
				const r = Math.floor((y - min) / cellSize);
				return _this.isDark(r, c) ? 0 : 1;
			} else return 1;
		});
	};
	_this.createImgTag = function(cellSize, margin, alt) {
		cellSize = cellSize || 2;
		margin = typeof margin == "undefined" ? cellSize * 4 : margin;
		const size = _this.getModuleCount() * cellSize + margin * 2;
		let img = "";
		img += "<img";
		img += " src=\"";
		img += _this.createDataURL(cellSize, margin);
		img += "\"";
		img += " width=\"";
		img += size;
		img += "\"";
		img += " height=\"";
		img += size;
		img += "\"";
		if (alt) {
			img += " alt=\"";
			img += escapeXml(alt);
			img += "\"";
		}
		img += "/>";
		return img;
	};
	const escapeXml = function(s) {
		let escaped = "";
		for (let i = 0; i < s.length; i += 1) {
			const c = s.charAt(i);
			switch (c) {
				case "<":
					escaped += "&lt;";
					break;
				case ">":
					escaped += "&gt;";
					break;
				case "&":
					escaped += "&amp;";
					break;
				case "\"":
					escaped += "&quot;";
					break;
				default: escaped += c;
			}
		}
		return escaped;
	};
	const _createHalfASCII = function(margin) {
		const cellSize = 1;
		margin = typeof margin == "undefined" ? 2 : margin;
		const size = _this.getModuleCount() * cellSize + margin * 2;
		const min = margin;
		const max = size - margin;
		let y, x, r1, r2, p;
		const blocks = {
			"██": "█",
			"█ ": "▀",
			" █": "▄",
			"  ": " "
		};
		const blocksLastLineNoMargin = {
			"██": "▀",
			"█ ": "▀",
			" █": " ",
			"  ": " "
		};
		let ascii = "";
		for (y = 0; y < size; y += 2) {
			r1 = Math.floor((y - min) / cellSize);
			r2 = Math.floor((y + 1 - min) / cellSize);
			for (x = 0; x < size; x += 1) {
				p = "█";
				if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) p = " ";
				if (min <= x && x < max && min <= y + 1 && y + 1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) p += " ";
				else p += "█";
				ascii += margin < 1 && y + 1 >= max ? blocksLastLineNoMargin[p] : blocks[p];
			}
			ascii += "\n";
		}
		if (size % 2 && margin > 0) return ascii.substring(0, ascii.length - size - 1) + Array(size + 1).join("▀");
		return ascii.substring(0, ascii.length - 1);
	};
	_this.createASCII = function(cellSize, margin) {
		cellSize = cellSize || 1;
		if (cellSize < 2) return _createHalfASCII(margin);
		cellSize -= 1;
		margin = typeof margin == "undefined" ? cellSize * 2 : margin;
		const size = _this.getModuleCount() * cellSize + margin * 2;
		const min = margin;
		const max = size - margin;
		let y, x, r, p;
		const white = Array(cellSize + 1).join("██");
		const black = Array(cellSize + 1).join("  ");
		let ascii = "";
		let line = "";
		for (y = 0; y < size; y += 1) {
			r = Math.floor((y - min) / cellSize);
			line = "";
			for (x = 0; x < size; x += 1) {
				p = 1;
				if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) p = 0;
				line += p ? white : black;
			}
			for (r = 0; r < cellSize; r += 1) ascii += line + "\n";
		}
		return ascii.substring(0, ascii.length - 1);
	};
	_this.renderTo2dContext = function(context, cellSize) {
		cellSize = cellSize || 2;
		const length = _this.getModuleCount();
		for (let row = 0; row < length; row++) for (let col = 0; col < length; col++) {
			context.fillStyle = _this.isDark(row, col) ? "black" : "white";
			context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
		}
	};
	return _this;
};
qrcode.stringToBytes = function(s) {
	const bytes = [];
	for (let i = 0; i < s.length; i += 1) {
		const c = s.charCodeAt(i);
		bytes.push(c & 255);
	}
	return bytes;
};
/**
* @param unicodeData base64 string of byte array.
* [16bit Unicode],[16bit Bytes], ...
* @param numChars
*/
qrcode.createStringToBytes = function(unicodeData, numChars) {
	const unicodeMap = function() {
		const bin = base64DecodeInputStream(unicodeData);
		const read = function() {
			const b = bin.read();
			if (b == -1) throw "eof";
			return b;
		};
		let count = 0;
		const unicodeMap = {};
		while (true) {
			const b0 = bin.read();
			if (b0 == -1) break;
			const b1 = read();
			const b2 = read();
			const b3 = read();
			const k = String.fromCharCode(b0 << 8 | b1);
			unicodeMap[k] = b2 << 8 | b3;
			count += 1;
		}
		if (count != numChars) throw count + " != " + numChars;
		return unicodeMap;
	}();
	const unknownChar = "?".charCodeAt(0);
	return function(s) {
		const bytes = [];
		for (let i = 0; i < s.length; i += 1) {
			const c = s.charCodeAt(i);
			if (c < 128) bytes.push(c);
			else {
				const b = unicodeMap[s.charAt(i)];
				if (typeof b == "number") {
					if ((b & 255) == b) bytes.push(b);
					else {
						bytes.push(b >>> 8);
						bytes.push(b & 255);
					}
				} else bytes.push(unknownChar);
			}
		}
		return bytes;
	};
};
var QRMode = {
	MODE_NUMBER: 1,
	MODE_ALPHA_NUM: 2,
	MODE_8BIT_BYTE: 4,
	MODE_KANJI: 8
};
var QRErrorCorrectionLevel = {
	L: 1,
	M: 0,
	Q: 3,
	H: 2
};
var QRMaskPattern = {
	PATTERN000: 0,
	PATTERN001: 1,
	PATTERN010: 2,
	PATTERN011: 3,
	PATTERN100: 4,
	PATTERN101: 5,
	PATTERN110: 6,
	PATTERN111: 7
};
var QRUtil = function() {
	const PATTERN_POSITION_TABLE = [
		[],
		[6, 18],
		[6, 22],
		[6, 26],
		[6, 30],
		[6, 34],
		[
			6,
			22,
			38
		],
		[
			6,
			24,
			42
		],
		[
			6,
			26,
			46
		],
		[
			6,
			28,
			50
		],
		[
			6,
			30,
			54
		],
		[
			6,
			32,
			58
		],
		[
			6,
			34,
			62
		],
		[
			6,
			26,
			46,
			66
		],
		[
			6,
			26,
			48,
			70
		],
		[
			6,
			26,
			50,
			74
		],
		[
			6,
			30,
			54,
			78
		],
		[
			6,
			30,
			56,
			82
		],
		[
			6,
			30,
			58,
			86
		],
		[
			6,
			34,
			62,
			90
		],
		[
			6,
			28,
			50,
			72,
			94
		],
		[
			6,
			26,
			50,
			74,
			98
		],
		[
			6,
			30,
			54,
			78,
			102
		],
		[
			6,
			28,
			54,
			80,
			106
		],
		[
			6,
			32,
			58,
			84,
			110
		],
		[
			6,
			30,
			58,
			86,
			114
		],
		[
			6,
			34,
			62,
			90,
			118
		],
		[
			6,
			26,
			50,
			74,
			98,
			122
		],
		[
			6,
			30,
			54,
			78,
			102,
			126
		],
		[
			6,
			26,
			52,
			78,
			104,
			130
		],
		[
			6,
			30,
			56,
			82,
			108,
			134
		],
		[
			6,
			34,
			60,
			86,
			112,
			138
		],
		[
			6,
			30,
			58,
			86,
			114,
			142
		],
		[
			6,
			34,
			62,
			90,
			118,
			146
		],
		[
			6,
			30,
			54,
			78,
			102,
			126,
			150
		],
		[
			6,
			24,
			50,
			76,
			102,
			128,
			154
		],
		[
			6,
			28,
			54,
			80,
			106,
			132,
			158
		],
		[
			6,
			32,
			58,
			84,
			110,
			136,
			162
		],
		[
			6,
			26,
			54,
			82,
			110,
			138,
			166
		],
		[
			6,
			30,
			58,
			86,
			114,
			142,
			170
		]
	];
	const G15 = 1335;
	const G18 = 7973;
	const G15_MASK = 21522;
	const _this = {};
	const getBCHDigit = function(data) {
		let digit = 0;
		while (data != 0) {
			digit += 1;
			data >>>= 1;
		}
		return digit;
	};
	_this.getBCHTypeInfo = function(data) {
		let d = data << 10;
		while (getBCHDigit(d) - getBCHDigit(G15) >= 0) d ^= G15 << getBCHDigit(d) - getBCHDigit(G15);
		return (data << 10 | d) ^ G15_MASK;
	};
	_this.getBCHTypeNumber = function(data) {
		let d = data << 12;
		while (getBCHDigit(d) - getBCHDigit(G18) >= 0) d ^= G18 << getBCHDigit(d) - getBCHDigit(G18);
		return data << 12 | d;
	};
	_this.getPatternPosition = function(typeNumber) {
		return PATTERN_POSITION_TABLE[typeNumber - 1];
	};
	_this.getMaskFunction = function(maskPattern) {
		switch (maskPattern) {
			case QRMaskPattern.PATTERN000: return function(i, j) {
				return (i + j) % 2 == 0;
			};
			case QRMaskPattern.PATTERN001: return function(i, j) {
				return i % 2 == 0;
			};
			case QRMaskPattern.PATTERN010: return function(i, j) {
				return j % 3 == 0;
			};
			case QRMaskPattern.PATTERN011: return function(i, j) {
				return (i + j) % 3 == 0;
			};
			case QRMaskPattern.PATTERN100: return function(i, j) {
				return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 == 0;
			};
			case QRMaskPattern.PATTERN101: return function(i, j) {
				return i * j % 2 + i * j % 3 == 0;
			};
			case QRMaskPattern.PATTERN110: return function(i, j) {
				return (i * j % 2 + i * j % 3) % 2 == 0;
			};
			case QRMaskPattern.PATTERN111: return function(i, j) {
				return (i * j % 3 + (i + j) % 2) % 2 == 0;
			};
			default: throw "bad maskPattern:" + maskPattern;
		}
	};
	_this.getErrorCorrectPolynomial = function(errorCorrectLength) {
		let a = qrPolynomial([1], 0);
		for (let i = 0; i < errorCorrectLength; i += 1) a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0));
		return a;
	};
	_this.getLengthInBits = function(mode, type) {
		if (1 <= type && type < 10) switch (mode) {
			case QRMode.MODE_NUMBER: return 10;
			case QRMode.MODE_ALPHA_NUM: return 9;
			case QRMode.MODE_8BIT_BYTE: return 8;
			case QRMode.MODE_KANJI: return 8;
			default: throw "mode:" + mode;
		}
		else if (type < 27) switch (mode) {
			case QRMode.MODE_NUMBER: return 12;
			case QRMode.MODE_ALPHA_NUM: return 11;
			case QRMode.MODE_8BIT_BYTE: return 16;
			case QRMode.MODE_KANJI: return 10;
			default: throw "mode:" + mode;
		}
		else if (type < 41) switch (mode) {
			case QRMode.MODE_NUMBER: return 14;
			case QRMode.MODE_ALPHA_NUM: return 13;
			case QRMode.MODE_8BIT_BYTE: return 16;
			case QRMode.MODE_KANJI: return 12;
			default: throw "mode:" + mode;
		}
		else throw "type:" + type;
	};
	_this.getLostPoint = function(qrcode) {
		const moduleCount = qrcode.getModuleCount();
		let lostPoint = 0;
		for (let row = 0; row < moduleCount; row += 1) for (let col = 0; col < moduleCount; col += 1) {
			let sameCount = 0;
			const dark = qrcode.isDark(row, col);
			for (let r = -1; r <= 1; r += 1) {
				if (row + r < 0 || moduleCount <= row + r) continue;
				for (let c = -1; c <= 1; c += 1) {
					if (col + c < 0 || moduleCount <= col + c) continue;
					if (r == 0 && c == 0) continue;
					if (dark == qrcode.isDark(row + r, col + c)) sameCount += 1;
				}
			}
			if (sameCount > 5) lostPoint += 3 + sameCount - 5;
		}
		for (let row = 0; row < moduleCount - 1; row += 1) for (let col = 0; col < moduleCount - 1; col += 1) {
			let count = 0;
			if (qrcode.isDark(row, col)) count += 1;
			if (qrcode.isDark(row + 1, col)) count += 1;
			if (qrcode.isDark(row, col + 1)) count += 1;
			if (qrcode.isDark(row + 1, col + 1)) count += 1;
			if (count == 0 || count == 4) lostPoint += 3;
		}
		for (let row = 0; row < moduleCount; row += 1) for (let col = 0; col < moduleCount - 6; col += 1) if (qrcode.isDark(row, col) && !qrcode.isDark(row, col + 1) && qrcode.isDark(row, col + 2) && qrcode.isDark(row, col + 3) && qrcode.isDark(row, col + 4) && !qrcode.isDark(row, col + 5) && qrcode.isDark(row, col + 6)) lostPoint += 40;
		for (let col = 0; col < moduleCount; col += 1) for (let row = 0; row < moduleCount - 6; row += 1) if (qrcode.isDark(row, col) && !qrcode.isDark(row + 1, col) && qrcode.isDark(row + 2, col) && qrcode.isDark(row + 3, col) && qrcode.isDark(row + 4, col) && !qrcode.isDark(row + 5, col) && qrcode.isDark(row + 6, col)) lostPoint += 40;
		let darkCount = 0;
		for (let col = 0; col < moduleCount; col += 1) for (let row = 0; row < moduleCount; row += 1) if (qrcode.isDark(row, col)) darkCount += 1;
		const ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
		lostPoint += ratio * 10;
		return lostPoint;
	};
	return _this;
}();
var QRMath = function() {
	const EXP_TABLE = new Array(256);
	const LOG_TABLE = new Array(256);
	for (let i = 0; i < 8; i += 1) EXP_TABLE[i] = 1 << i;
	for (let i = 8; i < 256; i += 1) EXP_TABLE[i] = EXP_TABLE[i - 4] ^ EXP_TABLE[i - 5] ^ EXP_TABLE[i - 6] ^ EXP_TABLE[i - 8];
	for (let i = 0; i < 255; i += 1) LOG_TABLE[EXP_TABLE[i]] = i;
	const _this = {};
	_this.glog = function(n) {
		if (n < 1) throw "glog(" + n + ")";
		return LOG_TABLE[n];
	};
	_this.gexp = function(n) {
		while (n < 0) n += 255;
		while (n >= 256) n -= 255;
		return EXP_TABLE[n];
	};
	return _this;
}();
var qrPolynomial = function(num, shift) {
	if (typeof num.length == "undefined") throw num.length + "/" + shift;
	const _num = function() {
		let offset = 0;
		while (offset < num.length && num[offset] == 0) offset += 1;
		const _num = new Array(num.length - offset + shift);
		for (let i = 0; i < num.length - offset; i += 1) _num[i] = num[i + offset];
		return _num;
	}();
	const _this = {};
	_this.getAt = function(index) {
		return _num[index];
	};
	_this.getLength = function() {
		return _num.length;
	};
	_this.multiply = function(e) {
		const num = new Array(_this.getLength() + e.getLength() - 1);
		for (let i = 0; i < _this.getLength(); i += 1) for (let j = 0; j < e.getLength(); j += 1) num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i)) + QRMath.glog(e.getAt(j)));
		return qrPolynomial(num, 0);
	};
	_this.mod = function(e) {
		if (_this.getLength() - e.getLength() < 0) return _this;
		const ratio = QRMath.glog(_this.getAt(0)) - QRMath.glog(e.getAt(0));
		const num = new Array(_this.getLength());
		for (let i = 0; i < _this.getLength(); i += 1) num[i] = _this.getAt(i);
		for (let i = 0; i < e.getLength(); i += 1) num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i)) + ratio);
		return qrPolynomial(num, 0).mod(e);
	};
	return _this;
};
var QRRSBlock = function() {
	const RS_BLOCK_TABLE = [
		[
			1,
			26,
			19
		],
		[
			1,
			26,
			16
		],
		[
			1,
			26,
			13
		],
		[
			1,
			26,
			9
		],
		[
			1,
			44,
			34
		],
		[
			1,
			44,
			28
		],
		[
			1,
			44,
			22
		],
		[
			1,
			44,
			16
		],
		[
			1,
			70,
			55
		],
		[
			1,
			70,
			44
		],
		[
			2,
			35,
			17
		],
		[
			2,
			35,
			13
		],
		[
			1,
			100,
			80
		],
		[
			2,
			50,
			32
		],
		[
			2,
			50,
			24
		],
		[
			4,
			25,
			9
		],
		[
			1,
			134,
			108
		],
		[
			2,
			67,
			43
		],
		[
			2,
			33,
			15,
			2,
			34,
			16
		],
		[
			2,
			33,
			11,
			2,
			34,
			12
		],
		[
			2,
			86,
			68
		],
		[
			4,
			43,
			27
		],
		[
			4,
			43,
			19
		],
		[
			4,
			43,
			15
		],
		[
			2,
			98,
			78
		],
		[
			4,
			49,
			31
		],
		[
			2,
			32,
			14,
			4,
			33,
			15
		],
		[
			4,
			39,
			13,
			1,
			40,
			14
		],
		[
			2,
			121,
			97
		],
		[
			2,
			60,
			38,
			2,
			61,
			39
		],
		[
			4,
			40,
			18,
			2,
			41,
			19
		],
		[
			4,
			40,
			14,
			2,
			41,
			15
		],
		[
			2,
			146,
			116
		],
		[
			3,
			58,
			36,
			2,
			59,
			37
		],
		[
			4,
			36,
			16,
			4,
			37,
			17
		],
		[
			4,
			36,
			12,
			4,
			37,
			13
		],
		[
			2,
			86,
			68,
			2,
			87,
			69
		],
		[
			4,
			69,
			43,
			1,
			70,
			44
		],
		[
			6,
			43,
			19,
			2,
			44,
			20
		],
		[
			6,
			43,
			15,
			2,
			44,
			16
		],
		[
			4,
			101,
			81
		],
		[
			1,
			80,
			50,
			4,
			81,
			51
		],
		[
			4,
			50,
			22,
			4,
			51,
			23
		],
		[
			3,
			36,
			12,
			8,
			37,
			13
		],
		[
			2,
			116,
			92,
			2,
			117,
			93
		],
		[
			6,
			58,
			36,
			2,
			59,
			37
		],
		[
			4,
			46,
			20,
			6,
			47,
			21
		],
		[
			7,
			42,
			14,
			4,
			43,
			15
		],
		[
			4,
			133,
			107
		],
		[
			8,
			59,
			37,
			1,
			60,
			38
		],
		[
			8,
			44,
			20,
			4,
			45,
			21
		],
		[
			12,
			33,
			11,
			4,
			34,
			12
		],
		[
			3,
			145,
			115,
			1,
			146,
			116
		],
		[
			4,
			64,
			40,
			5,
			65,
			41
		],
		[
			11,
			36,
			16,
			5,
			37,
			17
		],
		[
			11,
			36,
			12,
			5,
			37,
			13
		],
		[
			5,
			109,
			87,
			1,
			110,
			88
		],
		[
			5,
			65,
			41,
			5,
			66,
			42
		],
		[
			5,
			54,
			24,
			7,
			55,
			25
		],
		[
			11,
			36,
			12,
			7,
			37,
			13
		],
		[
			5,
			122,
			98,
			1,
			123,
			99
		],
		[
			7,
			73,
			45,
			3,
			74,
			46
		],
		[
			15,
			43,
			19,
			2,
			44,
			20
		],
		[
			3,
			45,
			15,
			13,
			46,
			16
		],
		[
			1,
			135,
			107,
			5,
			136,
			108
		],
		[
			10,
			74,
			46,
			1,
			75,
			47
		],
		[
			1,
			50,
			22,
			15,
			51,
			23
		],
		[
			2,
			42,
			14,
			17,
			43,
			15
		],
		[
			5,
			150,
			120,
			1,
			151,
			121
		],
		[
			9,
			69,
			43,
			4,
			70,
			44
		],
		[
			17,
			50,
			22,
			1,
			51,
			23
		],
		[
			2,
			42,
			14,
			19,
			43,
			15
		],
		[
			3,
			141,
			113,
			4,
			142,
			114
		],
		[
			3,
			70,
			44,
			11,
			71,
			45
		],
		[
			17,
			47,
			21,
			4,
			48,
			22
		],
		[
			9,
			39,
			13,
			16,
			40,
			14
		],
		[
			3,
			135,
			107,
			5,
			136,
			108
		],
		[
			3,
			67,
			41,
			13,
			68,
			42
		],
		[
			15,
			54,
			24,
			5,
			55,
			25
		],
		[
			15,
			43,
			15,
			10,
			44,
			16
		],
		[
			4,
			144,
			116,
			4,
			145,
			117
		],
		[
			17,
			68,
			42
		],
		[
			17,
			50,
			22,
			6,
			51,
			23
		],
		[
			19,
			46,
			16,
			6,
			47,
			17
		],
		[
			2,
			139,
			111,
			7,
			140,
			112
		],
		[
			17,
			74,
			46
		],
		[
			7,
			54,
			24,
			16,
			55,
			25
		],
		[
			34,
			37,
			13
		],
		[
			4,
			151,
			121,
			5,
			152,
			122
		],
		[
			4,
			75,
			47,
			14,
			76,
			48
		],
		[
			11,
			54,
			24,
			14,
			55,
			25
		],
		[
			16,
			45,
			15,
			14,
			46,
			16
		],
		[
			6,
			147,
			117,
			4,
			148,
			118
		],
		[
			6,
			73,
			45,
			14,
			74,
			46
		],
		[
			11,
			54,
			24,
			16,
			55,
			25
		],
		[
			30,
			46,
			16,
			2,
			47,
			17
		],
		[
			8,
			132,
			106,
			4,
			133,
			107
		],
		[
			8,
			75,
			47,
			13,
			76,
			48
		],
		[
			7,
			54,
			24,
			22,
			55,
			25
		],
		[
			22,
			45,
			15,
			13,
			46,
			16
		],
		[
			10,
			142,
			114,
			2,
			143,
			115
		],
		[
			19,
			74,
			46,
			4,
			75,
			47
		],
		[
			28,
			50,
			22,
			6,
			51,
			23
		],
		[
			33,
			46,
			16,
			4,
			47,
			17
		],
		[
			8,
			152,
			122,
			4,
			153,
			123
		],
		[
			22,
			73,
			45,
			3,
			74,
			46
		],
		[
			8,
			53,
			23,
			26,
			54,
			24
		],
		[
			12,
			45,
			15,
			28,
			46,
			16
		],
		[
			3,
			147,
			117,
			10,
			148,
			118
		],
		[
			3,
			73,
			45,
			23,
			74,
			46
		],
		[
			4,
			54,
			24,
			31,
			55,
			25
		],
		[
			11,
			45,
			15,
			31,
			46,
			16
		],
		[
			7,
			146,
			116,
			7,
			147,
			117
		],
		[
			21,
			73,
			45,
			7,
			74,
			46
		],
		[
			1,
			53,
			23,
			37,
			54,
			24
		],
		[
			19,
			45,
			15,
			26,
			46,
			16
		],
		[
			5,
			145,
			115,
			10,
			146,
			116
		],
		[
			19,
			75,
			47,
			10,
			76,
			48
		],
		[
			15,
			54,
			24,
			25,
			55,
			25
		],
		[
			23,
			45,
			15,
			25,
			46,
			16
		],
		[
			13,
			145,
			115,
			3,
			146,
			116
		],
		[
			2,
			74,
			46,
			29,
			75,
			47
		],
		[
			42,
			54,
			24,
			1,
			55,
			25
		],
		[
			23,
			45,
			15,
			28,
			46,
			16
		],
		[
			17,
			145,
			115
		],
		[
			10,
			74,
			46,
			23,
			75,
			47
		],
		[
			10,
			54,
			24,
			35,
			55,
			25
		],
		[
			19,
			45,
			15,
			35,
			46,
			16
		],
		[
			17,
			145,
			115,
			1,
			146,
			116
		],
		[
			14,
			74,
			46,
			21,
			75,
			47
		],
		[
			29,
			54,
			24,
			19,
			55,
			25
		],
		[
			11,
			45,
			15,
			46,
			46,
			16
		],
		[
			13,
			145,
			115,
			6,
			146,
			116
		],
		[
			14,
			74,
			46,
			23,
			75,
			47
		],
		[
			44,
			54,
			24,
			7,
			55,
			25
		],
		[
			59,
			46,
			16,
			1,
			47,
			17
		],
		[
			12,
			151,
			121,
			7,
			152,
			122
		],
		[
			12,
			75,
			47,
			26,
			76,
			48
		],
		[
			39,
			54,
			24,
			14,
			55,
			25
		],
		[
			22,
			45,
			15,
			41,
			46,
			16
		],
		[
			6,
			151,
			121,
			14,
			152,
			122
		],
		[
			6,
			75,
			47,
			34,
			76,
			48
		],
		[
			46,
			54,
			24,
			10,
			55,
			25
		],
		[
			2,
			45,
			15,
			64,
			46,
			16
		],
		[
			17,
			152,
			122,
			4,
			153,
			123
		],
		[
			29,
			74,
			46,
			14,
			75,
			47
		],
		[
			49,
			54,
			24,
			10,
			55,
			25
		],
		[
			24,
			45,
			15,
			46,
			46,
			16
		],
		[
			4,
			152,
			122,
			18,
			153,
			123
		],
		[
			13,
			74,
			46,
			32,
			75,
			47
		],
		[
			48,
			54,
			24,
			14,
			55,
			25
		],
		[
			42,
			45,
			15,
			32,
			46,
			16
		],
		[
			20,
			147,
			117,
			4,
			148,
			118
		],
		[
			40,
			75,
			47,
			7,
			76,
			48
		],
		[
			43,
			54,
			24,
			22,
			55,
			25
		],
		[
			10,
			45,
			15,
			67,
			46,
			16
		],
		[
			19,
			148,
			118,
			6,
			149,
			119
		],
		[
			18,
			75,
			47,
			31,
			76,
			48
		],
		[
			34,
			54,
			24,
			34,
			55,
			25
		],
		[
			20,
			45,
			15,
			61,
			46,
			16
		]
	];
	const qrRSBlock = function(totalCount, dataCount) {
		const _this = {};
		_this.totalCount = totalCount;
		_this.dataCount = dataCount;
		return _this;
	};
	const _this = {};
	const getRsBlockTable = function(typeNumber, errorCorrectionLevel) {
		switch (errorCorrectionLevel) {
			case QRErrorCorrectionLevel.L: return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
			case QRErrorCorrectionLevel.M: return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
			case QRErrorCorrectionLevel.Q: return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
			case QRErrorCorrectionLevel.H: return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
			default: return;
		}
	};
	_this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {
		const rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);
		if (typeof rsBlock == "undefined") throw "bad rs block @ typeNumber:" + typeNumber + "/errorCorrectionLevel:" + errorCorrectionLevel;
		const length = rsBlock.length / 3;
		const list = [];
		for (let i = 0; i < length; i += 1) {
			const count = rsBlock[i * 3 + 0];
			const totalCount = rsBlock[i * 3 + 1];
			const dataCount = rsBlock[i * 3 + 2];
			for (let j = 0; j < count; j += 1) list.push(qrRSBlock(totalCount, dataCount));
		}
		return list;
	};
	return _this;
}();
var qrBitBuffer = function() {
	const _buffer = [];
	let _length = 0;
	const _this = {};
	_this.getBuffer = function() {
		return _buffer;
	};
	_this.getAt = function(index) {
		const bufIndex = Math.floor(index / 8);
		return (_buffer[bufIndex] >>> 7 - index % 8 & 1) == 1;
	};
	_this.put = function(num, length) {
		for (let i = 0; i < length; i += 1) _this.putBit((num >>> length - i - 1 & 1) == 1);
	};
	_this.getLengthInBits = function() {
		return _length;
	};
	_this.putBit = function(bit) {
		const bufIndex = Math.floor(_length / 8);
		if (_buffer.length <= bufIndex) _buffer.push(0);
		if (bit) _buffer[bufIndex] |= 128 >>> _length % 8;
		_length += 1;
	};
	return _this;
};
var qrNumber = function(data) {
	const _mode = QRMode.MODE_NUMBER;
	const _data = data;
	const _this = {};
	_this.getMode = function() {
		return _mode;
	};
	_this.getLength = function(buffer) {
		return _data.length;
	};
	_this.write = function(buffer) {
		const data = _data;
		let i = 0;
		while (i + 2 < data.length) {
			buffer.put(strToNum(data.substring(i, i + 3)), 10);
			i += 3;
		}
		if (i < data.length) {
			if (data.length - i == 1) buffer.put(strToNum(data.substring(i, i + 1)), 4);
			else if (data.length - i == 2) buffer.put(strToNum(data.substring(i, i + 2)), 7);
		}
	};
	const strToNum = function(s) {
		let num = 0;
		for (let i = 0; i < s.length; i += 1) num = num * 10 + chatToNum(s.charAt(i));
		return num;
	};
	const chatToNum = function(c) {
		if ("0" <= c && c <= "9") return c.charCodeAt(0) - "0".charCodeAt(0);
		throw "illegal char :" + c;
	};
	return _this;
};
var qrAlphaNum = function(data) {
	const _mode = QRMode.MODE_ALPHA_NUM;
	const _data = data;
	const _this = {};
	_this.getMode = function() {
		return _mode;
	};
	_this.getLength = function(buffer) {
		return _data.length;
	};
	_this.write = function(buffer) {
		const s = _data;
		let i = 0;
		while (i + 1 < s.length) {
			buffer.put(getCode(s.charAt(i)) * 45 + getCode(s.charAt(i + 1)), 11);
			i += 2;
		}
		if (i < s.length) buffer.put(getCode(s.charAt(i)), 6);
	};
	const getCode = function(c) {
		if ("0" <= c && c <= "9") return c.charCodeAt(0) - "0".charCodeAt(0);
		else if ("A" <= c && c <= "Z") return c.charCodeAt(0) - "A".charCodeAt(0) + 10;
		else switch (c) {
			case " ": return 36;
			case "$": return 37;
			case "%": return 38;
			case "*": return 39;
			case "+": return 40;
			case "-": return 41;
			case ".": return 42;
			case "/": return 43;
			case ":": return 44;
			default: throw "illegal char :" + c;
		}
	};
	return _this;
};
var qr8BitByte = function(data) {
	const _mode = QRMode.MODE_8BIT_BYTE;
	const _bytes = qrcode.stringToBytes(data);
	const _this = {};
	_this.getMode = function() {
		return _mode;
	};
	_this.getLength = function(buffer) {
		return _bytes.length;
	};
	_this.write = function(buffer) {
		for (let i = 0; i < _bytes.length; i += 1) buffer.put(_bytes[i], 8);
	};
	return _this;
};
var qrKanji = function(data) {
	const _mode = QRMode.MODE_KANJI;
	const stringToBytes = qrcode.stringToBytes;
	(function(c, code) {
		const test = stringToBytes(c);
		if (test.length != 2 || (test[0] << 8 | test[1]) != code) throw "sjis not supported.";
	})("友", 38726);
	const _bytes = stringToBytes(data);
	const _this = {};
	_this.getMode = function() {
		return _mode;
	};
	_this.getLength = function(buffer) {
		return ~~(_bytes.length / 2);
	};
	_this.write = function(buffer) {
		const data = _bytes;
		let i = 0;
		while (i + 1 < data.length) {
			let c = (255 & data[i]) << 8 | 255 & data[i + 1];
			if (33088 <= c && c <= 40956) c -= 33088;
			else if (57408 <= c && c <= 60351) c -= 49472;
			else throw "illegal char at " + (i + 1) + "/" + c;
			c = (c >>> 8 & 255) * 192 + (c & 255);
			buffer.put(c, 13);
			i += 2;
		}
		if (i < data.length) throw "illegal char at " + (i + 1);
	};
	return _this;
};
var byteArrayOutputStream = function() {
	const _bytes = [];
	const _this = {};
	_this.writeByte = function(b) {
		_bytes.push(b & 255);
	};
	_this.writeShort = function(i) {
		_this.writeByte(i);
		_this.writeByte(i >>> 8);
	};
	_this.writeBytes = function(b, off, len) {
		off = off || 0;
		len = len || b.length;
		for (let i = 0; i < len; i += 1) _this.writeByte(b[i + off]);
	};
	_this.writeString = function(s) {
		for (let i = 0; i < s.length; i += 1) _this.writeByte(s.charCodeAt(i));
	};
	_this.toByteArray = function() {
		return _bytes;
	};
	_this.toString = function() {
		let s = "";
		s += "[";
		for (let i = 0; i < _bytes.length; i += 1) {
			if (i > 0) s += ",";
			s += _bytes[i];
		}
		s += "]";
		return s;
	};
	return _this;
};
var base64EncodeOutputStream = function() {
	let _buffer = 0;
	let _buflen = 0;
	let _length = 0;
	let _base64 = "";
	const _this = {};
	const writeEncoded = function(b) {
		_base64 += String.fromCharCode(encode(b & 63));
	};
	const encode = function(n) {
		if (n < 0) throw "n:" + n;
		else if (n < 26) return 65 + n;
		else if (n < 52) return 97 + (n - 26);
		else if (n < 62) return 48 + (n - 52);
		else if (n == 62) return 43;
		else if (n == 63) return 47;
		else throw "n:" + n;
	};
	_this.writeByte = function(n) {
		_buffer = _buffer << 8 | n & 255;
		_buflen += 8;
		_length += 1;
		while (_buflen >= 6) {
			writeEncoded(_buffer >>> _buflen - 6);
			_buflen -= 6;
		}
	};
	_this.flush = function() {
		if (_buflen > 0) {
			writeEncoded(_buffer << 6 - _buflen);
			_buffer = 0;
			_buflen = 0;
		}
		if (_length % 3 != 0) {
			const padlen = 3 - _length % 3;
			for (let i = 0; i < padlen; i += 1) _base64 += "=";
		}
	};
	_this.toString = function() {
		return _base64;
	};
	return _this;
};
var base64DecodeInputStream = function(str) {
	const _str = str;
	let _pos = 0;
	let _buffer = 0;
	let _buflen = 0;
	const _this = {};
	_this.read = function() {
		while (_buflen < 8) {
			if (_pos >= _str.length) {
				if (_buflen == 0) return -1;
				throw "unexpected end of file./" + _buflen;
			}
			const c = _str.charAt(_pos);
			_pos += 1;
			if (c == "=") {
				_buflen = 0;
				return -1;
			} else if (c.match(/^\s$/)) continue;
			_buffer = _buffer << 6 | decode(c.charCodeAt(0));
			_buflen += 6;
		}
		const n = _buffer >>> _buflen - 8 & 255;
		_buflen -= 8;
		return n;
	};
	const decode = function(c) {
		if (65 <= c && c <= 90) return c - 65;
		else if (97 <= c && c <= 122) return c - 97 + 26;
		else if (48 <= c && c <= 57) return c - 48 + 52;
		else if (c == 43) return 62;
		else if (c == 47) return 63;
		else throw "c:" + c;
	};
	return _this;
};
var gifImage = function(width, height) {
	const _width = width;
	const _height = height;
	const _data = new Array(width * height);
	const _this = {};
	_this.setPixel = function(x, y, pixel) {
		_data[y * _width + x] = pixel;
	};
	_this.write = function(out) {
		out.writeString("GIF87a");
		out.writeShort(_width);
		out.writeShort(_height);
		out.writeByte(128);
		out.writeByte(0);
		out.writeByte(0);
		out.writeByte(0);
		out.writeByte(0);
		out.writeByte(0);
		out.writeByte(255);
		out.writeByte(255);
		out.writeByte(255);
		out.writeString(",");
		out.writeShort(0);
		out.writeShort(0);
		out.writeShort(_width);
		out.writeShort(_height);
		out.writeByte(0);
		const lzwMinCodeSize = 2;
		const raster = getLZWRaster(lzwMinCodeSize);
		out.writeByte(lzwMinCodeSize);
		let offset = 0;
		while (raster.length - offset > 255) {
			out.writeByte(255);
			out.writeBytes(raster, offset, 255);
			offset += 255;
		}
		out.writeByte(raster.length - offset);
		out.writeBytes(raster, offset, raster.length - offset);
		out.writeByte(0);
		out.writeString(";");
	};
	const bitOutputStream = function(out) {
		const _out = out;
		let _bitLength = 0;
		let _bitBuffer = 0;
		const _this = {};
		_this.write = function(data, length) {
			if (data >>> length != 0) throw "length over";
			while (_bitLength + length >= 8) {
				_out.writeByte(255 & (data << _bitLength | _bitBuffer));
				length -= 8 - _bitLength;
				data >>>= 8 - _bitLength;
				_bitBuffer = 0;
				_bitLength = 0;
			}
			_bitBuffer = data << _bitLength | _bitBuffer;
			_bitLength = _bitLength + length;
		};
		_this.flush = function() {
			if (_bitLength > 0) _out.writeByte(_bitBuffer);
		};
		return _this;
	};
	const getLZWRaster = function(lzwMinCodeSize) {
		const clearCode = 1 << lzwMinCodeSize;
		const endCode = (1 << lzwMinCodeSize) + 1;
		let bitLength = lzwMinCodeSize + 1;
		const table = lzwTable();
		for (let i = 0; i < clearCode; i += 1) table.add(String.fromCharCode(i));
		table.add(String.fromCharCode(clearCode));
		table.add(String.fromCharCode(endCode));
		const byteOut = byteArrayOutputStream();
		const bitOut = bitOutputStream(byteOut);
		bitOut.write(clearCode, bitLength);
		let dataIndex = 0;
		let s = String.fromCharCode(_data[dataIndex]);
		dataIndex += 1;
		while (dataIndex < _data.length) {
			const c = String.fromCharCode(_data[dataIndex]);
			dataIndex += 1;
			if (table.contains(s + c)) s = s + c;
			else {
				bitOut.write(table.indexOf(s), bitLength);
				if (table.size() < 4095) {
					if (table.size() == 1 << bitLength) bitLength += 1;
					table.add(s + c);
				}
				s = c;
			}
		}
		bitOut.write(table.indexOf(s), bitLength);
		bitOut.write(endCode, bitLength);
		bitOut.flush();
		return byteOut.toByteArray();
	};
	const lzwTable = function() {
		const _map = {};
		let _size = 0;
		const _this = {};
		_this.add = function(key) {
			if (_this.contains(key)) throw "dup key:" + key;
			_map[key] = _size;
			_size += 1;
		};
		_this.size = function() {
			return _size;
		};
		_this.indexOf = function(key) {
			return _map[key];
		};
		_this.contains = function(key) {
			return typeof _map[key] != "undefined";
		};
		return _this;
	};
	return _this;
};
var createDataURL = function(width, height, getPixel) {
	const gif = gifImage(width, height);
	for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) gif.setPixel(x, y, getPixel(x, y));
	const b = byteArrayOutputStream();
	gif.write(b);
	const base64 = base64EncodeOutputStream();
	const bytes = b.toByteArray();
	for (let i = 0; i < bytes.length; i += 1) base64.writeByte(bytes[i]);
	base64.flush();
	return "data:image/gif;base64," + base64;
};
qrcode.stringToBytes;
// src/Qr.tsx
/**
* QR code drawn as SVG rectangles from the module matrix (no HTML strings, no
* innerHTML). Error correction M; the size of a full record link is measured in T2.9.
*/
function Qr({ value, label, size = 240 }) {
	const { n, path } = useMemo(() => {
		const qr = qrcode(0, "M");
		qr.addData(value, "Byte");
		qr.make();
		const count = qr.getModuleCount();
		let d = "";
		for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
		return {
			n: count + 8,
			path: d
		};
	}, [value]);
	return /* @__PURE__ */ jsxs("svg", {
		role: "img",
		"aria-label": label,
		width: size,
		height: size,
		viewBox: `0 0 ${n} ${n}`,
		shapeRendering: "crispEdges",
		children: [/* @__PURE__ */ jsx("rect", {
			width: n,
			height: n,
			fill: "#FFFFFF"
		}), /* @__PURE__ */ jsx("path", {
			d: path,
			fill: "#1B2A44"
		})]
	});
}
// src/DeskPage.tsx
var PAPER = {
	card: "#FFFDF8",
	hairline: "#D8CBB2",
	ink: "#1B2A44",
	muted: "#6B5E48",
	seal: "#B0302B"
};
var b64u = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var newRecordId = () => b64u(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)));
var pad2 = (n) => String(n).padStart(2, "0");
var today = (d = /* @__PURE__ */ new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** SHA-256 in the browser: the evidence file itself never leaves this computer. */
async function hashFile(f) {
	return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer())));
}
var clean = (s) => s.normalize("NFC").trim();
function Field({ label, children }) {
	const id = useId();
	return /* @__PURE__ */ jsxs("div", {
		className: "flex flex-col gap-1 mb-3",
		children: [/* @__PURE__ */ jsx("label", {
			htmlFor: id,
			className: "text-sm font-medium",
			children: label
		}), children(id)]
	});
}
var inputCls = "border rounded px-2 py-2 text-sm bg-transparent";
/** 44 px touch target (tech.md), inline because arbitrary Tailwind values may be missing from the dashboard CSS. */
var TOUCH = { minHeight: 44 };
var PAGE_STYLE = {
	display: "flex",
	flexDirection: "column",
	flex: "1 1 0%",
	minHeight: 0
};
var SCROLL_STYLE = {
	flex: "1 1 0%",
	minHeight: 0,
	overflowY: "auto",
	display: "grid",
	gridTemplateColumns: "minmax(0, 1fr)",
	gridAutoRows: "max-content",
	alignContent: "start",
	rowGap: 16,
	padding: "0 24px 32px"
};
function DeskPage({ desk }) {
	const [lang, setLang] = useState(initialLang);
	const t = translator(lang);
	const [health, setHealth] = useState(null);
	const [keys, setKeys] = useState([]);
	const [error, setError] = useState(null);
	const [busy, setBusy] = useState(false);
	const refresh = useCallback(async () => {
		try {
			const [h, k] = await Promise.all([desk.health(), desk.keys()]);
			setHealth(h);
			setKeys(k.keys);
		} catch (e) {
			setError(String(e.message));
		}
	}, [desk]);
	useEffect(() => {
		refresh();
	}, [refresh]);
	const run = async (f) => {
		setBusy(true);
		setError(null);
		try {
			await f();
			await refresh();
		} catch (e) {
			const err = e;
			setError(`${err.code ?? "ERROR"}: ${err.message ?? String(e)}`);
		} finally {
			setBusy(false);
		}
	};
	/** A legal or security notice; an unreviewed translation shows the English text too (I18N-3). */
	const Notice = ({ k, tone = "muted" }) => {
		const m = message(lang, k);
		return /* @__PURE__ */ jsxs("div", {
			role: "note",
			className: `text-sm mb-2 ${tone === "warn" ? "font-semibold" : ""}`,
			children: [/* @__PURE__ */ jsx("p", { children: m.text }), m.needsReview && /* @__PURE__ */ jsxs("p", {
				lang: "en",
				className: "text-muted",
				children: [/* @__PURE__ */ jsxs("span", {
					className: "sr-only",
					children: [t("notice.unreviewed"), " "]
				}), m.english]
			})]
		});
	};
	return /* @__PURE__ */ jsxs("div", {
		lang,
		style: PAGE_STYLE,
		children: [/* @__PURE__ */ jsx(PageHeader, {
			title: t("app.title"),
			subtitle: t("app.subtitle")
		}), /* @__PURE__ */ jsxs("div", {
			"data-testid": "dk-scroll",
			style: SCROLL_STYLE,
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ jsx("label", {
						htmlFor: "dk-lang",
						className: "text-sm",
						children: t("lang.label")
					}), /* @__PURE__ */ jsx("select", {
						id: "dk-lang",
						className: inputCls,
						style: TOUCH,
						value: lang,
						onChange: (e) => setLang(e.target.value),
						children: LANGS.map((l) => /* @__PURE__ */ jsx("option", {
							value: l,
							children: LANG_NAMES[l]
						}, l))
					})]
				}),
				/* @__PURE__ */ jsxs(Card, { children: [
					/* @__PURE__ */ jsx(Notice, {
						k: "notice.demo",
						tone: "warn"
					}),
					/* @__PURE__ */ jsx(Notice, { k: "notice.keysLocal" }),
					health && !health.crypto && /* @__PURE__ */ jsx(Notice, {
						k: "health.cryptoMissing",
						tone: "warn"
					}),
					health && health.hostGaps.length > 0 && /* @__PURE__ */ jsxs("p", {
						className: "text-sm",
						children: [
							t("health.hostGaps"),
							" ",
							/* @__PURE__ */ jsx("code", { children: health.hostGaps.join(", ") })
						]
					})
				] }),
				/* @__PURE__ */ jsx("div", {
					"aria-live": "polite",
					role: "status",
					children: error && /* @__PURE__ */ jsxs("p", {
						className: "text-sm font-semibold",
						children: [
							t("error.prefix"),
							" ",
							error
						]
					})
				}),
				/* @__PURE__ */ jsx(KeystoreCard, {
					t,
					health,
					busy,
					run,
					desk
				}),
				health?.keystore.unlocked && /* @__PURE__ */ jsx(KeysCard, {
					t,
					keys,
					busy,
					run,
					desk
				}),
				health?.keystore.unlocked && keys.length > 0 && /* @__PURE__ */ jsx(SignCard, {
					t,
					keys,
					busy,
					run,
					desk,
					Notice
				})
			]
		})]
	});
}
function KeystoreCard({ t, health, busy, run, desk }) {
	const [pass, setPass] = useState("");
	const ks = health?.keystore;
	const submit = (f) => run(async () => {
		await f(pass);
		setPass("");
	});
	return /* @__PURE__ */ jsxs(Card, { children: [
		/* @__PURE__ */ jsx(CardTitle, { children: t("keystore.title") }),
		/* @__PURE__ */ jsx("p", {
			className: "text-sm mb-2",
			children: !ks?.exists ? t("keystore.none") : ks.unlocked ? t("keystore.unlocked") : t("keystore.locked")
		}),
		ks?.unlocked ? /* @__PURE__ */ jsx(Btn, {
			disabled: busy,
			onClick: () => run(() => desk.lock()),
			children: t("keystore.lock")
		}) : /* @__PURE__ */ jsxs("form", {
			onSubmit: (e) => {
				e.preventDefault();
				submit(ks?.exists ? desk.unlock : desk.createKeystore);
			},
			children: [
				/* @__PURE__ */ jsx(Field, {
					label: t("keystore.passphrase"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						type: "password",
						autoComplete: "off",
						value: pass,
						onChange: (e) => setPass(e.target.value)
					})
				}),
				!ks?.exists && /* @__PURE__ */ jsx("p", {
					className: "text-sm text-muted mb-2",
					children: t("keystore.passphraseHint")
				}),
				/* @__PURE__ */ jsx(Btn, {
					primary: true,
					type: "submit",
					disabled: busy || pass.length < 12,
					children: ks?.exists ? t("keystore.unlock") : t("keystore.create")
				})
			]
		})
	] });
}
function KeysCard({ t, keys, busy, run, desk }) {
	const [label, setLabel] = useState("DEMO ");
	const [issuerId, setIssuerId] = useState("lycee-demo-soleil");
	const [seed, setSeed] = useState("");
	return /* @__PURE__ */ jsxs(Card, { children: [
		/* @__PURE__ */ jsx(CardTitle, { children: t("keys.title") }),
		keys.length === 0 ? /* @__PURE__ */ jsx("p", {
			className: "text-sm",
			children: t("keys.none")
		}) : /* @__PURE__ */ jsx("ul", {
			className: "text-sm mb-3",
			children: keys.map((k) => /* @__PURE__ */ jsxs("li", { children: [
				k.label,
				" · ",
				k.issuerId,
				" · ",
				/* @__PURE__ */ jsx("code", { children: k.keyId })
			] }, k.keyId))
		}),
		/* @__PURE__ */ jsx("p", {
			className: "text-sm text-muted mb-2",
			children: t("keys.registryNote")
		}),
		/* @__PURE__ */ jsx(Field, {
			label: t("keys.label"),
			children: (id) => /* @__PURE__ */ jsx("input", {
				id,
				className: inputCls,
				style: TOUCH,
				value: label,
				onChange: (e) => setLabel(e.target.value)
			})
		}),
		/* @__PURE__ */ jsx(Field, {
			label: t("keys.issuerId"),
			children: (id) => /* @__PURE__ */ jsx("input", {
				id,
				className: `${inputCls} font-mono`,
				style: TOUCH,
				value: issuerId,
				onChange: (e) => setIssuerId(e.target.value)
			})
		}),
		/* @__PURE__ */ jsx("div", {
			className: "flex gap-2 flex-wrap mb-3",
			children: /* @__PURE__ */ jsx(Btn, {
				disabled: busy || !label.includes("DEMO"),
				onClick: () => run(() => desk.generateKey(clean(label), clean(issuerId))),
				children: t("keys.generate")
			})
		}),
		/* @__PURE__ */ jsx(Field, {
			label: t("keys.seedHex"),
			children: (id) => /* @__PURE__ */ jsx("input", {
				id,
				className: `${inputCls} font-mono`,
				style: TOUCH,
				type: "password",
				autoComplete: "off",
				value: seed,
				onChange: (e) => setSeed(e.target.value.trim())
			})
		}),
		/* @__PURE__ */ jsx(Btn, {
			disabled: busy || !/^[0-9a-f]{64}$/i.test(seed) || !label.includes("DEMO"),
			onClick: () => run(async () => {
				await desk.importKey(clean(label), clean(issuerId), seed.toLowerCase());
				setSeed("");
			}),
			children: t("keys.import")
		})
	] });
}
function SignCard({ t, keys, busy, run, desk, Notice }) {
	const [keyId, setKeyId] = useState(keys[0].keyId);
	const [type, setType] = useState("DIPLOMA");
	const [trust, setTrust] = useState("ISSUED");
	const [recordId, setRecordId] = useState(newRecordId);
	const [issued, setIssued] = useState(today);
	const [name, setName] = useState("");
	const [born, setBorn] = useState("");
	const [f, setF] = useState({
		title: "",
		year: "",
		level: "",
		fromYear: "",
		toYear: "",
		place: "",
		mother: "",
		father: ""
	});
	const [evidenceNote, setEvidenceNote] = useState("");
	const [evidence, setEvidence] = useState([]);
	const [result, setResult] = useState(null);
	const [reason, setReason] = useState("SUPERSEDED");
	const [outbox, setOutbox] = useState([]);
	useEffect(() => {
		desk.outbox().then((o) => setOutbox(o.items)).catch(() => void 0);
	}, [desk]);
	const key = keys.find((k) => k.keyId === keyId) ?? keys[0];
	const set = (k) => (e) => setF({
		...f,
		[k]: e.target.value
	});
	const subject = () => {
		if (type === "DIPLOMA") return {
			title: clean(f.title),
			year: Number(f.year)
		};
		if (type === "TRANSCRIPT") return {
			level: clean(f.level),
			fromYear: Number(f.fromYear),
			toYear: Number(f.toYear)
		};
		return {
			place: clean(f.place),
			...f.mother.trim() ? { mother: clean(f.mother) } : {},
			...f.father.trim() ? { father: clean(f.father) } : {}
		};
	};
	const sign = () => run(async () => {
		const card = {
			v: 1,
			id: recordId,
			type,
			trust,
			issuerId: key.issuerId,
			issued,
			holder: {
				name: clean(name),
				born
			},
			subject: subject(),
			demo: true,
			...trust === "RECONSTRUCTED" ? { evidence: clean(evidenceNote) } : {}
		};
		const body = trust === "RECONSTRUCTED" ? {
			v: 1,
			recordId,
			evidence: evidence.map(({ kind, description, sha256 }) => ({
				kind,
				description: clean(description),
				sha256
			}))
		} : void 0;
		const out = await desk.sign(key.keyId, card, body);
		setResult(out.record);
		setRecordId(newRecordId());
	});
	const download = (r) => {
		const blob = new Blob([JSON.stringify({
			format: "dokiman/record-file/v1",
			envelope: r.envelope,
			url: r.url,
			card: r.card,
			...r.bodyText ? { bodyText: r.bodyText } : {}
		}, null, 2)], { type: "application/json" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = `${r.card.id}.dokiman.json`;
		a.click();
		URL.revokeObjectURL(a.href);
	};
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs(Card, { children: [
			/* @__PURE__ */ jsx(CardTitle, { children: t("sign.title") }),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.key"),
				children: (id) => /* @__PURE__ */ jsx("select", {
					id,
					className: inputCls,
					style: TOUCH,
					value: keyId,
					onChange: (e) => setKeyId(e.target.value),
					children: keys.map((k) => /* @__PURE__ */ jsxs("option", {
						value: k.keyId,
						children: [
							k.label,
							" (",
							k.issuerId,
							")"
						]
					}, k.keyId))
				})
			}),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.type"),
				children: (id) => /* @__PURE__ */ jsx("select", {
					id,
					className: inputCls,
					style: TOUCH,
					value: type,
					onChange: (e) => setType(e.target.value),
					children: [
						"DIPLOMA",
						"TRANSCRIPT",
						"BIRTH_CERTIFICATE"
					].map((x) => /* @__PURE__ */ jsx("option", {
						value: x,
						children: t(`type.${x}`)
					}, x))
				})
			}),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.trust"),
				children: (id) => /* @__PURE__ */ jsxs("select", {
					id,
					className: inputCls,
					style: TOUCH,
					value: trust,
					onChange: (e) => setTrust(e.target.value),
					children: [/* @__PURE__ */ jsx("option", {
						value: "ISSUED",
						children: t("trust.ISSUED")
					}), /* @__PURE__ */ jsx("option", {
						value: "RECONSTRUCTED",
						children: t("trust.RECONSTRUCTED")
					})]
				})
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "text-sm text-muted mb-3",
				children: [
					t(`trust.${trust}.notice`),
					" ",
					t("sign.declaredNote")
				]
			}),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.recordId"),
				children: (id) => /* @__PURE__ */ jsx("input", {
					id,
					className: `${inputCls} font-mono`,
					style: TOUCH,
					value: recordId,
					readOnly: true
				})
			}),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.issued"),
				children: (id) => /* @__PURE__ */ jsx("input", {
					id,
					className: inputCls,
					style: TOUCH,
					type: "date",
					value: issued,
					onChange: (e) => setIssued(e.target.value)
				})
			}),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.holderName"),
				children: (id) => /* @__PURE__ */ jsx("input", {
					id,
					className: inputCls,
					style: TOUCH,
					value: name,
					maxLength: 80,
					onChange: (e) => setName(e.target.value)
				})
			}),
			/* @__PURE__ */ jsx(Field, {
				label: t("sign.holderBorn"),
				children: (id) => /* @__PURE__ */ jsx("input", {
					id,
					className: inputCls,
					style: TOUCH,
					type: "date",
					value: born,
					onChange: (e) => setBorn(e.target.value)
				})
			}),
			type === "DIPLOMA" && /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(Field, {
				label: t("sign.title.field"),
				children: (id) => /* @__PURE__ */ jsx("input", {
					id,
					className: inputCls,
					style: TOUCH,
					value: f.title,
					maxLength: 120,
					onChange: set("title")
				})
			}), /* @__PURE__ */ jsx(Field, {
				label: t("sign.year"),
				children: (id) => /* @__PURE__ */ jsx("input", {
					id,
					className: inputCls,
					style: TOUCH,
					inputMode: "numeric",
					value: f.year,
					onChange: set("year")
				})
			})] }),
			type === "TRANSCRIPT" && /* @__PURE__ */ jsxs(Fragment, { children: [
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.level"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						value: f.level,
						maxLength: 80,
						onChange: set("level")
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.fromYear"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						inputMode: "numeric",
						value: f.fromYear,
						onChange: set("fromYear")
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.toYear"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						inputMode: "numeric",
						value: f.toYear,
						onChange: set("toYear")
					})
				})
			] }),
			type === "BIRTH_CERTIFICATE" && /* @__PURE__ */ jsxs(Fragment, { children: [
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.place"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						value: f.place,
						maxLength: 80,
						onChange: set("place")
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.mother"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						value: f.mother,
						maxLength: 80,
						onChange: set("mother")
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.father"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						value: f.father,
						maxLength: 80,
						onChange: set("father")
					})
				})
			] }),
			trust === "RECONSTRUCTED" && /* @__PURE__ */ jsxs(Fragment, { children: [
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.evidenceNote"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						value: evidenceNote,
						maxLength: 140,
						onChange: (e) => setEvidenceNote(e.target.value)
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("sign.evidenceFiles"),
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						type: "file",
						multiple: true,
						className: "text-sm",
						onChange: async (e) => {
							const files = Array.from(e.target.files ?? []).slice(0, 20);
							const hashed = await Promise.all(files.map(async (file) => ({
								name: file.name,
								kind: "REPORT_CARD_PHOTO",
								description: "",
								sha256: await hashFile(file)
							})));
							setEvidence(hashed);
						}
					})
				}),
				evidence.map((ev, i) => /* @__PURE__ */ jsx(Field, {
					label: `${t("sign.evidenceDescription")}: ${ev.name}`,
					children: (id) => /* @__PURE__ */ jsx("input", {
						id,
						className: inputCls,
						style: TOUCH,
						maxLength: 140,
						value: ev.description,
						onChange: (e) => setEvidence(evidence.map((x, j) => j === i ? {
							...x,
							description: e.target.value
						} : x))
					})
				}, ev.sha256 + i))
			] }),
			/* @__PURE__ */ jsx(Btn, {
				primary: true,
				disabled: busy || !name.includes("DEMO") || !born,
				onClick: () => void sign(),
				children: t("sign.submit")
			})
		] }),
		result && /* @__PURE__ */ jsxs("section", {
			"aria-labelledby": "dk-result",
			style: {
				background: PAPER.card,
				color: PAPER.ink,
				border: `1px solid ${PAPER.hairline}`,
				borderRadius: 8,
				padding: 20
			},
			children: [
				/* @__PURE__ */ jsx("h2", {
					id: "dk-result",
					style: {
						fontFamily: "Georgia, \"Times New Roman\", serif",
						fontSize: 20,
						margin: "0 0 8px"
					},
					children: t("result.title")
				}),
				/* @__PURE__ */ jsx("p", {
					style: {
						color: PAPER.seal,
						fontWeight: 700,
						margin: "0 0 8px"
					},
					children: t("notice.demo")
				}),
				/* @__PURE__ */ jsxs("div", {
					style: {
						display: "flex",
						gap: 20,
						flexWrap: "wrap",
						alignItems: "center"
					},
					children: [/* @__PURE__ */ jsx(Qr, {
						value: result.url,
						label: `${t("result.qrAlt")} ${result.card.id}`
					}), /* @__PURE__ */ jsxs("div", {
						style: {
							flex: 1,
							minWidth: 220
						},
						children: [
							/* @__PURE__ */ jsx("div", {
								"aria-label": t("sign.trust"),
								style: {
									display: "inline-block",
									border: `3px double ${PAPER.seal}`,
									color: PAPER.seal,
									borderRadius: 999,
									padding: "8px 16px",
									transform: "rotate(-6deg)",
									fontWeight: 800,
									letterSpacing: 1
								},
								children: t(`trust.${result.card.trust}`)
							}),
							/* @__PURE__ */ jsx("p", {
								style: {
									color: PAPER.muted,
									margin: "12px 0"
								},
								children: t(`trust.${result.card.trust}.notice`)
							}),
							/* @__PURE__ */ jsx("p", {
								style: {
									fontFamily: "ui-monospace, monospace",
									fontSize: 12,
									wordBreak: "break-all"
								},
								children: result.card.id
							})
						]
					})]
				}),
				/* @__PURE__ */ jsx("p", {
					style: {
						color: PAPER.muted,
						fontSize: 14
					},
					children: t("result.meaning")
				}),
				/* @__PURE__ */ jsx("label", {
					htmlFor: "dk-url",
					style: {
						fontSize: 14,
						fontWeight: 600
					},
					children: t("result.link")
				}),
				/* @__PURE__ */ jsx("textarea", {
					id: "dk-url",
					readOnly: true,
					value: result.url,
					rows: 3,
					style: {
						width: "100%",
						fontFamily: "ui-monospace, monospace",
						fontSize: 12,
						color: PAPER.ink,
						background: "#FFFFFF",
						border: `1px solid ${PAPER.hairline}`
					}
				}),
				/* @__PURE__ */ jsxs("div", {
					style: {
						display: "flex",
						gap: 8,
						marginTop: 8
					},
					children: [/* @__PURE__ */ jsx(Btn, {
						onClick: () => void navigator.clipboard.writeText(result.url),
						children: t("result.copy")
					}), /* @__PURE__ */ jsx(Btn, {
						onClick: () => download(result),
						children: t("result.download")
					})]
				})
			]
		}),
		/* @__PURE__ */ jsxs(Card, { children: [
			/* @__PURE__ */ jsx(CardTitle, { children: t("revoke.title") }),
			/* @__PURE__ */ jsx(Notice, { k: "result.meaning" }),
			/* @__PURE__ */ jsx(Field, {
				label: t("revoke.reason"),
				children: (id) => /* @__PURE__ */ jsx("select", {
					id,
					className: inputCls,
					style: TOUCH,
					value: reason,
					onChange: (e) => setReason(e.target.value),
					children: [
						"SUPERSEDED",
						"ERROR",
						"FRAUD"
					].map((r) => /* @__PURE__ */ jsx("option", {
						value: r,
						children: t(`reason.${r}`)
					}, r))
				})
			}),
			/* @__PURE__ */ jsx(Btn, {
				disabled: busy || !result,
				onClick: () => run(async () => {
					await desk.revoke(key.keyId, result.card.id, reason);
					setOutbox((await desk.outbox()).items);
				}),
				children: t("revoke.submit")
			}),
			outbox.length > 0 && /* @__PURE__ */ jsxs("div", {
				className: "mt-2",
				children: [
					/* @__PURE__ */ jsx("h4", {
						className: "text-sm font-semibold",
						children: t("outbox.title")
					}),
					/* @__PURE__ */ jsx("ul", {
						className: "text-sm",
						"aria-live": "polite",
						children: outbox.map((it) => /* @__PURE__ */ jsxs("li", { children: [
							/* @__PURE__ */ jsx("code", { children: it.request.data.recordId }),
							" · ",
							t(`outbox.${it.status}`),
							it.seq !== void 0 && ` (#${it.seq})`,
							it.lastError && it.status !== "sent" && ` · ${it.lastError}`
						] }, `${it.request.data.issuerId}/${it.request.data.recordId}`))
					}),
					outbox.some((it) => it.status === "queued") && /* @__PURE__ */ jsx(Btn, {
						disabled: busy,
						onClick: () => run(async () => setOutbox((await desk.flush()).items)),
						children: t("outbox.flush")
					})
				]
			})
		] })
	] });
}
// src/index.tsx
/**
* Bundle entry (`ui.entry` = dist/index.mjs): the Kiro Crew AppHost lazy-imports this
* module and renders its default export as the app's page.
*/
function DokimanDesk() {
	const api = useAppApi();
	const desk = useMemo(() => deskApi(api), [api]);
	return /* @__PURE__ */ jsx(DeskPage, { desk });
}
export { DokimanDesk as default };
