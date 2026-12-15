class Horloge {
    static ID = 'fz-clock'; static CLE_STOCKAGE = 'fz-horloge-active'; static FALLBACK_TOP = 95; static GAP_TOP = 2; static GAP_RIGHT = 22; static clock = null; static intervalle = null; static active = true;
    static init() {
        if (window.top !== window.self) return;
        if (document.getElementById(this.ID)) return;
        this.active = localStorage.getItem(this.CLE_STOCKAGE) !== '0';
        this.clock = document.createElement('div');
        this.clock.id = this.ID;
        this.clock.style.cssText = ` position: fixed; top: ${this.FALLBACK_TOP}px; right: clamp(4px, 1vw, 12px); z-index: 999999; font-family: Arial, sans-serif; font-size: clamp(12px, 1.5vw, 14px); font-weight: bold; text-align: right; white-space: nowrap; pointer-events: none; padding: 2px 3px; background: #454737; color: #ffffff; border-radius: 5px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25); `;
        document.body.appendChild(this.clock);
        Boutons.ajouter('fz_boutonHorloge', 'Horloge', () => this.basculer(), '#', 'menuFourmiliere');
        this.appliquerEtat();
        window.addEventListener('resize', () => this.place());
        window.addEventListener('scroll', () => this.place(), { passive: true });
        window.addEventListener('load', () => this.place());
        setTimeout(() => this.place(), 1000);
    }
    static basculer() { this.active = !this.active; localStorage.setItem(this.CLE_STOCKAGE, this.active ? '1' : '0'); this.appliquerEtat(); }
    static appliquerEtat() { this.clock.style.display = this.active ? '' : 'none'; if (this.active) { this.update(); this.place(); if (this.intervalle === null) { this.intervalle = setInterval(() => this.update(), 250); } } else { clearInterval(this.intervalle); this.intervalle = null; } }
    static place() {
        if (!this.clock || !this.active) return;
        const banner = document.getElementById('menu');
        const centre = document.getElementById('centre');
        const droite = document.getElementById('droite');
        const largeur = document.documentElement.clientWidth;
        if (banner) { const r = banner.getBoundingClientRect(); this.clock.style.top = Math.max(0, r.bottom) + this.GAP_TOP + 'px'; } else { this.clock.style.top = this.FALLBACK_TOP + 'px'; }
        if (droite && droite.getBoundingClientRect().width > 0) {
            const r = droite.getBoundingClientRect(); this.clock.style.right = Math.max(0, largeur - r.left) + this.GAP_RIGHT + 'px';
        } else if (centre) {
            const r = centre.getBoundingClientRect(); this.clock.style.right = Math.max(0, largeur - r.right) + this.GAP_RIGHT + 'px';
        } else { this.clock.style.right = this.GAP_RIGHT + 'px'; }
    }
    static update() {
        const d = new Date();
        const heure = [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
        if (this.clock.textContent !== heure) this.clock.textContent = heure;
    }
}
