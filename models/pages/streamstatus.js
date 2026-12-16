'use strict';

const stream = require(__dirname+'/../../lib/stream/stream.js');

module.exports = async (req, res, next) => {
	let status;
	try {
		status = await stream.status();
	} catch (err) {
		return next(err);
	}
	return res.set('Cache-Control', 'no-store').json(status);
};
