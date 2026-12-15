class Ponte {
    static init() {
        "use strict";
        if (window.top !== window.self) return;
        const pseudo = document.querySelector("#pseudo")?.textContent.trim();
        if (!pseudo) return;
        const CLE = "fz_ponte_fin:" + pseudo;
        const lire = () => { try { return Number(localStorage.getItem(CLE)) || 0; } catch (e) { return 0; } };
        const ecrire = (v) => { try { localStorage.setItem(CLE, String(v)); } catch (e) { } };

        // Sur la page de la Reine : on retient la fin du compte à rebours le plus long.
        if (location.pathname.toLowerCase().endsWith("/reine.php")) {
            let max = 0;
            for (const sc of document.querySelectorAll("script")) {
                for (const m of sc.textContent.matchAll(/reste\((\d+)\s*,/g)) max = Math.max(max, Number(m[1]));
            }
            if (max > 0) ecrire(Date.now() + max * 1000);
            else if (lire() > Date.now()) ecrire(Date.now()); // plus aucune ponte affichée
        }

        let boite = null;
        // Colle le message juste sous le menu du haut, sans décaler la page.
        function placer() {
            const menu = document.getElementById("menu_horizontal");
            const bas = menu ? menu.getBoundingClientRect().bottom + window.scrollY : 80;
            boite.style.top = (bas + 3) + "px";
        }
        function duree(ms) {
            const t = Math.ceil(ms / 1000);
            const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
            return (h ? h + " h " : "") + String(m).padStart(2, "0") + " min " + String(sec).padStart(2, "0") + " s";
        }
        function verifier() {
            const fin = lire();
            const reste = fin - Date.now();
            // Rien à afficher sans ponte connue, ou s’il reste 48 h ou plus.
            if (!fin || reste >= 48 * 3600 * 1000) { boite?.remove(); boite = null; return; }
            const finie = reste <= 0;
            if (!boite) {
                boite = document.createElement("div");
                boite.style.cssText = "position:absolute;left:50%;transform:translateX(-50%);width:max-content;max-width:65vw;padding:1px 7px;font-size:10.5px;line-height:15px;font-weight:bold;text-align:center;color:#fff;border-radius:6px;z-index:9999;";
                const lien = document.createElement("a");
                lien.href = "/Reine.php";
                lien.style.color = "#fff";
                const fermer = document.createElement("button");
                fermer.type = "button";
                fermer.textContent = "✕";
                fermer.style.cssText = "margin-left:6px;cursor:pointer;font-size:10px;padding:0 5px;line-height:14px;";
                fermer.onclick = () => { ecrire(0); verifier(); };
                boite.append(lien, fermer);
                document.body.appendChild(boite);
            }
            boite.firstChild.textContent = finie ? "🥚 Pontes finies ! Relancer" : "🥚 Fin des pontes dans " + duree(reste);
            boite.lastChild.style.display = finie ? "" : "none";
            boite.style.background = finie ? "#b3261e" : "#4a4d3c";
            placer();
        }
        verifier();
        setInterval(verifier, 1000);
    }
}
