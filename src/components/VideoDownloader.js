import React, { useState, useRef } from 'react';
import axios from 'axios';
import { saveAs } from 'file-saver';
import { FiDownload, FiLink, FiAlertCircle, FiCheckCircle, FiLoader } from 'react-icons/fi';
import './VideoDownloader.css';

const VideoDownloader = () => {
  const [url, setUrl] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fileName, setFileName] = useState('');
  const cancelTokenRef = useRef(null);

  const validateUrl = (url) => {
    const urlPattern = /^(https?:\/\/)?([\da-z\.-]+)\.([a-z\.]{2,6})([\/\w \.-]*)*\/?$/;
    return urlPattern.test(url);
  };

  const getFileNameFromUrl = (url) => {
    try {
      const pathname = new URL(url).pathname;
      const filename = pathname.split('/').pop();
      return filename || 'video';
    } catch {
      return 'video';
    }
  };

  const downloadVideo = async () => {
    if (!url.trim()) {
      setError('Please enter a valid URL');
      return;
    }

    if (!validateUrl(url)) {
      setError('Please enter a valid URL format');
      return;
    }

    setError('');
    setSuccess('');
    setIsDownloading(true);
    setDownloadProgress(0);

    // Create a cancel token
    cancelTokenRef.current = axios.CancelToken.source();

    try {
      const filename = getFileNameFromUrl(url);
      setFileName(filename);

      const response = await axios({
        method: 'GET',
        url: url,
        responseType: 'blob',
        cancelToken: cancelTokenRef.current.token,
        onDownloadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setDownloadProgress(progress);
          }
        },
        headers: {
          'Accept': 'video/*,*/*',
        },
        timeout: 300000, // 5 minutes timeout
      });

      // Determine file extension based on content type
      const contentType = response.headers['content-type'] || '';
      let extension = '.mp4'; // default
      
      if (contentType.includes('webm')) extension = '.webm';
      else if (contentType.includes('avi')) extension = '.avi';
      else if (contentType.includes('mov')) extension = '.mov';
      else if (contentType.includes('mkv')) extension = '.mkv';
      else if (contentType.includes('flv')) extension = '.flv';

      const finalFileName = filename.includes('.') ? filename : `${filename}${extension}`;

      // Save the file
      saveAs(response.data, finalFileName);
      
      setSuccess(`Video downloaded successfully as ${finalFileName}`);
      setDownloadProgress(100);
    } catch (error) {
      if (axios.isCancel(error)) {
        setError('Download cancelled');
      } else if (error.code === 'ECONNABORTED') {
        setError('Download timeout. Please try again.');
      } else if (error.response) {
        setError(`Download failed: ${error.response.status} ${error.response.statusText}`);
      } else if (error.request) {
        setError('Network error. Please check your connection and try again.');
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
      setDownloadProgress(0);
    } finally {
      setIsDownloading(false);
      cancelTokenRef.current = null;
    }
  };

  const cancelDownload = () => {
    if (cancelTokenRef.current) {
      cancelTokenRef.current.cancel('Download cancelled by user');
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !isDownloading) {
      downloadVideo();
    }
  };

  return (
    <div className="video-downloader">
      <div className="container">
        <div className="header">
          <h1>
            <FiLink className="header-icon" />
            Video Downloader
          </h1>
          <p>Download videos from online live links</p>
        </div>

        <div className="download-form">
          <div className="input-group">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Enter video URL (e.g., https://example.com/video.mp4)"
              className={`url-input ${error ? 'error' : ''}`}
              disabled={isDownloading}
            />
            <button
              onClick={isDownloading ? cancelDownload : downloadVideo}
              disabled={!url.trim() && !isDownloading}
              className={`download-btn ${isDownloading ? 'cancel' : ''}`}
            >
              {isDownloading ? (
                <>
                  <FiLoader className="spinning" />
                  Cancel
                </>
              ) : (
                <>
                  <FiDownload />
                  Download
                </>
              )}
            </button>
          </div>

          {isDownloading && (
            <div className="progress-container">
              <div className="progress-info">
                <span>Downloading {fileName}...</span>
                <span>{downloadProgress}%</span>
              </div>
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${downloadProgress}%` }}
                ></div>
              </div>
            </div>
          )}

          {error && (
            <div className="message error-message">
              <FiAlertCircle />
              {error}
            </div>
          )}

          {success && (
            <div className="message success-message">
              <FiCheckCircle />
              {success}
            </div>
          )}
        </div>

        <div className="supported-formats">
          <h3>Supported Formats</h3>
          <div className="format-list">
            <span className="format-tag">MP4</span>
            <span className="format-tag">WebM</span>
            <span className="format-tag">AVI</span>
            <span className="format-tag">MOV</span>
            <span className="format-tag">MKV</span>
            <span className="format-tag">FLV</span>
          </div>
        </div>

        <div className="instructions">
          <h3>How to use:</h3>
          <ol>
            <li>Copy the direct link to a video file</li>
            <li>Paste the URL in the input field above</li>
            <li>Click "Download" or press Enter</li>
            <li>Wait for the download to complete</li>
          </ol>
          <p className="note">
            <strong>Note:</strong> This works with direct video file links. 
            For streaming services, you may need specialized tools.
          </p>
        </div>
      </div>
    </div>
  );
};

export default VideoDownloader;