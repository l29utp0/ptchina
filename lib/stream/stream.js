'use strict';

const crypto = require('crypto')
	, { streamWebhookSecret } = require(__dirname+'/../../configs/secrets.js')
	, cache = require(__dirname+'/../redis/redis.js');

//redis key holding current livestream state - constant name, NEVER a real stream key
const STREAM_KEY = 'livestream';

//header the provider sends the HMAC in (bunny/bfcdn "X-Bf-Signature", lowercased by node)
const SIGNATURE_HEADER = 'x-bf-signature';

//url = rtmp://host:1935/app/NAME?key=xxx -> NAME (never expose the ?key= part)
const getStreamName = (url) => {
	try {
		const parts = new URL(url).pathname.split('/').filter(Boolean);
		const segment = parts.length > 1 ? parts[1] : (parts[0] || null);
		if (!segment) {
			return null;
		}
		//segment is "STREAMID+NAME" e.g. keep only the NAME
		//if there is no "+", fall back to the whole segment
		return segment.includes('+') ? segment.split('+').pop() : segment;
	// eslint-disable-next-line no-unused-vars
	} catch (e) {
		return null;
	}
};

const verify = (rawBody, signature) => {
	if (!signature || !streamWebhookSecret) {
		return false;
	}
	const expected = crypto.createHmac('sha256', streamWebhookSecret)
		.update(rawBody)
		.digest('hex');
	const expectedBuf = Buffer.from(expected);
	const signatureBuf = Buffer.from(signature);
	if (expectedBuf.length !== signatureBuf.length) {
		return false;
	}
	return crypto.timingSafeEqual(expectedBuf, signatureBuf);
};

module.exports = {

	handleWebhookRoute: async (req, res) => {
		const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
		if (!rawBody) {
			return res.status(400).send('Missing body');
		}

		//auth first - a bad signature is the only thing that should 401
		if (!verify(rawBody, req.headers[SIGNATURE_HEADER])) {
			return res.status(401).send('Invalid signature');
		}

		//signature is valid from here on, so any further problem is a 400
		let payload;
		try {
			payload = JSON.parse(rawBody.toString('utf8'));
		} catch (e) {
			return res.status(400).send('Invalid JSON');
		}

		//provider sends the event FLAT, docs wrap it in "request" - accept both
		const event = (payload && payload.request) || payload;
		if (!event || !event.status) {
			return res.status(400).send('Malformed payload');
		}

		if (event.status === 'opening') {
			await cache.set(STREAM_KEY, {
				live: true,
				name: getStreamName(event.url),
				startedAt: event.time || new Date().toISOString(),
			});
		} else if (event.status === 'closing') {
			await cache.del(STREAM_KEY);
		} else {
			return res.status(400).send('Unknown status');
		}

		return res.json({ received: true });
	},

	//public-safe state: no url/stream key leaked
	status: async () => {
		const stream = await cache.get(STREAM_KEY);
		return stream && stream.live === true
			? { live: true, name: stream.name || null }
			: { live: false };
	},

};
