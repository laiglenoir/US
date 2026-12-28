class ReferentielJoueurs {
    static URL = '/api/exports/players/';
    static CLE = `fzzz_referentiel_joueurs_${location.hostname}`;
    static donnees = null;
    static indexPseudo = new Map();
    static indexId = new Map();
    static requete = null;
    static normaliser(pseudo) {
        return String(pseudo ?? '').trim().toLowerCase();
    }
    static indexer(donnees) {
        this.donnees = donnees;
        this.indexPseudo = new Map(donnees.joueurs.map(j => [this.normaliser(j.pseudo), j]));
        this.indexId = new Map(donnees.joueurs.map(j => [j.id, j]));
    }
    static charger() {
        if (this.donnees) return this.donnees;
        try {
            const donnees = JSON.parse(localStorage.getItem(this.CLE));
            if (Array.isArray(donnees?.joueurs)) {
                if (donnees.format === 'compact') {
                    donnees.joueurs = donnees.joueurs.map(([id, pseudo, x, y]) => ({id, pseudo, x, y}));
                    delete donnees.format;
                }
                this.indexer(donnees);
                return donnees;
            }
        } catch (e) {
            console.error(e);
        }
        return null;
    }
    static async actualiser() {
        if (this.requete) return this.requete;
        this.requete = this.telecharger();
        try {
            return await this.requete;
        } finally {
            this.requete = null;
        }
    }
    static async telecharger() {
        const reponse = await fetch(this.URL, {
            credentials: 'same-origin',
            cache: 'no-store'
        });
        if (!reponse.ok) {
            throw new Error(`Erreur HTTP ${reponse.status}`);
        }
        const exportJoueurs = await reponse.json();
        if (!Array.isArray(exportJoueurs) || !exportJoueurs.length) {
            throw new Error('Export des joueurs invalide');
        }
        const joueurs = exportJoueurs.map(j => ({
            pseudo: String(j.pseudo ?? '').trim(),
            id: Number(j.id),
            x: Number(j.x ?? NaN),
            y: Number(j.y ?? NaN)
        }));
        if (joueurs.some(j => !j.pseudo || !Number.isSafeInteger(j.id) || j.id <= 0 || !Number.isFinite(j.x) || !Number.isFinite(j.y))) {
            throw new Error('Données des joueurs incomplètes');
        }
        const donnees = {
            serveur: location.hostname.split('.')[0],
            actualisation: Date.now(),
            joueurs
        };
        localStorage.setItem(this.CLE, JSON.stringify(donnees));
        this.indexer(donnees);
        return donnees;
    }
    static parPseudo(pseudo) {
        this.charger();
        return this.indexPseudo.get(this.normaliser(pseudo)) ?? null;
    }
    static parId(id) {
        this.charger();
        return this.indexId.get(Number(id)) ?? null;
    }
    static liste() {
        return this.charger()?.joueurs ?? [];
    }
    static derniereActualisation() {
        return this.charger()?.actualisation ?? null;
    }
    static distance(pseudo1, pseudo2) {
        const j1 = this.parPseudo(pseudo1);
        const j2 = this.parPseudo(pseudo2);
        if (!j1 || !j2) return null;
        return Math.hypot(j2.x - j1.x, j2.y - j1.y);
    }
    static urlConvoi(pseudo) {
        const joueur = this.parPseudo(pseudo);
        return joueur ? `/commerce.php?ID=${joueur.id}` : null;
    }
    static exporter() {
        const donnees = this.charger();
        if (!donnees) return;
        const blob = new Blob([JSON.stringify(donnees, null, 4)], {
            type: 'application/json'
        });
        const url = URL.createObjectURL(blob);
        const lien = document.createElement('a');
        lien.href = url;
        lien.download = `joueurs_${location.hostname.split('.')[0]}.json`;
        lien.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}
