'use strict';
module.exports = {
	regexMarkdown: /@marta/mi,
	markdown: (permissions, match) => {
		return `<a href='/faq.html#doar'>${match}</a>`;
	},
};
