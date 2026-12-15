class Commun {
    static get page() { return location.pathname.split("/").filter(Boolean).pop()?.toLowerCase() || ""; }
    static NIVEAU_MAX_DEFAUT = 55;
    static NIVEAU_MAX_CLE = 'fz_rc_niveau_max';
    static niveauMaxValide(n) { return Number.isSafeInteger(n) && n >= 10 && n <= 100; }
    static lireNiveauMax() {
        try {
            const valeur = localStorage.getItem(this.NIVEAU_MAX_CLE);
            if (valeur !== null && this.niveauMaxValide(Number(valeur))) return Number(valeur);
        } catch (e) { /* stockage indisponible */ }
        return this.NIVEAU_MAX_DEFAUT;
    }
    static NIVEAU_MAX = this.lireNiveauMax();
    static NOMS = Object.freeze(['Jeune Soldate Naine', 'Soldate Naine', 'Naine d’Élite', 'Jeune Soldate', 'Soldate', 'Concierge', 'Concierge d’Élite', 'Artilleuse', 'Artilleuse d’Élite', 'Soldate d’Élite', 'Tank', 'Tank d’Élite', 'Tueuse', 'Tueuse d’Élite']);
    static NOMS_PLURIELS = Object.freeze(['Jeunes Soldates Naines', 'Soldates Naines', 'Naines d’Élites', 'Jeunes Soldates', 'Soldates', 'Concierges', 'Concierges d’Élites', 'Artilleuses', 'Artilleuses d’Élites', 'Soldates d’Élites', 'Tanks', 'Tanks d’Élites', 'Tueuses', 'Tueuses d’Élites']);
    static ALIAS = Object.freeze([
        ['jeune soldate naine', 'jeunes soldates naines', 'jsn'], ['soldate naine', 'soldates naines', 'sn'], ["naine d'elite", "naines d'elite", 'ne'],
        ['jeune soldate', 'jeunes soldates', 'js'], ['soldate', 'soldates', 's'], ['concierge', 'concierges', 'c'],
        ["concierge d'elite", "concierges d'elite", 'ce'], ['artilleuse', 'artilleuses', 'a'], ["artilleuse d'elite", "artilleuses d'elite", 'ae'],
        ["soldate d'elite", "soldates d'elite", 'se'], ['tank', 'tanks', 'tk'], ["tank d'elite", "tanks d'elite", 'tke'],
        ['tueuse', 'tueuses', 'tu'], ["tueuse d'elite", "tueuses d'elite", 'tue']
    ]);
    static INDEX_UNITES = new Map(this.ALIAS.flatMap((items, i) => items.map(a => [a, i])));
    static fmt(n) { return Number.isFinite(n) ? Math.round(n).toLocaleString('fr-FR') : '—'; }
    static somme(a) { return a.reduce((s, v) => s + v, 0); }
    static norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim(); }
    static echapper(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    static indexUnite(libelle) {
        const s = this.norm(libelle).replace(/\.$/, '').replace(/d'\s*elites\b/g, "d'elite");
        return this.INDEX_UNITES.get(s) ?? -1;
    }
    static armee(texte) {
        const resultat = Array(this.NOMS.length).fill(0), inconnues = [];
        for (const morceau of texte.replace(/\.$/, '').split(/\s*,\s*/)) {
            const m = morceau.trim().match(/^([\d\s\u00a0\u202f]+)\s+(.+)$/);
            if (!m) { if (morceau.trim()) inconnues.push(morceau.trim()); continue; }
            const i = this.indexUnite(m[2]);
            if (i < 0) inconnues.push(morceau.trim()); else resultat[i] += this.nombre(m[1]);
        }
        return { unites: resultat, inconnues };
    }
    static retirerPerte(unites, pertes) {
        const a = unites.slice();
        let reste = pertes;
        for (let i = 0; i < a.length && reste > 0; i++) {
            const n = Math.min(a[i], reste);
            a[i] -= n; reste -= n;
        }
        return { unites: a, excedent: reste };
    }
    static nettoyer(texte) {
        let s = String(texte || '');
        if (/<(?:br|div|p|td|tr|table|span|a)\b/i.test(s)) {
            const doc = new DOMParser().parseFromString(s, 'text/html');
            doc.querySelectorAll('br').forEach((e) => e.replaceWith('\n'));
            doc.querySelectorAll('tr,p,div').forEach((e) => e.append('\n'));
            s = doc.body.textContent || '';
        }
        return s.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/\r/g, '\n').replace(/[\u00a0\u202f]/g, ' ');
    }
    static lireDate(texte) {
        const re = /(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})[^\d]{0,12}?(\d{1,2})\s*[h:]\s*(\d{2})/g;
        let m, dernier = null;
        while ((m = re.exec(String(texte || '')))) dernier = m;
        if (!dernier) return null;
        const annee = Number(dernier[3]) < 100 ? 2000 + Number(dernier[3]) : Number(dernier[3]);
        const [jour, mois, heure, minute] = [dernier[1], dernier[2], dernier[4], dernier[5]].map(Number);
        const ms = Date.UTC(annee, mois - 1, jour, heure, minute);
        const d = new Date(ms);
        if (d.getUTCFullYear() !== annee || d.getUTCMonth() !== mois - 1 || d.getUTCDate() !== jour || d.getUTCHours() !== heure || d.getUTCMinutes() !== minute) return null;
        return { ms, texte: `${String(jour).padStart(2, '0')}/${String(mois).padStart(2, '0')}/${annee} ${String(heure).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
    }
    static UNITES = Object.freeze({
        VIE: Object.freeze([8, 10, 13, 16, 20, 30, 40, 10, 12, 27, 35, 50, 50, 55]),
        ATT: Object.freeze([3, 5, 7, 10, 15, 1, 1, 30, 35, 24, 55, 80, 50, 55]),
        DEF: Object.freeze([2, 4, 6, 9, 14, 25, 35, 15, 18, 23, 1, 1, 50, 55]),
    });
    static nombre(texte) { return parseInt(String(texte ?? '').replace(/\D/g, ''), 10) || 0; }
    static pseudo = '';
    static alliance = '';
    static initialiser() {
        this.pseudo = document.getElementById('pseudo')?.textContent.trim() ?? '';
        this.alliance = document.getElementById('tag_alliance')?.textContent.trim() ?? '';
    }
    static get comptePlus() { return document.querySelector('#menuComptePlus a.boutonStatJoueur')?.textContent.trim() === 'Stat'; }
    static mutationConcerne(mutations, selecteur) {
        return mutations.some(m => {
            if (m.target.nodeType === 1 && m.target.closest(selecteur)) return true;
            return [...m.addedNodes, ...m.removedNodes].some(n => n.nodeType === 1 && (n.matches(selecteur) || n.querySelector(selecteur)));
        });
    }
    static attaqueAutorisee(attaquant, cible) { return cible * 2 >= attaquant && cible < attaquant * 3; }

}
