class ChaineTdcForum {
    static init() {
        if (location.hostname !== 's1.fourmizzz.fr') return;
        installerBoutonForum('fz-chaine-tdc', 'Chaîne TdC', forum => this.ouvrir(forum), false, forum => this.estSujet(forum));
    }
    static estSujet(forum) {
        const titre = Commun.norm(forum.querySelector(':scope > h2, :scope > h3')?.textContent || '');
        const commandes = [...forum.querySelectorAll('[onclick*="xajax_repondre"]')].map(e => e.getAttribute('onclick') || '');
        const ids = commandes.flatMap(t => [...t.matchAll(/xajax_repondre\s*\(\s*['"]?(\d+)/gi)].map(m => m[1]));
        if (ids.length) return ids.includes('404937');
        return titre.includes('chasseurs') && titre.includes('chaine tdc');
    }
    static texteMessage(message) {
        const convertir = n => {
            if (n.nodeType === 3) return n.textContent.replace(/[\r\n\t]+/g, ' ');
            if (n.nodeType !== 1) return '';
            if (n.matches('button, input, script, style, span[style*="float:right"], #fz-chaine-tdc')) return '';
            if (n.tagName === 'BR') return '\n';
            const t = [...n.childNodes].map(convertir).join('');
            if (['B', 'STRONG'].includes(n.tagName)) return `[b]${t}[/b]`;
            if (['I', 'EM'].includes(n.tagName)) return `[i]${t}[/i]`;
            if (n.tagName === 'U') return `[u]${t}[/u]`;
            if (n.tagName === 'A') return n.getAttribute('href') ? `[url=${n.getAttribute('href')}]${t}[/url]` : t;
            const couleur = n.getAttribute('color') || n.style?.color;
            const contenu = couleur ? `[color=${couleur}]${t}[/color]` : t;
            return ['DIV', 'P', 'LI'].includes(n.tagName) ? contenu + '\n' : contenu;
        };
        return [...message.childNodes].map(convertir).join('').trim();
    }
    static ouvrir(forum) {
        if (!forum?.textContent.trim()) return;
        document.getElementById('fz-chaine-panneau')?.remove();
        InterfaceGraphique.init();
        const p = document.createElement('section');
        p.id = 'fz-chaine-panneau';
        p.className = 'fz-panneau';
        p.innerHTML = `<div class="fz-entete"><strong class="fz-titre">Chaîne TdC</strong><button class="fz-bouton" type="button" data-fermer>Fermer</button></div><div class="fz-corps"><p>Préparer le texte depuis le dernier message source et les réponses visibles. Vérifiez le résultat avant publication.</p><label>Message source<textarea data-source style="width:100%;min-height:120px"></textarea></label><div class="fz-actions"><button class="fz-bouton" type="button" data-calcul>Préparer</button><button class="fz-bouton" type="button" data-copie>Copier</button></div><textarea data-resultat style="width:100%;min-height:180px" aria-label="Chaîne à copier"></textarea><p data-etat></p></div>`;
        document.body.append(p);
        const source = p.querySelector('[data-source]');
        const resultat = p.querySelector('[data-resultat]');
        const etat = p.querySelector('[data-etat]');
        const messages = [...forum.querySelectorAll('.messageForum')];
        const index = messages.findLastIndex(m => {
            const t = Commun.norm(m.textContent);
            return t.includes('passeurs haut') && t.includes('floodez');
        });
        const lireAuteur = message => {
            const e = message.previousElementSibling;
            if (!e?.classList.contains('auteurForum')) return null;
            const auteur = e.querySelector('a')?.textContent.trim();
            const date = SourceDonnees.dateForum(e.querySelector('span')?.textContent || '');
            return auteur ? { auteur, date } : null;
        };
        const reference = index >= 0 ? lireAuteur(messages[index])?.date || new Date() : new Date();
        const reponses = index >= 0 ? messages.slice(index + 1).flatMap(m => {
            const auteur = lireAuteur(m);
            return auteur ? [{ ...auteur, texte: m.innerText || m.textContent }] : [];
        }) : [];
        source.value = index >= 0 ? this.texteMessage(messages[index]) : '';
        if (index < 0) etat.textContent = 'Message source introuvable. Collez le texte du message de référence.';
        p.querySelector('[data-calcul]').onclick = () => {
            try {
                const r = ChaineTdc.preparer(source.value, reponses, reference);
                resultat.value = r.texte;
                etat.textContent = `${r.modifications} modification(s). ${reponses.length} réponse(s) visible(s). Publication manuelle uniquement.`;
            } catch (e) {
                resultat.value = '';
                etat.textContent = e.message;
            }
        };
        p.querySelector('[data-fermer]').onclick = () => p.remove();
        p.querySelector('[data-copie]').onclick = async () => {
            if (!resultat.value) return;
            resultat.focus(); resultat.select();
            try { await navigator.clipboard.writeText(resultat.value); etat.textContent = 'Texte copié.'; }
            catch (_) { etat.textContent = 'Sélectionnez puis copiez le texte manuellement.'; }
        };
    }
}
