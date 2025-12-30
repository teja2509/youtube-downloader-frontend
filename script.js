// Configuration - Update this with your Render backend URL
const BACKEND_URL = 'https://youtube-downloader-backend.onrender.com'; // Your Render URL// Replace with your Render URL

class YouTubeDownloader {
    constructor() {
        this.currentDownload = null;
        this.eventSource = null;
        this.init();
    }

    init() {
        // DOM Elements
        this.urlInput = document.getElementById('urlInput');
        this.pasteBtn = document.getElementById('pasteBtn');
        this.getFormatsBtn = document.getElementById('getFormatsBtn');
        this.clearBtn = document.getElementById('clearBtn');
        this.cancelBtn = document.getElementById('cancelBtn');
        this.formatsSection = document.getElementById('formatsSection');
        this.formatOptions = document.getElementById('formatOptions');
        this.downloadSection = document.getElementById('downloadSection');
        this.progressFill = document.getElementById('progressFill');
        this.progressText = document.getElementById('progressText');
        this.fileInfo = document.getElementById('fileInfo');
        this.loading = document.getElementById('loading');

        // Event Listeners
        this.pasteBtn.addEventListener('click', () => this.pasteFromClipboard());
        this.getFormatsBtn.addEventListener('click', () => this.getFormats());
        this.clearBtn.addEventListener('click', () => this.clearAll());
        this.cancelBtn.addEventListener('click', () => this.cancelDownload());

        // Allow Enter key to trigger format fetching
        this.urlInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.getFormats();
            }
        });
    }

    async pasteFromClipboard() {
        try {
            const text = await navigator.clipboard.readText();
            this.urlInput.value = text;
            this.showNotification('URL pasted from clipboard!', 'success');
        } catch (err) {
            console.error('Failed to paste:', err);
            this.showNotification('Failed to paste from clipboard', 'error');
        }
    }

    async getFormats() {
        const url = this.urlInput.value.trim();
        
        if (!url) {
            this.showNotification('Please enter a YouTube URL', 'warning');
            return;
        }

        if (!this.isValidYouTubeUrl(url)) {
            this.showNotification('Please enter a valid YouTube URL', 'error');
            return;
        }

        try {
            this.showLoading(true);
            
            const response = await fetch(`${BACKEND_URL}/api/formats`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ url })
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data = await response.json();
            
            if (data.error) {
                throw new Error(data.error);
            }

            this.displayFormats(data.formats);
            this.formatsSection.style.display = 'block';
            this.showNotification('Formats loaded successfully!', 'success');

        } catch (error) {
            console.error('Error fetching formats:', error);
            this.showNotification(`Failed to load formats: ${error.message}`, 'error');
        } finally {
            this.showLoading(false);
        }
    }

    displayFormats(formats) {
        this.formatOptions.innerHTML = '';
        
        if (!formats || formats.length === 0) {
            this.formatOptions.innerHTML = '<p class="no-formats">No formats available</p>';
            return;
        }

        // Group formats by type
        const videoFormats = formats.filter(f => f.type === 'video');
        const audioFormats = formats.filter(f => f.type === 'audio');

        // Display video formats
        if (videoFormats.length > 0) {
            const videoHeader = document.createElement('div');
            videoHeader.className = 'format-header';
            videoHeader.innerHTML = '<h4><i class="fas fa-video"></i> Video Formats</h4>';
            this.formatOptions.appendChild(videoHeader);

            videoFormats.forEach(format => {
                const formatBtn = this.createFormatButton(format);
                formatBtn.classList.add('video');
                this.formatOptions.appendChild(formatBtn);
            });
        }

        // Display audio formats
        if (audioFormats.length > 0) {
            const audioHeader = document.createElement('div');
            audioHeader.className = 'format-header';
            audioHeader.innerHTML = '<h4><i class="fas fa-music"></i> Audio Formats</h4>';
            this.formatOptions.appendChild(audioHeader);

            audioFormats.forEach(format => {
                const formatBtn = this.createFormatButton(format);
                formatBtn.classList.add('audio');
                this.formatOptions.appendChild(formatBtn);
            });
        }
    }

    createFormatButton(format) {
        const button = document.createElement('button');
        button.className = 'format-btn';
        
        const sizeText = format.filesize ? 
            ` (${this.formatFileSize(format.filesize)})` : '';
        
        button.innerHTML = `
            <div class="format-main">
                <strong>${format.quality}</strong>
                <span class="format-ext">${format.ext.toUpperCase()}</span>
            </div>
            <div class="format-info">
                ${format.type === 'video' ? 'Video+Audio' : 'Audio Only'}${sizeText}
            </div>
        `;

        button.addEventListener('click', () => this.startDownload(format));
        return button;
    }

    async startDownload(format) {
        const url = this.urlInput.value.trim();
        
        try {
            this.showDownloadSection();
            this.showNotification('Starting download...', 'info');

            // Create SSE connection for progress updates
            const eventSourceUrl = `${BACKEND_URL}/api/download?url=${encodeURIComponent(url)}&quality=${format.quality}&format=${format.type}`;
            
            this.eventSource = new EventSource(eventSourceUrl);
            
            this.eventSource.onopen = () => {
                console.log('SSE connection opened');
            };

            this.eventSource.addEventListener('connected', (event) => {
                console.log('Connected to download stream');
            });

            this.eventSource.addEventListener('progress', (event) => {
                const data = JSON.parse(event.data);
                this.updateProgress(data.progress);
            });

            this.eventSource.addEventListener('filename', (event) => {
                const data = JSON.parse(event.data);
                this.fileInfo.innerHTML = `
                    <i class="fas fa-file-download"></i>
                    Downloading: <strong>${data.filename}</strong>
                `;
            });

            this.eventSource.addEventListener('complete', (event) => {
                console.log('Download completed');
                this.showNotification('Download completed!', 'success');
                this.eventSource.close();
                this.currentDownload = null;
                this.cancelBtn.style.display = 'none';
            });

            this.eventSource.onerror = (error) => {
                console.error('SSE error:', error);
                this.showNotification('Download error occurred', 'error');
                this.eventSource.close();
                this.cancelBtn.style.display = 'none';
            };

            // Start direct download
            const downloadUrl = `${BACKEND_URL}/api/download?url=${encodeURIComponent(url)}&quality=${format.quality}&format=${format.type}`;
            
            // Create invisible iframe for download
            const iframe = document.createElement('iframe');
            iframe.style.display = 'none';
            iframe.src = downloadUrl;
            document.body.appendChild(iframe);
            
            this.currentDownload = iframe;
            this.cancelBtn.style.display = 'block';

        } catch (error) {
            console.error('Download error:', error);
            this.showNotification(`Download failed: ${error.message}`, 'error');
        }
    }

    updateProgress(percentage) {
        this.progressFill.style.width = `${percentage}%`;
        this.progressText.textContent = `${percentage}%`;
    }

    showDownloadSection() {
        this.downloadSection.style.display = 'block';
        this.updateProgress(0);
        this.fileInfo.innerHTML = '';
    }

    cancelDownload() {
        if (this.eventSource) {
            this.eventSource.close();
        }
        
        if (this.currentDownload && this.currentDownload.parentNode) {
            this.currentDownload.parentNode.removeChild(this.currentDownload);
        }
        
        this.currentDownload = null;
        this.cancelBtn.style.display = 'none';
        this.showNotification('Download cancelled', 'warning');
        this.updateProgress(0);
    }

    clearAll() {
        this.urlInput.value = '';
        this.formatsSection.style.display = 'none';
        this.downloadSection.style.display = 'none';
        this.formatOptions.innerHTML = '';
        this.updateProgress(0);
        this.fileInfo.innerHTML = '';
        
        if (this.eventSource) {
            this.eventSource.close();
        }
        
        this.currentDownload = null;
        this.cancelBtn.style.display = 'none';
        
        this.showNotification('Cleared all inputs', 'info');
    }

    showLoading(show) {
        this.loading.style.display = show ? 'flex' : 'none';
    }

    isValidYouTubeUrl(url) {
        const patterns = [
            /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.?be)\/.+$/,
            /^https?:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]{11}/,
            /^https?:\/\/youtu\.be\/[\w-]{11}/
        ];
        return patterns.some(pattern => pattern.test(url));
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    showNotification(message, type = 'info') {
        // Remove existing notifications
        const existing = document.querySelector('.notification');
        if (existing) existing.remove();

        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <i class="fas fa-${this.getNotificationIcon(type)}"></i>
            <span>${message}</span>
        `;

        document.body.appendChild(notification);

        // Add notification styles if not already present
        if (!document.querySelector('#notification-styles')) {
            const styles = document.createElement('style');
            styles.id = 'notification-styles';
            styles.textContent = `
                .notification {
                    position: fixed;
                    top: 20px;
                    right: 20px;
                    padding: 15px 25px;
                    border-radius: 10px;
                    color: white;
                    display: flex;
                    align-items: center;
                    gap: 15px;
                    z-index: 10000;
                    animation: slideIn 0.3s ease;
                    max-width: 400px;
                    box-shadow: 0 5px 15px rgba(0,0,0,0.2);
                }
                .notification.success { background: linear-gradient(135deg, #28a745, #20c997); }
                .notification.error { background: linear-gradient(135deg, #dc3545, #fd7e14); }
                .notification.warning { background: linear-gradient(135deg, #ffc107, #fd7e14); }
                .notification.info { background: linear-gradient(135deg, #17a2b8, #20c997); }
                @keyframes slideIn {
                    from { transform: translateX(100%); opacity: 0; }
                    to { transform: translateX(0); opacity: 1; }
                }
            `;
            document.head.appendChild(styles);
        }

        // Auto remove notification
        setTimeout(() => {
            if (notification.parentNode) {
                notification.style.animation = 'slideOut 0.3s ease';
                setTimeout(() => notification.remove(), 300);
            }
        }, 3000);
    }

    getNotificationIcon(type) {
        const icons = {
            'success': 'check-circle',
            'error': 'exclamation-circle',
            'warning': 'exclamation-triangle',
            'info': 'info-circle'
        };
        return icons[type] || 'info-circle';
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.downloader = new YouTubeDownloader();
});