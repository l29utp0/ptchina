/* Reopens a thread at the post you were reading and marks the last one read */
(() => {
	'use strict';

	// threads only: do nothing at all on the index, catalog and other pages
	const match = location.pathname.match(/^\/([^/]+)\/(?:manage\/)?thread\/(\d+)\.html$/);
	if (!match) { return; }

	const STORAGE_KEY = 'threadpositions';
	const MAX_THREADS = 100; // oldest entries are dropped past this
	const TOP_MARGIN = 40; // a post must reach below this to count as "being read"
	const LINE_CLASS = 'last-read-line';

	const threadKey = `${match[1]}/${match[2]}`;

	function readAll() {
		try {
			return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
		} catch (e) {
			return {};
		}
	}

	// This part must run in <head>, before the posts exist (so keep this file in
	// all.js). The catalog opens threads as 123.html#123 (the OP), which only
	// means "open this thread". Any other hash asks for a specific post
	const saved = readAll()[threadKey];
	const opHash = location.hash === `#${match[2]}`;
	const restoring = Boolean(saved) && (!location.hash || opHash);
	const show = () => { document.documentElement.style.visibility = ''; };
	if (restoring) {
		history.scrollRestoration = 'manual';
		if (opHash) {
			// removed before the OP is parsed, so the browser never jumps to it
			history.replaceState(history.state, '', location.pathname + location.search);
		}
		// keep the page blank until it is in the right place
		document.documentElement.style.visibility = 'hidden';
		setTimeout(show, 3000); // never leave it blank if something goes wrong
	}

	// wait for the posts to exist
	window.addEventListener('DOMContentLoaded', () => {
		// direct children only, so inline-expanded or floating copies are ignored
		const getPosts = () => document.querySelectorAll('.thread > .post-container[data-post-id]');
		if (getPosts().length === 0) {
			show();
			return;
		}

		function save() {
			const posts = Array.from(getPosts())
				.filter(p => p.getBoundingClientRect().height > 0); // height 0 = hidden
			// if scrolled past every post, remember the last one
			const post = posts.find(p => p.getBoundingClientRect().bottom > TOP_MARGIN)
				|| posts[posts.length - 1];
			if (!post) { return; }
			// the lowest post that fits on screen; a very long post may be the only one
			const lastRead = posts
				.filter(p => p.getBoundingClientRect().bottom <= window.innerHeight)
				.pop();
			const all = readAll();
			all[threadKey] = {
				id: Number(post.dataset.postId),
				offset: Math.round(post.getBoundingClientRect().top),
				lastId: Math.max(Number(post.dataset.postId), lastRead ? Number(lastRead.dataset.postId) : 0),
				time: Date.now(),
			};
			Object.keys(all)
				.sort((a, b) => all[b].time - all[a].time)
				.slice(MAX_THREADS)
				.forEach(k => delete all[k]);
			try {
				localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
			} catch (e) {
				console.error('Could not save thread position:', e);
			}
		}

		function startSaving() {
			// a hidden tab is not being read, so only save while it is visible,
			// plus once at the moment it gets hidden
			const saveIfVisible = () => {
				if (document.visibilityState === 'visible') { save(); }
			};
			let timeout;
			window.addEventListener('scroll', () => {
				clearTimeout(timeout);
				timeout = setTimeout(saveIfVisible, 200);
			}, { passive: true });
			// catch closing the tab before the timeout fires
			window.addEventListener('pagehide', saveIfVisible);
			document.addEventListener('visibilitychange', () => {
				if (document.visibilityState === 'hidden') { save(); }
			});
		}

		// another script may have set a hash since, e.g. to show your new post
		if (!restoring || location.hash) {
			show();
			startSaving();
			return;
		}

		function restore() {
			const posts = Array.from(getPosts());
			let target = posts.find(p => Number(p.dataset.postId) === saved.id);
			let offset = saved.offset;
			if (!target) {
				// post was deleted: go to the closest earlier one
				target = posts.filter(p => Number(p.dataset.postId) < saved.id).pop() || posts[0];
				offset = TOP_MARGIN;
			}
			window.scrollTo({
				top: window.scrollY + target.getBoundingClientRect().top - offset,
				behavior: 'instant',
			});
		}

		// images and other scripts can shift the page while it loads, so restore
		// again on load, unless the user has already started moving around
		let userMoved = false;
		['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(type => {
			window.addEventListener(type, () => { userMoved = true; }, { once: true, passive: true });
		});

		// an <hr> after the last post read, until the user scrolls
		function markLastRead() {
			const posts = Array.from(getPosts())
				.filter(p => p.getBoundingClientRect().height > 0); // height 0 = hidden
			if (posts.length === 0) { return; }
			// no line if all the posts fit on one screen together
			const height = posts[posts.length - 1].getBoundingClientRect().bottom
				- posts[0].getBoundingClientRect().top;
			if (height <= window.innerHeight) { return; }
			const post = posts.filter(p => Number(p.dataset.postId) <= saved.lastId).pop();
			// no line if nothing comes after it
			if (!post || post === posts[posts.length - 1]) { return; }
			const line = document.createElement('hr');
			line.className = LINE_CLASS;
			// styled here so it shows without any change to style.css. .thread is a
			// flex column, so without the stretch the line has no width
			line.style.cssText = 'align-self: stretch; margin: 2px 0 -3px; border: 0;';
			line.style.setProperty('border-top', '1px solid var(--danger)', 'important');
			post.after(line);
		}

		function removeLineOnScroll() {
			const startY = window.scrollY;
			const onScroll = () => {
				// ignore scrolling done by the page itself or by restore()
				if (!userMoved || Math.abs(window.scrollY - startY) < 20) { return; }
				document.querySelectorAll(`.${LINE_CLASS}`)
					.forEach(line => line.remove());
				window.removeEventListener('scroll', onScroll);
			};
			window.addEventListener('scroll', onScroll, { passive: true });
		}

		function finish() {
			setTimeout(() => {
				if (!userMoved) { restore(); }
				removeLineOnScroll();
				startSaving();
			}, 100);
		}

		markLastRead();
		restore();
		show();
		if (document.readyState === 'complete') {
			finish();
		} else {
			window.addEventListener('load', finish, { once: true });
		}
	});
})();
