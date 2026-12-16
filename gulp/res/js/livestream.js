/* globals __ */
window.addEventListener('DOMContentLoaded', () => {

	const LINK_ID = 'livestream-link';
	const LINK_TEXT = '🔴 Live'; // change label here
	const LINK_BASE = 'https://miau.gg/'; // change destination here
	const POLL_MS = 300000;
	const CACHE_KEY = 'livestream-state';

	//append the stream name to the base url, e.g. https://miau.gg/l29utp0
	const buildHref = (name) => {
		return name ? LINK_BASE + encodeURIComponent(name) : LINK_BASE;
	};

	const readCache = () => {
		try {
			const raw = localStorage.getItem(CACHE_KEY);
			return raw ? JSON.parse(raw) : null;
		} catch (e) {
			return null;
		}
	};

	const writeCache = (data) => {
		try {
			localStorage.setItem(CACHE_KEY, JSON.stringify({
				live: !!(data && data.live === true),
				name: (data && data.name) || null,
			}));
		} catch (e) {}
	};

	const render = (data) => {
		const navbar = document.querySelector('.navbar-top');
		if (!navbar) {
			return;
		}
		const live = data && data.live === true;
		const href = buildHref(data && data.name);
		const existing = document.getElementById(LINK_ID);
		if (live && !existing) {
			const link = document.createElement('a');
			link.id = LINK_ID;
			link.className = 'nav-item rainbow';
			link.href = href;
			link.target = '_blank';
			link.rel = 'noopener noreferrer';
			link.textContent = (typeof __ === 'function' ? __(LINK_TEXT) : LINK_TEXT);
			//insert after the 2nd a.nav-item i.e. before the board links
			const items = navbar.querySelectorAll('a.nav-item');
			const anchor = items[1] ? items[1].nextElementSibling : null;
			if (anchor) {
				navbar.insertBefore(link, anchor);
			} else {
				navbar.appendChild(link);
			}
		} else if (live && existing) {
			//stream name can change between streams, keep the href current
			if (existing.getAttribute('href') !== href) {
				existing.href = href;
			}
		} else if (!live && existing) {
			existing.remove();
		}
	};

	const check = () => {
		fetch('/stream.json', { cache: 'no-store' })
			.then(res => res.json())
			.then(data => {
				writeCache(data);
				render(data);
			})
			.catch(() => {});
	};

	//paint from last known state immediately, then confirm with the server
	render(readCache());
	check();
	setInterval(check, POLL_MS);

});
