import express from 'express'
import fetch from 'node-fetch'

const app = express()
const PORT = process.env.PORT || 3001

app.get('/api/download', async (req, res) => {
	const url = req.query.url
	const filename = req.query.filename || 'video'
	const asAttachment = req.query.attachment === '1'
	if (!url) {
		return res.status(400).json({ error: 'Missing url' })
	}
	try {
		const upstream = await fetch(url, { redirect: 'follow' })
		// Forward status code (e.g., 200 or 206 for partial content)
		res.status(upstream.status)

		// Copy headers, but we may override a couple
		upstream.headers.forEach((value, key) => {
			// Skip content-disposition unless we set as attachment
			if (key.toLowerCase() === 'content-disposition') return
			res.setHeader(key, value)
		})

		// Always allow CORS for local usage
		res.setHeader('Access-Control-Allow-Origin', '*')

		if (asAttachment) {
			const safe = String(filename).replace(/[^a-zA-Z0-9-_\.]/g, '_')
			res.setHeader('Content-Disposition', `attachment; filename="${safe}"`)
		}

		if (!upstream.body) {
			return res.status(502).json({ error: 'No upstream body' })
		}

		upstream.body.pipe(res)
	} catch (err) {
		console.error(err)
		res.status(500).json({ error: 'Proxy failure' })
	}
})

app.listen(PORT, () => {
	console.log(`Proxy listening on http://localhost:${PORT}`)
})