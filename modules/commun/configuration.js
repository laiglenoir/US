const MODULES = [
    { "nom": "HORLOGE", "icone": "🕒", "titre": "Horloge", "aide": "Heure locale", "ou": "Bandeau" },
    { "nom": "PREMIER-POST", "icone": "⬆️", "titre": "Premier post", "aide": "Retour en haut", "ou": "Forum" },
    { "nom": "CHASSEURS", "icone": "🎯", "titre": "Chasseurs", "aide": "Suivi des retours", "ou": "Alliance" },
    { "nom": "CHAINE-TDC", "icone": "🔗", "titre": "Chaîne TdC", "aide": "Préparer le bilan des chasses", "ou": "Forum" },
    { "nom": "ANALYSES", "icone": "⚔️", "titre": "Analyse", "aide": "Analyse RC et Bilan TdC", "ou": "Menu Alliance" },
    { "nom": "CONVOI-MAX", "icone": "📦", "titre": "Convoi Max", "aide": "Remplir le formulaire", "ou": "Commerce" },
    { "nom": "LANCEUR-CHASSES", "icone": "🐜", "titre": "Lanceur de chasses", "aide": "Outiiil 0.4.0", "ou": "Ressources, s1" },
    { nom: "EXPORT-TDC", icone: "📊", titre: "Export des chasses", aide: "Envoie les chasses vers ta feuille", ou: "Sujet du forum d’alliance, à côté de « Répondre »" },
    { nom: "PREVISIONS", icone: "📈", titre: "Prévisions", aide: "Famine, entrepôt plein, date de disponibilité, conseil Armes / Bouclier", ou: "Automatique : en-tête, Construction, Laboratoire, Ressources" },
    { nom: "ARRIVEES", icone: "⚔️", titre: "Arrivées", aide: "Lieu et heure d’arrivée", ou: "Automatique, à côté des attaques et chasses en cours" },
    { nom: "BARRE-OUTILS", icone: "✏️", titre: "Mise en forme des messages", aide: "Barre de mise en forme", ou: "Chat et messagerie" },
    { nom: "ANALYSEUR-CHASSE", icone: "🔍", titre: "Analyseur de chasse", aide: "Bilan des rapports", ou: "Messagerie, bouton « Analyser la chasse »" },
    { nom: "SUJETS-MEMBRES", icone: "📋", titre: "Préparation de guerre", aide: "Un sujet par membre", ou: "Forum d’alliance, bouton aux épées" },
    { nom: "REPLACER-ARMEE", icone: "🛡️", titre: "Replacer l'armée", aide: "Antisonde en un clic", ou: "Page Armée" },
    { nom: "EXPORT-ARMEE", icone: "📤", titre: "Exporter armée", aide: "Texte à copier", ou: "Page Armée, bouton « Exporter armée »" },
    { nom: "TRACEUR", icone: "🔎", titre: "Traceur", aide: "Mouvements, vacances, bannis, alliances", ou: "Menu Communauté → Traceur" },
    { nom: "PROFILER", icone: "🕵️", titre: "Profiler", aide: "Habitudes d’un joueur et texte de guerre", ou: "Forum d’alliance, bouton « Profiler » (ou Communauté → Traceur, onglet Profiler)" },
    { nom: "TABLEAU-BORD", icone: "🗂️", titre: "Tableau de bord", aide: "Ce qui est en cours", ou: "Boîte « Compte + »" },
    { nom: "PONTE", icone: "🥚", titre: "Pontes", aide: "Alerte de fin. Ponte selon une durée. Simu.", ou: "Sous le bandeau et page de la Reine" },
    { nom: "AUTO-OUVRIERES", icone: "🐜", titre: "Validation auto des ouvrières", aide: "Valide la répartition pour toi", ou: "Automatique, page Ressources" },
    { nom: "INSPECTEUR", icone: "🧰", titre: "Inspecteur de page", aide: "Copie les infos d’une page", ou: "En bas à gauche de l’écran" }
];
const CLE_MODULES = "fz_boite_modules";
function lireDesactives() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CLE_MODULES)); } catch (e) { }
    if (!d || typeof d !== "object") d = {};
    if (!("AUTO-OUVRIERES" in d)) d["AUTO-OUVRIERES"] = true; // coupée par défaut
    if (!("INSPECTEUR" in d)) d["INSPECTEUR"] = true;
    return d;
}
// Partagé entre Traceur et Profiler.
const ESPIONNAGE = {};
function ecrireDesactives(d) { try { localStorage.setItem(CLE_MODULES, JSON.stringify(d)); } catch (e) { } }

// Lance un module en isolant ses erreurs (sauf s'il a été désactivé dans le menu « Outils »).
function lancer(nom, fonction) {
    if (MODULES.some((m) => m.nom === nom) && lireDesactives()[nom]) {
        console.info("[Fourmizzz - Boîte à outils] module " + nom + " désactivé (menu Outils)");
        return;
    }
    try { fonction(); }
    catch (e) { console.error("[Fourmizzz - Boîte à outils] module " + nom + " :", e); }

}
class Configuration {
    static estActif(nom) { return !lireDesactives()[nom]; }
    static lancer(nom, module) { lancer(nom, () => module.init()); }
}
