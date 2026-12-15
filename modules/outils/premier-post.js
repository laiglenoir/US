class PremierPost {
    static init() {
        installerBoutonForum('fz-premier-post', 'Premier post', forum => {
            const premier = [...forum.querySelectorAll('[id^="editTopic"], [id^="editMessage"]')].find(el => el.getClientRects().length && el.textContent.trim());
            const cible = premier || forum.querySelector(':scope > h2') || forum;
            cible.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, true);

    }
}
