/* globals __ setLocalStorage */
// Keyboard navigation with vim-like keys. Off by default, turned on in the settings
// menu ("Keyboard navigation (vim keys)"). Press ? on any page for the list of keys
(() => {
	'use strict';

	const SETTING = 'vimkeys';
	const CURSOR_CLASS = 'vim-cursor';
	const MARGIN = 12; // minimum space around things, in px
	const SCROLL_PADDING = 0.15; // the cursor is kept this far (share of the window height) from the top and bottom edges
	const MIN_SCROLL_PADDING = 50; // px
	const SEQUENCE_TIMEOUT = 800; // ms to type the second key of "gg"

	let enabled = localStorage.getItem(SETTING) === 'true';

	const path = location.pathname;
	const page =
		/^\/[^/]+\/(?:manage\/)?thread\/\d+\.html$/.test(path) ? 'thread' :
		/catalog\.html$/.test(path) ? 'catalog' :
		/^\/[^/]+\/(?:manage\/)?(?:index|\d+)\.html$/.test(path) || /^\/[^/]+\/$/.test(path)
			|| path === '/overboard.html' ? 'board' :
		'other';

	// The board of this page, from its address. The overboard (/catalog.html and
	// /overboard.html) mixes boards, so it has none: there it comes from the selected thread
	const pathBoard = (path.match(/^\/([^/]+)\/(?:manage\/)?(?:thread\/|catalog\.html|index\.html|\d+\.html|$)/) || [])[1] || null;

	// ---------- setting ----------

	// the settings menu is built on DOMContentLoaded, and announces itself with this
	window.addEventListener('settingsReady', () => {
		const checkbox = document.getElementById('vimkeys-setting');
		if (!checkbox) { return; }
		checkbox.checked = enabled;
		checkbox.addEventListener('change', () => {
			setLocalStorage(SETTING, checkbox.checked);
			setEnabled(checkbox.checked);
		});
	});

	// changed in another tab
	window.addEventListener('storage', e => {
		if (e.key === SETTING) { setEnabled(e.newValue === 'true'); }
	});

	function setEnabled(on) {
		enabled = on;
		if (on) {
			ensureStyle();
		} else {
			setCursor(null);
			const help = document.getElementById('vim-help');
			if (help) { help.remove(); }
			clearTimeout(pendingTimer);
			pending = null;
		}
	}

	// ---------- style ----------

	// the cursor uses the same colours the themes give to a linked post
	// (.anchor:target + .post-container), so it follows whatever theme is active
	function ensureStyle() {
		if (document.getElementById('vim-style')) { return; }
		const style = document.createElement('style');
		style.id = 'vim-style';
		style.textContent = `
			.post-container.${CURSOR_CLASS}, .catalog-tile.${CURSOR_CLASS} {
				background-color: var(--highlighted-post-color) !important;
				border-color: var(--highlighted-post-outline-color) !important;
			}
			@media only screen and (max-width: 600px) {
				.post-container.${CURSOR_CLASS} .post-info {
					border-bottom: 1px solid var(--highlighted-post-outline-color);
				}
			}
			#vim-help {
				position: fixed; right: 10px; bottom: 10px; z-index: 1000;
				box-sizing: border-box; padding: 8px 12px; font-size: 13px; line-height: 1.6;
				background: var(--post-color); color: var(--font-color);
				border: 1px solid var(--post-outline-color); border-radius: 10px;
			}
			#vim-help .vim-line { display: flex; gap: 12px; }
			#vim-help kbd { flex: 0 0 8em; font-family: monospace; font-weight: bold; }
		`;
		document.head.appendChild(style);
	}

	// ---------- items the cursor moves over ----------

	const isVisible = el => {
		const r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0;
	};

	function getItems() {
		const selector = page === 'catalog' ? '.catalog-tile' : '.thread .post-container';
		return Array.from(document.querySelectorAll(selector)).filter(isVisible);
	}

	let cursor = null;

	function currentItem(items) {
		if (cursor && cursor.isConnected && items.includes(cursor)) { return cursor; }
		// a live update may have replaced the element: look it up again
		if (cursor && cursor.dataset && cursor.dataset.postId) {
			const again = items.find(i => i.dataset.postId === cursor.dataset.postId);
			if (again) { return again; }
		}
		return null;
	}

	function setCursor(el) {
		if (cursor) { cursor.classList.remove(CURSOR_CLASS); }
		cursor = el;
		if (!el) { return; }
		el.classList.add(CURSOR_CLASS);
		ensureVisible(el);
	}

	// The bottom of the navbar when it is a fixed bar across the top (narrow
	// screens), so nothing is scrolled under it. On wide screens it is a side
	// column and takes no vertical space, so 0
	function navbarBottom() {
		const nav = document.querySelector('.navbar');
		if (!nav || getComputedStyle(nav).position !== 'fixed') { return 0; }
		const r = nav.getBoundingClientRect();
		const isTopBar = r.top <= 0 && r.width >= window.innerWidth - 5 && r.height < window.innerHeight / 2;
		return isTopBar ? r.bottom : 0;
	}

	// Scrolls only when the cursor is closer to an edge than the padding, and then
	// far enough that the next (or previous) post shows a little
	function ensureVisible(el) {
		const padding = Math.max(MIN_SCROLL_PADDING, Math.round(window.innerHeight * SCROLL_PADDING));
		const topLimit = navbarBottom() + padding;
		const bottomLimit = window.innerHeight - padding;
		const r = el.getBoundingClientRect();
		if (r.height > bottomLimit - topLimit) {
			// too tall to fit: show its start
			window.scrollBy(0, r.top - topLimit);
		} else if (r.top < topLimit) {
			window.scrollBy(0, r.top - topLimit);
		} else if (r.bottom > bottomLimit) {
			window.scrollBy(0, r.bottom - bottomLimit);
		}
	}

	// the top-most item on screen, where the cursor starts
	function firstOnScreen(items) {
		return items.find(i => i.getBoundingClientRect().top >= navbarBottom())
			|| items.find(i => i.getBoundingClientRect().bottom > navbarBottom())
			|| items[items.length - 1];
	}

	function step(delta) {
		const items = getItems();
		if (items.length === 0) { return; }
		const current = currentItem(items);
		if (!current) {
			setCursor(firstOnScreen(items));
			return;
		}
		const next = items[items.indexOf(current) + delta];
		if (next) { setCursor(next); }
	}

	// the catalog is a grid, so up and down pick the closest tile in the next row
	function stepRow(direction) {
		const items = getItems();
		if (items.length === 0) { return; }
		const current = currentItem(items);
		if (!current) {
			setCursor(firstOnScreen(items));
			return;
		}
		const center = el => {
			const r = el.getBoundingClientRect();
			return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
		};
		const c = center(current);
		const candidates = items
			.filter(i => i !== current)
			.map(i => ({ el: i, ...center(i) }))
			.filter(i => direction > 0 ? i.y > c.y + c.h / 2 : i.y < c.y - c.h / 2);
		if (candidates.length === 0) { return; }
		const nearestY = direction > 0
			? Math.min(...candidates.map(i => i.y))
			: Math.max(...candidates.map(i => i.y));
		const row = candidates.filter(i => Math.abs(i.y - nearestY) < c.h / 2);
		row.sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x));
		setCursor(row[0].el);
	}

	// next/previous thread on a board index
	function stepThread(delta) {
		const items = getItems();
		const ops = items.filter(i => i.classList.contains('op'));
		if (ops.length === 0) { return; }
		const current = currentItem(items);
		if (!current) {
			setCursor(delta > 0 ? ops.find(o => o.getBoundingClientRect().top > MARGIN) || ops[0] : ops[0]);
			return;
		}
		const index = items.indexOf(current);
		const target = delta > 0
			? items.slice(index + 1).find(i => i.classList.contains('op'))
			: items.slice(0, index).reverse().find(i => i.classList.contains('op'));
		if (target) { setCursor(target); }
	}

	function goFirst() {
		const items = getItems();
		window.scrollTo(0, 0);
		if (items.length > 0) { setCursor(items[0]); window.scrollTo(0, 0); }
	}

	function goLast() {
		const items = getItems();
		if (items.length > 0) { setCursor(items[items.length - 1]); }
		window.scrollTo(0, document.documentElement.scrollHeight);
	}

	// ---------- actions ----------

	function openLink(el) {
		if (!el) { return null; }
		return el.querySelector('a[href*="/thread/"]');
	}

	function threadLinkOf(item) {
		if (page === 'catalog') {
			return openLink(item);
		}
		const op = item.classList.contains('op') ? item : item.closest('.thread').querySelector('.op');
		return op && (op.querySelector('.post-links a[href*="/thread/"]') || openLink(op));
	}

	// A click made while Shift is held counts as Shift+click, which browsers open in
	// a new window, and O is typed with Shift. So the tab is opened after Shift is
	// released
	let afterShiftUp = null;
	window.addEventListener('keyup', e => {
		if (afterShiftUp && !e.shiftKey) {
			const run = afterShiftUp;
			afterShiftUp = null;
			setTimeout(run, 0);
		}
	}, true);

	function openInNewTab(url) {
		const run = () => {
			const opener = document.createElement('a');
			opener.href = url;
			opener.target = '_blank';
			opener.rel = 'noopener';
			opener.click();
		};
		afterShiftUp = run;
		setTimeout(() => { // in case the key release never arrives
			if (afterShiftUp === run) { afterShiftUp = null; run(); }
		}, 1500);
	}

	function openCurrent(newTab) {
		if (page === 'thread') { return; }
		const items = getItems();
		const current = currentItem(items);
		const link = current && threadLinkOf(current);
		if (!link) { return; }
		if (newTab) {
			openInNewTab(link.href);
		} else {
			location.href = link.href;
		}
	}

	function openReply() {
		const button = document.querySelector('a[href="#postform"]')
			|| document.querySelector('.bottom-reply');
		if (button) {
			button.click(); // the site's own handler opens and focuses the form
		} else if (document.getElementById('postform')) {
			location.hash = '#postform';
		}
	}

	function quoteCurrent() {
		const current = currentItem(getItems());
		if (!current || page === 'catalog') { return; }
		const quoter = current.querySelector('.post-quoters');
		if (!quoter) { return; }
		if (page === 'thread') {
			quoter.click(); // adds >>number to the reply box
		} else if (quoter.firstElementChild) {
			quoter.firstElementChild.click(); // opens the thread with the reply box
		}
	}

	// Files of the selected post that the site can expand. Attachments (data-attachment
	// true) are plain downloads, and other types (tegaki replays) have no expanded view
	function expandableFiles(post) {
		return Array.from(post.querySelectorAll('.post-file-src'))
			.filter(f => /^(image|video|audio)$/.test(f.dataset.type)
				&& f.dataset.attachment !== 'true'
				&& f.querySelector('.file-thumb'));
	}

	// The site expands and collapses a file when its .post-file-src is clicked,
	// so clicking it works the same for images, videos and audio
	const isExpanded = file => file.querySelector('.file-thumb').style.display === 'none';
	const isLoading = file => file.querySelector('.file-thumb').style.opacity === '0.5';

	// images load before they show, so wait for it and then scroll to it
	function showWhenOpen(file) {
		let tries = 0;
		const timer = setInterval(() => {
			tries += 1;
			if (isExpanded(file)) {
				clearInterval(timer);
				ensureVisible(file);
			} else if (tries > 40) { // gave up after 4 seconds
				clearInterval(timer);
			}
		}, 100);
	}

	// v opens the first file, the next v closes it and opens the second, and so on.
	// After the last one it closes everything, and the next v starts over
	function expandFiles() {
		const post = currentItem(getItems());
		if (!post || page === 'catalog') { return; }
		const files = expandableFiles(post);
		if (files.length === 0) { return; }
		if (files.some(isLoading)) { return; } // still loading, the site ignores clicks now

		const open = files.map(isExpanded).lastIndexOf(true);
		if (open >= 0) { files[open].click(); }
		const next = files[open + 1];
		if (next) {
			next.click();
			showWhenOpen(next);
		} else {
			ensureVisible(post); // the post got shorter, keep the cursor in view
		}
	}

	function goUp() {
		if ((page === 'thread' || page === 'catalog') && pathBoard) {
			location.href = `/${pathBoard}/index.html`;
		} else if (page === 'board' || page === 'catalog') {
			location.href = '/index.html';
		}
	}

	// index or catalog of a board: the page's own board, or on the overboard the
	// board of the selected thread (select one with j / k first)
	function goBoardPage(name) {
		const current = currentItem(getItems());
		const board = pathBoard || (current && current.dataset.board);
		if (board) { location.href = `/${board}/${name}.html`; }
	}

	function goPage(delta) {
		if (page !== 'board') { return; }
		// page links look like index.html, 2.html, 3.html; the current one is bold
		const links = Array.from(document.querySelectorAll('.bottom-pages a, nav.pages a'))
			.filter(a => /^\[\d+\]$/.test(a.textContent.trim()));
		const current = links.findIndex(a => a.classList.contains('bold'));
		if (current >= 0 && links[current + delta]) {
			location.href = links[current + delta].href;
		}
	}

	function focusFilter() {
		const filter = document.getElementById('catalogfilter');
		if (filter) { filter.focus(); filter.select(); return true; }
		return false;
	}

	// ---------- help ----------

	// The first column is the keys themselves and is not translated. The texts are
	// translated, so every string here must also be listed in tools/festrings.json
	function helpLines() {
		return [
			['j / k', __('next / previous')],
			['h / l', __('left / right (catalog)')],
			['J / K', __('next / previous thread (index)')],
			['gg / G', __('first / last')],
			['Enter / O', __('open thread / in new tab')],
			['r', __('reply box')],
			['q', __('quote the selected post')],
			['v', __('view the files of the post one by one')],
			['u', __('up one level')],
			['a', __('all (overboard)')],
			['c / i', __('catalog / index of the (selected) board')],
			['[ / ]', __('previous / next page (index)')],
			['/', __('filter (catalog)')],
			['Esc', __('leave field / close reply box / clear')],
			['Ctrl + Enter', __('send the post (in the reply box)')],
			['?', __('this help')],
		];
	}

	function toggleHelp() {
		const existing = document.getElementById('vim-help');
		if (existing) { existing.remove(); return; }
		const box = document.createElement('div');
		box.id = 'vim-help';
		// plain divs: the site styles <table> with a width, background and border
		helpLines().forEach(([key, text]) => {
			const line = document.createElement('div');
			line.className = 'vim-line';
			const kbd = document.createElement('kbd');
			kbd.textContent = key;
			const label = document.createElement('span');
			label.textContent = text;
			line.append(kbd, label);
			box.appendChild(line);
		});
		document.body.appendChild(box);
	}

	// ---------- key handling ----------

	// checkboxes, buttons and hidden fields do not take typed text, so a focused
	// one (e.g. after clicking it) must not block the keys
	const NON_TEXT_INPUTS = /^(checkbox|radio|button|submit|reset|file|image|range|color|hidden)$/;
	const isTyping = el => el && (
		el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
		|| el.tagName === 'INPUT' && !NON_TEXT_INPUTS.test(el.type)
	);

	// the settings menu and other modals sit on top of the page
	function isModalOpen() {
		const modal = document.querySelector('.modal');
		return Boolean(modal) && getComputedStyle(modal).display !== 'none';
	}

	function escape() {
		const help = document.getElementById('vim-help');
		if (help) { help.remove(); return; }
		const postForm = document.getElementById('postform');
		const close = postForm && postForm.querySelector('.close');
		// the form is position: fixed, so offsetParent cannot be used
		if (postForm && close && getComputedStyle(postForm).display !== 'none') {
			close.click();
			return;
		}
		setCursor(null);
	}

	let pending = null;
	let pendingTimer;

	// True for browser shortcuts (Ctrl+L, Alt+Left, ...) that must be left alone.
	// AltGr, used to type [ and ] on many layouts (Portuguese, German, ...), is
	// reported as Ctrl+Alt on Windows, so that is not a shortcut
	function isShortcut(e) {
		const altGr = (e.getModifierState && e.getModifierState('AltGraph'))
			|| e.ctrlKey && e.altKey && e.key.length === 1 && !/[a-z0-9]/i.test(e.key);
		if (altGr) { return false; }
		if (e.ctrlKey || e.metaKey) { return true; }
		// Alt with a named key (Alt+Enter, Alt+Left) is a shortcut. Alt with a
		// character is how Mac layouts type symbols, so it is allowed
		return e.altKey && e.key.length > 1;
	}

	function onKeyDown(e) {
		if (!enabled) { return; }
		if (e.vimHandled) { return; } // already seen (the listener is on both window and document)
		e.vimHandled = true;
		if (e.isComposing || isShortcut(e)) { return; }

		if (isTyping(e.target)) {
			if (e.key === 'Escape') { e.target.blur(); }
			return;
		}
		if (isModalOpen()) { return; }

		const key = e.key;
		let handled = true;

		if (pending === 'g') {
			clearTimeout(pendingTimer);
			pending = null;
			if (key === 'g') {
				goFirst();
				e.preventDefault();
				return;
			}
		}

		switch (key) {
			case 'j': page === 'catalog' ? stepRow(1) : step(1); break;
			case 'k': page === 'catalog' ? stepRow(-1) : step(-1); break;
			case 'h': if (page === 'catalog') { step(-1); } else { handled = false; } break;
			case 'l': if (page === 'catalog') { step(1); } else { handled = false; } break;
			case 'J': if (page === 'board') { stepThread(1); } else { handled = false; } break;
			case 'K': if (page === 'board') { stepThread(-1); } else { handled = false; } break;
			case 'g':
				pending = 'g';
				pendingTimer = setTimeout(() => { pending = null; }, SEQUENCE_TIMEOUT);
				break;
			case 'G': goLast(); break;
			case 'Enter': {
				// do not hijack Enter on a focused link or button
				if (/^(A|BUTTON)$/.test(e.target.tagName)) { return; }
				openCurrent(false);
				break;
			}
			case 'o': openCurrent(false); break;
			case 'O': openCurrent(true); break;
			case 'r': openReply(); break;
			case 'q': quoteCurrent(); break;
			case 'v': expandFiles(); break;
			case 'u': goUp(); break;
			case 'c': goBoardPage('catalog'); break;
			case 'i': goBoardPage('index'); break;
			case 'a': location.href = '/catalog.html'; break;
			case '[': goPage(-1); break;
			case ']': goPage(1); break;
			case '/': handled = focusFilter(); break;
			case 'Escape': escape(); break;
			case '?': toggleHelp(); break;
			default: handled = false;
		}
		if (handled) {
			e.preventDefault();
			e.stopPropagation();
		}
	}

	// capture phase, so nothing on the page can swallow the keys before this runs
	window.addEventListener('keydown', onKeyDown, true);
	document.addEventListener('keydown', onKeyDown, true);

	// ---------- start ----------

	// Keys only reach this script if the page itself holds keyboard focus. A frame
	// that grabs focus on load (a captcha, say) would take every key until the
	// user clicks. So for the first seconds, take focus back, unless the user
	// has already pressed or clicked something
	let interacted = false;
	['mousedown', 'touchstart', 'keydown'].forEach(type => {
		window.addEventListener(type, () => { interacted = true; }, { capture: true, once: true, passive: true });
	});
	function claimFocus() {
		if (!enabled || interacted) { return; }
		const active = document.activeElement;
		if (active && active.tagName === 'IFRAME') { active.blur(); }
		window.focus();
	}

	window.addEventListener('DOMContentLoaded', () => {
		if (enabled) { ensureStyle(); }
		claimFocus();
		window.addEventListener('load', claimFocus);
		[500, 1500, 3000].forEach(ms => setTimeout(claimFocus, ms));
	});
})();
