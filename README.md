# Video Downloader React App

A modern, responsive React application for downloading videos from online live links with real-time progress tracking and error handling.

## Features

- ✨ **Modern UI/UX**: Beautiful, responsive design with glassmorphism effects
- 📥 **Direct Downloads**: Download videos from direct file links
- 📊 **Progress Tracking**: Real-time download progress with percentage and progress bar
- 🎯 **Multiple Formats**: Support for MP4, WebM, AVI, MOV, MKV, FLV formats
- 🚫 **Cancellable Downloads**: Cancel downloads in progress
- ⚡ **Fast Performance**: Optimized with modern React hooks
- 📱 **Mobile Responsive**: Works perfectly on all device sizes
- 🛡️ **Error Handling**: Comprehensive error handling with user-friendly messages
- 🔗 **URL Validation**: Smart URL validation and filename detection

## How to Use

1. **Enter Video URL**: Paste a direct link to a video file in the input field
2. **Download**: Click the "Download" button or press Enter
3. **Monitor Progress**: Watch the real-time progress bar
4. **Save**: The video will be automatically saved to your downloads folder

## Supported Video Formats

- **MP4** - Most common video format
- **WebM** - Web-optimized format
- **AVI** - Audio Video Interleave
- **MOV** - QuickTime format
- **MKV** - Matroska video
- **FLV** - Flash video

## Installation & Setup

```bash
# Install dependencies
npm install

# Start the development server
npm start

# Build for production
npm run build
```

## Project Structure

```
src/
├── components/
│   ├── VideoDownloader.js    # Main video downloader component
│   └── VideoDownloader.css   # Component styling
├── App.js                    # Main app component
├── App.css                   # App styling
└── index.js                  # React entry point
```

## Technical Details

- **React 18**: Latest React with hooks and modern features
- **Axios**: HTTP client for downloads with progress tracking
- **FileSaver**: Browser file saving functionality
- **React Icons**: Beautiful Feather icons
- **CSS3**: Modern styling with gradients and animations

## Browser Support

- Chrome (recommended)
- Firefox
- Safari
- Edge

## Important Notes

- This app works with **direct video file links** only
- For streaming services (YouTube, Netflix, etc.), specialized tools are required
- Large files may take time to download depending on your internet connection
- Some websites may block direct downloads due to CORS policies

## Contributing

Feel free to submit issues and pull requests to improve this application.

## License

MIT License - feel free to use this project for personal or commercial purposes.
