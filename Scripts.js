/* Script that applies to all pages */
(() => {
    'use strict';

    const DATA_URL = 'Data/items.csv';
    const FALLBACK_URL = 'Data/items.js';
    const STORAGE_KEYS = { collection: 'bl3.collection', wishlist: 'bl3.wishlist' };
    const PAGE = document.body.dataset.page;
    const IS_SAVED_PAGE = PAGE === 'collection' || PAGE === 'wishlist';
    const PAGE_CATEGORY = { legendary: 'Legendary', unique: 'Unique' };
    const PAGE_CHARACTER = { amara: 'Amara', fl4k: 'FL4K', moze: 'Moze', zane: 'Zane' };
    const NO_ELEMENT = '__none';

    // Elements that exist on this page (the home page has no grid or filters)
    const $ = (id) => document.getElementById(id);
    const grid = $('grid');
    const filterBox = $('filters');
    const statusLine = $('status');
    const resultCount = $('result-count');
    const emptyBox = $('empty');
    const cardTemplate = $('card-template');

    /* helper functions */
    function debounce(fn, ms) {
        let timer;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), ms);
        };
    }

    // Short message under the result count ("Carrier added to your collection.")
    function msg(message) {
        if (statusLine) statusLine.textContent = message;
    }

    /* CSV loading */
    function parseCSV(text) {
        const rows = [];
        let row = [], field = '', inQuotes = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (inQuotes) {
                if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
                else if (ch === '"') inQuotes = false;
                else field += ch;
            } else if (ch === '"') inQuotes = true;
            else if (ch === ',') { row.push(field); field = ''; }
            else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && text[i + 1] === '\n') i++;
                row.push(field); field = '';
                if (row.length > 1 || row[0] !== '') rows.push(row);
                row = [];
            } else field += ch;
        }
        if (field !== '' || row.length) { row.push(field); rows.push(row); }
        return rows;
    }

    // Tries CSV first, if an error occurs it uses a .js script version that loads as a backup.
    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const tag = document.createElement('script');
            tag.src = src;
            tag.onload = resolve;
            tag.onerror = () => reject(new Error(`could not load ${src}`));
            document.head.append(tag);
        });
    }

    async function getCSVText() {
        try {
            const response = await fetch(DATA_URL);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.text();
        } catch (err) {
            await loadScript(FALLBACK_URL);
            if (typeof window.ITEMS_CSV !== 'string') throw err;
            return window.ITEMS_CSV;
        }
    }

    async function loadItems() {
        const [header, ...records] = parseCSV(await getCSVText());
        return records.map((cells) => {
            const r = Object.fromEntries(header.map((name, i) => [name, (cells[i] || '').trim()]));
            return {
                id: r.id,
                category: r.category,
                name: r.name,
                brand: r.brand,
                type: r.type,
                character: r.character,
                elements: r.elements ? r.elements.split('|') : [],
                worldDrop: r.world_drop === 'Yes',
                dropRate: r.drop_rate,
                droppedBy: r.dropped_by,
                quest: r.quest,
                location: r.location,
                summary: r.summary,
                redText: r.red_text,
            };
        });
    }

    /* collection and wishlist saved lists (in local storage) */
    function readList(key) {
        try {
            const value = JSON.parse(localStorage.getItem(key));
            return Array.isArray(value) ? value : [];
        } catch (err) {
            return [];
        }
    }

    const lists = {
        collection: new Set(readList(STORAGE_KEYS.collection)),
        wishlist: new Set(readList(STORAGE_KEYS.wishlist)),
    };
    let storageWarned = false;

    function saveList(name) {
        try {
            localStorage.setItem(STORAGE_KEYS[name], JSON.stringify([...lists[name]]));
        } catch (err) {
            // Private mode / storage blocked: lists still work, but only until the tab closes
            if (!storageWarned) {
                storageWarned = true;

                const warning = $('storage-warning');

                if (warning) {
                    warning.hidden = false;
                }

                console.warn('Unable to save list: ', err);
            }
        }
    }

    function addTo(name, id) { lists[name].add(id); saveList(name); }
    function removeFrom(name, id) { lists[name].delete(id); saveList(name); }

    /* app state */
    const app = { items: [], byId: new Map() };

    function getCompletion(items) {

        const total = items.length;
        const collected = items.filter(
            (item) => lists.collection.has(item.id)
        ).length;
        const remaining = total - collected;
        const percentage = total === 0
            ? 0
            : (collected / total) * 100;
        return {
            total, collected, remaining, percentage
        };
    }

    function updateProgressBar(id, stats) {

        const bar = $(id);
        const text = $(id + '-text');

        if (!bar || !text) return;

        if (typeof jQuery !== 'undefined' && typeof jQuery.fn.progressbar === 'function') {
            jQuery(bar).progressbar({
                value: stats.percentage
            });
        }

        text.textContent =
            `${stats.collected} of ${stats.total} collected ` +
            `(${stats.percentage.toFixed(1)}%)`;
    }

    function renderHunterStats() {

        const container = $('hunter-stats');

        if (!container) return;

        container.replaceChildren();

        for (const [page, character] of Object.entries(PAGE_CHARACTER)) {

            const items = app.items.filter(
                (item) => item.type === 'Class Mod' &&
                    item.character === character
            );

            const stats = getCompletion(items);
            const card = document.createElement('article');

            card.classList.add('hunter-stat', page);

            const heading = document.createElement('h3');
            heading.textContent = character;

            const progress = document.createElement('div');
            progress.id = `progress-${page}`;
            progress.classList.add('loot-progress');

            const text = document.createElement('p');
            text.id = `progress-${page}-text`;

            const link = document.createElement('a');
            link.href = `${character}.html`;
            link.textContent = 'View Class Mods';

            card.append(heading, progress, text, link);

            container.append(card);
            updateProgressBar(progress.id, stats);
        }
    }

    function updateDashboard() {
        // Only run on the homepage
        if (!$('collection-dashboard')) return;

        const overall = getCompletion(app.items);
        const legendary = getCompletion(
            app.items.filter(
                (item) => item.category === 'Legendary'
            )
        );

        const unique = getCompletion(
            app.items.filter(
                (item) => item.category === 'Unique'
            )
        );

        const wishlistCount = app.items.filter(
            (item) => lists.wishlist.has(item.id)
        ).length;

        $('stat-total').textContent = overall.total;
        $('stat-collected').textContent = overall.collected;
        $('stat-wishlist').textContent = wishlistCount;
        $('stat-remaining').textContent = overall.remaining;

        updateProgressBar('progress-overall', overall);
        updateProgressBar('progress-legendary', legendary);
        updateProgressBar('progress-unique', unique);

        renderHunterStats();
    }

    // Fill every number on the page: data-count="collection|wishlist", data-total="Legendary|Unique"
    function refreshCounts() {
        document.querySelectorAll('[data-count]').forEach((node) => {
            node.textContent = lists[node.dataset.count].size;
        });
        document.querySelectorAll('[data-total]').forEach((node) => {
            node.textContent = app.items.filter((i) => i.category === node.dataset.total).length;
        });

        updateDashboard();
    }

    // items on this page, before filters are applied
    function pageItems() {
        if (IS_SAVED_PAGE) { return [...lists[PAGE]].map((id) => app.byId.get(id)).filter(Boolean); }
        if (PAGE_CHARACTER[PAGE]) {
            return app.items.filter(
                (item) => item.type === 'Class Mod' &&
                    item.character === PAGE_CHARACTER[PAGE]
            );
        }
        return app.items.filter((item) => item.category === PAGE_CATEGORY[PAGE]
            && item.type !== 'Class Mod');
    }

    function currentFilters() {
        const value = (id, fallback = '') => ($(id) ? $(id).value : fallback);
        return {
            q: value('f-name'), type: value('f-type'), element: value('f-element'),
            brand: value('f-brand'), category: value('f-category'), character: value('f-character'), sort: value('f-sort', 'name-asc'),
        };
    }

    function applyFilters(items) {
        const f = currentFilters();
        const q = f.q.trim().toLowerCase();
        const result = items.filter((item) => {
            if (q && !item.name.toLowerCase().includes(q)) return false;
            if (f.type && item.type !== f.type) return false;
            if (f.brand && item.brand !== f.brand) return false;
            if (f.category && item.category !== f.category) return false;
            if (f.character && item.character !== f.character) return false;
            if (f.element === NO_ELEMENT) { if (item.elements.length) return false; }
            else if (f.element && !item.elements.includes(f.element)) return false;
            return true;
        });

        const byName = (a, b) => a.name.localeCompare(b.name);
        const sorters = {
            'name-asc': byName,
            'name-desc': (a, b) => b.name.localeCompare(a.name),
            'type': (a, b) => a.type.localeCompare(b.type) || byName(a, b),
            'brand': (a, b) => a.brand.localeCompare(b.brand) || byName(a, b),
        };
        return result.sort(sorters[f.sort] || byName);
    }

    /* filters */
    function fillSelect(select, values) {

        if (!select) return;

        const sorted = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
        for (const value of sorted) {
            const option = document.createElement('option');
            option.value = option.textContent = value;
            select.append(option);
        }
    }

    function setupFilters() {
        const source = IS_SAVED_PAGE ? app.items : pageItems();
        fillSelect($('f-type'), source.map((i) => i.type));
        fillSelect($('f-brand'), source.map((i) => i.brand));
        fillSelect($('f-character'), source.map((i) => i.character));

        const rerender = debounce(render, 120);
        filterBox.addEventListener('input', (e) => (e.target.type === 'search' ? rerender() : render()));
        $('reset').addEventListener('click', () => {
            filterBox.querySelectorAll('input').forEach((box) => (box.value = ''));
            filterBox.querySelectorAll('select').forEach((box) => (box.selectedIndex = 0));
            render();
        });
    }

    /* cards */
    function syncToggle(button, item) {
        const on = lists[button.dataset.action.replace('toggle-', '')].has(item.id);
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', on);
        button.textContent = on ? button.dataset.labelOn : button.dataset.labelOff;
    }

    function buildCard(item) {
        const card = cardTemplate.content.firstElementChild.cloneNode(true);
        card.classList.add(item.category === 'Legendary' ? 'legendary' : 'epic');
        card.dataset.id = item.id;

        const field = (name) => card.querySelector(`[data-field="${name}"]`);
        const fill = (name, text) => {
            field(name).textContent = text;
            field(name).hidden = !text;
        };
        fill('name', item.name);
        fill('meta', [item.category, item.type, item.brand, item.elements.join(', ')].filter(Boolean).join(' \u00B7 '));
        fill('summary', item.summary);
        fill('redText', item.redText && `\u201C${item.redText}\u201D`);

        // drop rate/location
        const lines = [
            ['Drops from', item.droppedBy], ['Quest', item.quest], ['Location', item.location],
            ['Drop rate', item.dropRate], ['World drop', item.worldDrop ? 'Yes' : ''],
        ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
        const drops = field('drops');
        drops.replaceChildren(...lines.flatMap((line, i) =>
            i ? [document.createElement('br'), document.createTextNode(line)] : [document.createTextNode(line)]));
        drops.hidden = !lines.length;

        card.querySelectorAll('[data-action^="toggle"]').forEach((button) => syncToggle(button, item));
        const removeButton = card.querySelector('[data-action="remove"]');
        if (removeButton) removeButton.setAttribute('aria-label', `Remove ${item.name} from ${PAGE}`);
        return card;
    }

    function render() {
        const base = pageItems();
        const shown = applyFilters(base);
        resultCount.textContent = `Showing ${shown.length} of ${base.length} item${base.length === 1 ? '' : 's'}`;

        grid.replaceChildren(...shown.map(buildCard));

        // shows message from HTML when there is nothing to list
        emptyBox.hidden = shown.length > 0;
        const reason = base.length ? 'no-matches' : 'no-saved';
        emptyBox.querySelectorAll('[data-empty]').forEach((p) => (p.hidden = p.dataset.empty !== reason));
    }

    // handler for every button on every card
    function onCardClick(event) {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        const item = app.byId.get(button.closest('.loot-card').dataset.id);
        const action = button.dataset.action;

        if (action.startsWith('toggle-')) {
            // On Legendaries / Uniques the item stays on the page; only the button changes
            const list = action.replace('toggle-', '');
            if (lists[list].has(item.id)) {
                removeFrom(list, item.id);
                msg(`${item.name} removed from your ${list}.`);
            } else {
                addTo(list, item.id);
                msg(`${item.name} added to your ${list}.`);
            }
            syncToggle(button, item);
            refreshCounts();
            return;
        }

        if (action === 'remove') {
            removeFrom(PAGE, item.id);
            msg(`${item.name} removed from your ${PAGE}.`);
        } else if (action === 'found') {
            addTo('collection', item.id);
            removeFrom('wishlist', item.id);
            msg(`${item.name} moved to your collection.`);
        }
        refreshCounts();
        render();
    }

    /* start/load pages */
    function showError(error) {
        $('error-detail').textContent = error.message;
        $('file-hint').hidden = location.protocol !== 'file:';
        $('load-error').hidden = false;
    }

    function setupHunterMenu() {

        const button = jQuery('#hunter-button');
        const menu = jQuery('#hunter-menu');

        if (!button.length || !menu.length) return;

        // Initialize the jQuery UI menu widget
        menu.menu();
        // Highlight the current Vault Hunter
        if (PAGE_CHARACTER[PAGE]) {
            button.addClass('active');

            menu.find('a').filter(function () {
                return jQuery(this).text().trim() === PAGE_CHARACTER[PAGE];
            }).attr('aria-current', 'page');
        }
        // Remove the HTML hidden attribute and hide using jQuery
        menu.removeAttr('hidden').hide();

        // Open or close the dropdown
        button.on('click', function () {
            const isOpen = button.attr('aria-expanded') === 'true';
            button.attr('aria-expanded', String(!isOpen));
            menu.stop(true, true).slideToggle(150);
        });

        // Close when clicking outside the dropdown
        jQuery(document).on('click', function (event) {

            if (!jQuery(event.target).closest('.hunter-dropdown').length) {
                menu.stop(true, true).slideUp(150);
                button.attr('aria-expanded', 'false');
            }
        });

        // Close when Escape is pressed
        jQuery(document).on('keydown', function (event) {

            if (event.key === 'Escape' &&
                button.attr('aria-expanded') === 'true') {
                menu.stop(true, true).slideUp(150);
                button.attr('aria-expanded', 'false');
                button.trigger('focus');
            }
        });
    }

    async function init() {

        if (typeof jQuery !== 'undefined' &&
            typeof jQuery.fn.menu === 'function') {
            setupHunterMenu();
        }

        refreshCounts();
        try {
            app.items = await loadItems();
        } catch (error) {
            showError(error);
            return;
        }
        app.byId = new Map(app.items.map((item) => [item.id, item]));
        refreshCounts();

        if (grid) {
            setupFilters();
            grid.addEventListener('click', onCardClick);
            render();
        }

        window.addEventListener('storage', (event) => {
            for (const name of Object.keys(STORAGE_KEYS)) {
                if (event.key === STORAGE_KEYS[name]) lists[name] = new Set(readList(event.key));
            }
            refreshCounts();
            if (grid) render();
        });
    }

    init();
})();
