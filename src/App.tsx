import React, { useMemo, useRef, useState } from 'react'

function humanFileSize(bytes: number | null): string {
	if (!bytes || bytes <= 0) return '—'
	const thresh = 1024
	const units = ['B','KB','MB','GB','TB']
	let u = 0
	let b = bytes
	while (b >= thresh && u < units.length - 1) {
		b /= thresh
		u++
	}
	return `${b.toFixed(1)} ${units[u]}`
}

export default function App() {
	const [url, setUrl] = useState('')
	const [filename, setFilename] = useState('video.mp4')
	const [isDownloading, setIsDownloading] = useState(false)
	const [progress, setProgress] = useState(0)
	const [totalBytes, setTotalBytes] = useState<number | null>(null)
	const [error, setError] = useState<string | null>(null)
	const videoRef = useRef<HTMLVideoElement | null>(null)

	const downloadHref = useMemo(() => {
		const q = new URLSearchParams({ url, filename, attachment: '1' })
		return `/api/download?${q.toString()}`
	}, [url, filename])

	async function handleStreamToFile() {
		setError(null)
		if (!url) {
			setError('Enter a URL')
			return
		}
		setIsDownloading(true)
		setProgress(0)
		setTotalBytes(null)
		try {
			const q = new URLSearchParams({ url })
			const res = await fetch(`/api/download?${q.toString()}`)
			if (!res.ok || !res.body) throw new Error('Failed to fetch stream')
			const contentLength = res.headers.get('content-length')
			const total = contentLength ? parseInt(contentLength, 10) : null
			setTotalBytes(total)
			const reader = res.body.getReader()
			const chunks: Uint8Array[] = []
			let received = 0
			for (;;) {
				const { done, value } = await reader.read()
				if (done) break
				if (value) {
					received += value.length
					chunks.push(value)
					if (total) setProgress(Math.round((received / total) * 100))
				}
			}
			const blob = new Blob(chunks)
			const objectUrl = URL.createObjectURL(blob)
			const a = document.createElement('a')
			a.href = objectUrl
			a.download = filename || 'video'
			document.body.appendChild(a)
			a.click()
			a.remove()
			URL.revokeObjectURL(objectUrl)
		} catch (e: any) {
			setError(e?.message || 'Download failed')
		} finally {
			setIsDownloading(false)
		}
	}

	async function handlePlayInline() {
		setError(null)
		if (!url) {
			setError('Enter a URL')
			return
		}
		try {
			const q = new URLSearchParams({ url })
			const src = `/api/download?${q.toString()}`
			if (videoRef.current) {
				videoRef.current.src = src
				await videoRef.current.play()
			}
		} catch (e: any) {
			setError(e?.message || 'Playback failed')
		}
	}

	return (
		<div style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 800, margin: '0 auto' }}>
			<h1 style={{ marginBottom: 16 }}>Video Downloader</h1>
			<div style={{ display: 'grid', gap: 12 }}>
				<input
					type="url"
					placeholder="Paste video URL (direct file link or m3u8/mp4/webm)"
					value={url}
					onChange={(e) => setUrl(e.target.value)}
					style={{ padding: 10, fontSize: 16 }}
				/>
				<input
					type="text"
					placeholder="Save as filename"
					value={filename}
					onChange={(e) => setFilename(e.target.value)}
					style={{ padding: 10, fontSize: 16 }}
				/>
				<div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
					<a href={downloadHref} download={filename}>
						<button disabled={!url || isDownloading}>Direct download</button>
					</a>
					<button onClick={handleStreamToFile} disabled={!url || isDownloading}>
						Stream to file
					</button>
					<button onClick={handlePlayInline} disabled={!url || isDownloading}>
						Play inline
					</button>
				</div>
				{isDownloading && (
					<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
						<progress value={progress} max={100} style={{ width: 240 }} />
						<span>{progress}%</span>
						<span>of {humanFileSize(totalBytes)}</span>
					</div>
				)}
				{error && <div style={{ color: 'crimson' }}>{error}</div>}
				<video ref={videoRef} controls style={{ width: '100%', marginTop: 16 }} />
			</div>
			<p style={{ marginTop: 16, color: '#666' }}>
				Note: Some streaming sites use DRM or tokenized endpoints that cannot be downloaded.
			</p>
		</div>
	)
}