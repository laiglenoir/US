// ==UserScript==
// @name         Fourmizzz - Loader - Boîte à outils
// @namespace    fourmizzz-loader-boite-outils
// @version      1.1.1
// @description  Charge la boîte à outils depuis GitHub et conserve un cache de secours.
// @match        *://*.fourmizzz.fr/*
// @updateURL    https://raw.githubusercontent.com/Chutjetedis/Darkfourmis/main/loader-boite-outils.user.js
// @downloadURL  https://raw.githubusercontent.com/Chutjetedis/Darkfourmis/main/loader-boite-outils.user.js
// @run-at       document-end
// @noframes
// @grant        none
// ==/UserScript==
(function () {
    'use strict';
    const URL = 'https://raw.githubusercontent.com/Chutjetedis/Darkfourmis/main/boite-outils.js';
    const CLE = 'fz_loader_boite:boite-outils.js';
    const VALIDITE = 2 * 60 * 1000;
    const EXPIRATION = 3 * 24 * 3600 * 1000;
    const TIMEOUT = 20000;
    if (window.top !== window.self || window.__fzLoaderBoiteDemarre) return;
    window.__fzLoaderBoiteDemarre = true;
    function lireCache() {
        try {
            const c = JSON.parse(localStorage.getItem(CLE));
            return c && typeof c.source === 'string' && Number.isFinite(c.date) ? c : null;
        } catch (_) { return null; }
    }
    function ecrireCache(source) {
        try { localStorage.setItem(CLE, JSON.stringify({ source, date: Date.now() })); } catch (_) { }
    }
    function effacerCache() {
        try { localStorage.removeItem(CLE); } catch (_) { }
    }
    function alerter(message) {
        console.warn('[Loader Boîte à outils]', message);
        if (!document.body) return;
        const e = document.createElement('div');
        e.style.cssText = 'position:fixed;bottom:8px;left:8px;right:8px;z-index:2147483647;padding:8px;background:#ffe6ad;color:#432;border:1px solid #986;border-radius:4px;font:12px Arial,sans-serif';
        e.textContent = message;
        document.body.append(e);
        setTimeout(() => e.remove(), 10000);
    }
    async function telecharger() {
        const controle = new AbortController();
        const timer = setTimeout(() => controle.abort(), TIMEOUT);
        try {
            const r = await fetch(URL + '?t=' + Date.now(), { cache: 'no-store', signal: controle.signal });
            if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
            const source = await r.text();
            if (!source.trim()) throw new Error('Fichier vide');
            return source;
        } finally { clearTimeout(timer); }
    }
    function executer(source, origine) {
        let fn;
        try { fn = new Function(source); }
        catch (e) { alerter('Code invalide : ' + e.message); return false; }
        try { fn(); }
        catch (e) { console.error('[Loader Boîte à outils] Exécution', e); return true; }
        console.info('[Loader Boîte à outils]', origine, source.match(/^\/\/\s*@version\s+(\S+)/m)?.[1] || '?');
        return true;
    }
    async function charger() {
        const cache = lireCache();
        if (cache && Date.now() - cache.date < VALIDITE && executer(cache.source, 'cache')) return;
        try {
            const source = await telecharger();
            if (executer(source, 'GitHub')) { ecrireCache(source); return; }
        } catch (e) {
            alerter('Téléchargement impossible : ' + e.message);
            if (e.status === 404 || e.status === 410) { effacerCache(); return; }
        }
        if (cache && Date.now() - cache.date < EXPIRATION) executer(cache.source, 'cache de secours');
    }
    charger();
})();
