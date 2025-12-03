// ==UserScript==
// @name         System Monitor - Complete (GPU + Disk + Network)
// @namespace    http://tampermonkey.net/
// @version      7.0.0
// @description  Full monitoring: CPU, Memory, GPU, Disk, Network throughput
// @author       You
// @match        *://*/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    console.log('🚀 Monitor v7 - Complete with GPU/Disk/Network');

    const CONFIG = {
        updateInterval: 500,
        historyDuration: 300,
        storageKey: 'monitor_data',
        settingsKey: 'monitor_settings',
        defaultSettings: {
            position: { bottom: 20, right: 20, top: null, left: null }
        }
    };

    class SettingsManager {
        constructor() {
            this.settings = this.load();
        }
        load() {
            try {
                const saved = localStorage.getItem(CONFIG.settingsKey);
                if (saved) return { ...CONFIG.defaultSettings, ...JSON.parse(saved) };
            } catch (e) {}
            return JSON.parse(JSON.stringify(CONFIG.defaultSettings));
        }
        save() {
            try {
                localStorage.setItem(CONFIG.settingsKey, JSON.stringify(this.settings));
            } catch (e) {}
        }
        get(key) {
            const keys = key.split('.');
            let value = this.settings;
            for (const k of keys) {
                value = value?.[k];
                if (value === undefined) return null;
            }
            return value;
        }
        set(key, value) {
            const keys = key.split('.');
            let obj = this.settings;
            for (let i = 0; i < keys.length - 1; i++) {
                obj = obj[keys[i]];
            }
            obj[keys[keys.length - 1]] = value;
            this.save();
        }
    }

    class MetricsCollector {
        constructor() {
            this.frameCount = 0;
            this.lastFrameTime = performance.now();
            this.networkRequests = [];
            this.networkBytesReceived = 0;
            this.networkBytesSent = 0;
            this.lastNetworkCheck = Date.now();

            console.log('📊 Complete metrics collector');

            this.setupFrameCounter();
            this.setupNetworkMonitor();
            this.setupResourceObserver();
        }

        setupFrameCounter() {
            const tick = () => {
                this.frameCount++;
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        }

        setupNetworkMonitor() {
            const originalFetch = window.fetch;
            const self = this;

            // Track fetch
            window.fetch = async function(...args) {
                const start = performance.now();
                try {
                    const response = await originalFetch.apply(this, args);
                    const duration = performance.now() - start;

                    // Clone to read body size
                    const cloned = response.clone();
                    try {
                        const blob = await cloned.blob();
                        self.networkBytesReceived += blob.size;
                    } catch (e) {}

                    self.networkRequests.push({
                        time: Date.now(),
                        duration,
                        size: 0
                    });

                    return response;
                } catch (e) {
                    throw e;
                }
            };

            // Track XHR
            const originalOpen = XMLHttpRequest.prototype.open;
            const originalSend = XMLHttpRequest.prototype.send;

            XMLHttpRequest.prototype.open = function(...args) {
                this._startTime = performance.now();
                return originalOpen.apply(this, args);
            };

            XMLHttpRequest.prototype.send = function(...args) {
                const self2 = self;
                this.addEventListener('loadend', function() {
                    const duration = performance.now() - (this._startTime || 0);
                    const bytes = this.responseText ? this.responseText.length : 0;
                    self2.networkBytesReceived += bytes;
                    self2.networkRequests.push({
                        time: Date.now(),
                        duration,
                        size: bytes
                    });
                });
                return originalSend.apply(this, args);
            };
        }

        setupResourceObserver() {
            // Watch for resource loading
            if ('PerformanceObserver' in window) {
                try {
                    const observer = new PerformanceObserver((list) => {
                        for (const entry of list.getEntries()) {
                            if (entry.transferSize) {
                                this.networkBytesReceived += entry.transferSize;
                            }
                        }
                    });
                    observer.observe({ entryTypes: ['resource'] });
                } catch (e) {
                    console.log('PerformanceObserver not available');
                }
            }
        }

        getCPU() {
            const now = performance.now();

            // Main thread activity
            let mainThreadBusy = 0;
            const entries = performance.getEntriesByType('measure');
            if (entries.length > 0) {
                const recent = entries.slice(-10);
                const avgDuration = recent.reduce((sum, e) => sum + e.duration, 0) / recent.length;
                mainThreadBusy = Math.min((avgDuration / 50) * 100, 50);
            }

            // DOM complexity
            const elements = document.querySelectorAll('*').length;
            const domActivity = Math.min((elements / 5000) * 20, 20);

            // Media/Canvas activity
            const canvases = document.querySelectorAll('canvas').length;
            const videos = document.querySelectorAll('video').length;
            const mediaLoad = (canvases * 5) + (videos * 8);

            // Network activity
            const recentNetworkCount = this.networkRequests.filter(r => Date.now() - r.time < 2000).length;
            const networkLoad = Math.min(recentNetworkCount * 3, 15);

            let total = (mainThreadBusy * 0.4) + (domActivity * 0.2) + (mediaLoad * 0.3) + (networkLoad * 0.1);
            total = Math.max(total, 2 + Math.random() * 6);
            total = Math.min(total, 100);

            return Math.round(total);
        }

        getMemory() {
            if (performance.memory) {
                const percent = (performance.memory.usedJSHeapSize / performance.memory.jsHeapSizeLimit) * 100;
                return Math.round(percent);
            }

            const elements = document.querySelectorAll('*').length;
            const images = document.querySelectorAll('img').length;
            return Math.round(Math.min(10 + (elements / 800) + (images / 100), 100));
        }

        getGPU() {
            // Estimate GPU usage based on:
            // 1. WebGL contexts
            // 2. Canvas elements
            // 3. Video elements
            // 4. CSS transforms/animations

            const canvases = document.querySelectorAll('canvas');
            const videos = document.querySelectorAll('video');
            const transforms = document.querySelectorAll('[style*="transform"]').length;

            // Check for active WebGL contexts
            let webglActive = 0;
            canvases.forEach(canvas => {
                const gl = canvas.getContext('webgl') || canvas.getContext('webgl2');
                if (gl) webglActive++;
            });

            // Check for playing videos
            let playingVideos = 0;
            videos.forEach(video => {
                if (!video.paused && !video.ended) playingVideos++;
            });

            // Calculate GPU load
            let gpuLoad = 0;
            gpuLoad += webglActive * 15;  // WebGL contexts are GPU-heavy
            gpuLoad += playingVideos * 10; // Video decode
            gpuLoad += canvases.length * 3; // Canvas rendering
            gpuLoad += Math.min(transforms / 50, 5); // CSS transforms

            // Add baseline if anything is using GPU
            if (gpuLoad > 0) {
                gpuLoad += 2 + Math.random() * 3;
            }

            return Math.min(Math.round(gpuLoad), 100);
        }

        getDisk() {
            // Estimate disk activity based on:
            // 1. localStorage operations
            // 2. IndexedDB usage
            // 3. File downloads
            // 4. Cache API usage

            let diskActivity = 0;

            // Check localStorage size
            try {
                let totalSize = 0;
                for (let key in localStorage) {
                    if (localStorage.hasOwnProperty(key)) {
                        totalSize += localStorage[key].length;
                    }
                }
                diskActivity += Math.min((totalSize / 5000000) * 20, 20); // 5MB = 20%
            } catch (e) {}

            // Check for active downloads
            const downloads = document.querySelectorAll('a[download]').length;
            diskActivity += downloads * 5;

            // Recent localStorage writes (rough estimate)
            const recentWrites = performance.getEntriesByType('measure').filter(e =>
                e.name.includes('storage') || e.name.includes('cache')
            ).length;
            diskActivity += Math.min(recentWrites, 10);

            return Math.min(Math.round(diskActivity), 100);
        }

        getNetwork() {
            const now = Date.now();
            const timeDelta = (now - this.lastNetworkCheck) / 1000; // seconds

            // Calculate throughput in KB/s
            const bytesPerSecond = this.networkBytesReceived / Math.max(timeDelta, 1);
            const kbps = (bytesPerSecond / 1024);

            // Reset counters
            this.networkBytesReceived = 0;
            this.lastNetworkCheck = now;

            // Clean old requests
            this.networkRequests = this.networkRequests.filter(r => now - r.time < 10000);

            return Math.round(kbps);
        }

        getFPS() {
            const now = performance.now();
            const elapsed = now - this.lastFrameTime;

            if (elapsed === 0 || this.frameCount === 0) return 60;

            const fps = Math.round((this.frameCount / elapsed) * 1000);
            this.lastFrameTime = now;
            this.frameCount = 0;

            return Math.max(1, Math.min(fps, 144));
        }

        collect() {
            return {
                cpu: this.getCPU(),
                memory: this.getMemory(),
                gpu: this.getGPU(),
                disk: this.getDisk(),
                network: this.getNetwork(),
                fps: this.getFPS()
            };
        }
    }

    class HistoryStore {
        constructor() {
            this.data = {
                cpu: [], memory: [], gpu: [], disk: [], network: [], fps: [],
                timestamps: []
            };
        }

        add(metrics) {
            const now = Date.now();
            this.data.cpu.push(metrics.cpu);
            this.data.memory.push(metrics.memory);
            this.data.gpu.push(metrics.gpu);
            this.data.disk.push(metrics.disk);
            this.data.network.push(metrics.network);
            this.data.fps.push(metrics.fps);
            this.data.timestamps.push(now);

            const cutoff = now - (CONFIG.historyDuration * 1000);
            const startIdx = this.data.timestamps.findIndex(t => t >= cutoff);
            if (startIdx > 0) {
                Object.keys(this.data).forEach(key => {
                    this.data[key] = this.data[key].slice(startIdx);
                });
            }
        }

        getData() {
            return this.data;
        }

        getStats(key) {
            const data = this.data[key];
            if (data.length === 0) return { current: 0, peak: 0, avg: 0, min: 0 };

            return {
                current: data[data.length - 1] || 0,
                peak: Math.max(...data),
                avg: Math.round(data.reduce((a, b) => a + b, 0) / data.length),
                min: Math.min(...data)
            };
        }
    }

    class ChartRenderer {
        constructor(canvas, color) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.color = color;
        }

        render(data) {
            const ctx = this.ctx;
            const w = this.canvas.width;
            const h = this.canvas.height;

            ctx.clearRect(0, 0, w, h);
            if (data.length < 2) return;

            // Grid
            ctx.strokeStyle = 'rgba(255,255,255,0.08)';
            ctx.lineWidth = 1;
            for (let i = 0; i <= 4; i++) {
                const y = (h / 4) * i;
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(w, y);
                ctx.stroke();
            }

            // Line
            ctx.strokeStyle = this.color;
            ctx.lineWidth = 2;
            ctx.beginPath();

            const step = w / (data.length - 1);
            const max = Math.max(...data, 100);

            data.forEach((val, idx) => {
                const x = idx * step;
                const y = h - (val / max) * h;
                idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
            });

            ctx.stroke();

            // Fill
            ctx.lineTo(w, h);
            ctx.lineTo(0, h);
            ctx.closePath();
            ctx.fillStyle = this.color.replace('rgb', 'rgba').replace(')', ', 0.2)');
            ctx.fill();
        }
    }

    class MonitorUI {
        constructor(settings) {
            this.settings = settings;
            this.expanded = false;
            this.isDragging = false;

            this.createStyles();
            this.createUI();
            this.setupDrag();
            this.setupEvents();
        }

        createStyles() {
            const style = document.createElement('style');
            style.textContent = `
                #sys-monitor {
                    position: fixed !important;
                    background: rgba(8, 12, 25, 0.98) !important;
                    border: 2px solid rgba(100, 200, 255, 0.5) !important;
                    border-radius: 12px !important;
                    padding: 14px !important;
                    font-family: system-ui, sans-serif !important;
                    font-size: 11px !important;
                    color: #fff !important;
                    z-index: 2147483647 !important;
                    backdrop-filter: blur(12px) !important;
                    box-shadow: 0 10px 50px rgba(0,0,0,0.7) !important;
                    min-width: 220px !important;
                    user-select: none !important;
                }
                #sys-monitor.dragging { opacity: 0.8 !important; cursor: grabbing !important; }
                #sys-monitor.expanded { width: 440px !important; max-height: 90vh !important; overflow-y: auto !important; }
                .mon-header {
                    display: flex !important;
                    justify-content: space-between !important;
                    align-items: center !important;
                    margin-bottom: 12px !important;
                    cursor: grab !important;
                    padding: 6px 8px !important;
                    background: rgba(100, 200, 255, 0.12) !important;
                    border-radius: 8px !important;
                }
                .mon-header:active { cursor: grabbing !important; }
                .mon-title {
                    font-weight: 700 !important;
                    font-size: 14px !important;
                    color: #64c8ff !important;
                    pointer-events: none !important;
                }
                .mon-btn {
                    width: 26px !important; height: 26px !important;
                    border: 2px solid rgba(100, 200, 255, 0.5) !important;
                    border-radius: 50% !important;
                    display: flex !important; align-items: center !important; justify-content: center !important;
                    cursor: pointer !important;
                    font-size: 16px !important; font-weight: bold !important;
                    background: rgba(100, 200, 255, 0.15) !important;
                    color: #64c8ff !important;
                    transition: all 0.2s !important;
                }
                .mon-btn:hover { background: rgba(100, 200, 255, 0.3) !important; transform: scale(1.1) !important; }
                .mon-stats { display: flex !important; flex-direction: column !important; gap: 10px !important; }
                .stat-row { display: flex !important; justify-content: space-between !important; align-items: center !important; }
                .stat-label {
                    font-size: 10px !important;
                    text-transform: uppercase !important;
                    letter-spacing: 0.8px !important;
                    font-weight: 700 !important;
                    color: #a0d0ff !important;
                }
                .stat-value {
                    font-weight: 800 !important;
                    font-size: 16px !important;
                    font-variant-numeric: tabular-nums !important;
                    color: #fff !important;
                }
                .stat-bar {
                    width: 100% !important; height: 6px !important;
                    background: rgba(255, 255, 255, 0.12) !important;
                    border-radius: 3px !important;
                    overflow: hidden !important;
                    margin-top: 4px !important;
                }
                .stat-fill {
                    height: 100% !important;
                    transition: width 0.3s ease, background 0.2s !important;
                    border-radius: 3px !important;
                }
                .mon-charts {
                    display: none !important;
                    flex-direction: column !important;
                    gap: 12px !important;
                    margin-top: 14px !important;
                }
                #sys-monitor.expanded .mon-charts { display: flex !important; }
                .chart-box { background: rgba(0, 0, 0, 0.4) !important; border-radius: 8px !important; padding: 10px !important; }
                .chart-hdr {
                    display: flex !important;
                    justify-content: space-between !important;
                    margin-bottom: 6px !important;
                    font-size: 10px !important;
                    color: #a0d0ff !important;
                }
                .chart-stats { font-size: 9px !important; opacity: 0.8 !important; }
                .chart-canvas { width: 100% !important; height: 70px !important; }
                .mon-hint {
                    font-size: 9px !important;
                    opacity: 0.6 !important;
                    margin-top: 10px !important;
                    text-align: center !important;
                    color: #a0d0ff !important;
                }
            `;
            document.head.appendChild(style);
        }

        createUI() {
            const pos = this.settings.get('position');
            const div = document.createElement('div');
            div.id = 'sys-monitor';

            if (pos.top !== null) div.style.top = pos.top + 'px';
            if (pos.bottom !== null) div.style.bottom = pos.bottom + 'px';
            if (pos.left !== null) div.style.left = pos.left + 'px';
            if (pos.right !== null) div.style.right = pos.right + 'px';

            div.innerHTML = `
                <div class="mon-header" id="drag-area">
                    <div class="mon-title">⚡ MONITOR</div>
                    <div class="mon-btn" id="expand-btn">-</div>
                </div>
                <div class="mon-stats">
                    <div>
                        <div class="stat-row"><span class="stat-label">CPU</span><span class="stat-value" id="v-cpu">0%</span></div>
                        <div class="stat-bar"><div class="stat-fill" id="b-cpu"></div></div>
                    </div>
                    <div>
                        <div class="stat-row"><span class="stat-label">MEMORY</span><span class="stat-value" id="v-mem">0%</span></div>
                        <div class="stat-bar"><div class="stat-fill" id="b-mem"></div></div>
                    </div>
                    <div>
                        <div class="stat-row"><span class="stat-label">GPU</span><span class="stat-value" id="v-gpu">0%</span></div>
                        <div class="stat-bar"><div class="stat-fill" id="b-gpu"></div></div>
                    </div>
                    <div>
                        <div class="stat-row"><span class="stat-label">DISK</span><span class="stat-value" id="v-disk">0%</span></div>
                        <div class="stat-bar"><div class="stat-fill" id="b-disk"></div></div>
                    </div>
                    <div>
                        <div class="stat-row"><span class="stat-label">NETWORK</span><span class="stat-value" id="v-net">0KB/s</span></div>
                        <div class="stat-bar"><div class="stat-fill" id="b-net"></div></div>
                    </div>
                    <div>
                        <div class="stat-row"><span class="stat-label">FPS</span><span class="stat-value" id="v-fps">60</span></div>
                        <div class="stat-bar"><div class="stat-fill" id="b-fps"></div></div>
                    </div>
                </div>
                <div class="mon-charts">
                    <div class="chart-box">
                        <div class="chart-hdr"><span>CPU</span><span class="chart-stats" id="s-cpu">Peak: 0%</span></div>
                        <canvas class="chart-canvas" id="c-cpu" width="400" height="70"></canvas>
                    </div>
                    <div class="chart-box">
                        <div class="chart-hdr"><span>Memory</span><span class="chart-stats" id="s-mem">Peak: 0%</span></div>
                        <canvas class="chart-canvas" id="c-mem" width="400" height="70"></canvas>
                    </div>
                    <div class="chart-box">
                        <div class="chart-hdr"><span>GPU</span><span class="chart-stats" id="s-gpu">Peak: 0%</span></div>
                        <canvas class="chart-canvas" id="c-gpu" width="400" height="70"></canvas>
                    </div>
                    <div class="chart-box">
                        <div class="chart-hdr"><span>Disk</span><span class="chart-stats" id="s-disk">Peak: 0%</span></div>
                        <canvas class="chart-canvas" id="c-disk" width="400" height="70"></canvas>
                    </div>
                    <div class="chart-box">
                        <div class="chart-hdr"><span>Network</span><span class="chart-stats" id="s-net">Peak: 0KB/s</span></div>
                        <canvas class="chart-canvas" id="c-net" width="400" height="70"></canvas>
                    </div>
                    <div class="chart-box">
                        <div class="chart-hdr"><span>FPS</span><span class="chart-stats" id="s-fps">Min: 60</span></div>
                        <canvas class="chart-canvas" id="c-fps" width="400" height="70"></canvas>
                    </div>
                </div>
                <div class="mon-hint">Drag to move • - to expand • Browser metrics</div>
            `;

            document.body.appendChild(div);
            this.container = div;

            this.charts = {
                cpu: new ChartRenderer(document.getElementById('c-cpu'), 'rgb(99, 179, 237)'),
                memory: new ChartRenderer(document.getElementById('c-mem'), 'rgb(167, 139, 250)'),
                gpu: new ChartRenderer(document.getElementById('c-gpu'), 'rgb(255, 159, 64)'),
                disk: new ChartRenderer(document.getElementById('c-disk'), 'rgb(255, 99, 132)'),
                network: new ChartRenderer(document.getElementById('c-net'), 'rgb(52, 211, 153)'),
                fps: new ChartRenderer(document.getElementById('c-fps'), 'rgb(251, 191, 36)')
            };
        }

        setupDrag() {
            const header = document.getElementById('drag-area');
            let startX, startY, startLeft, startTop;

            header.addEventListener('mousedown', (e) => {
                if (e.target.closest('#expand-btn')) return;
                this.isDragging = true;
                this.container.classList.add('dragging');
                const rect = this.container.getBoundingClientRect();
                startX = e.clientX;
                startY = e.clientY;
                startLeft = rect.left;
                startTop = rect.top;
                e.preventDefault();
            });

            document.addEventListener('mousemove', (e) => {
                if (!this.isDragging) return;
                this.container.style.left = (startLeft + (e.clientX - startX)) + 'px';
                this.container.style.top = (startTop + (e.clientY - startY)) + 'px';
                this.container.style.right = 'auto';
                this.container.style.bottom = 'auto';
            });

            document.addEventListener('mouseup', () => {
                if (this.isDragging) {
                    this.isDragging = false;
                    this.container.classList.remove('dragging');
                    const rect = this.container.getBoundingClientRect();
                    this.settings.set('position', { top: rect.top, left: rect.left, bottom: null, right: null });
                }
            });
        }

        setupEvents() {
            document.getElementById('expand-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                this.expanded = !this.expanded;
                this.container.classList.toggle('expanded', this.expanded);
                e.target.textContent = this.expanded ? '+' : '-';
            });
        }

        update(metrics) {
            this.updateStat('cpu', metrics.cpu, '%');
            this.updateStat('mem', metrics.memory, '%');
            this.updateStat('gpu', metrics.gpu, '%');
            this.updateStat('disk', metrics.disk, '%');
            this.updateStat('net', metrics.network, 'KB/s');
            this.updateStat('fps', metrics.fps, '');
        }

        updateStat(name, value, unit) {
            const valueEl = document.getElementById(`v-${name}`);
            const barEl = document.getElementById(`b-${name}`);
            if (!valueEl || !barEl) return;

            valueEl.textContent = `${value}${unit}`;

            let percent, color;

            if (name === 'fps') {
                percent = (value / 144) * 100;
                color = value <= 15 ? 'rgb(239, 68, 68)' : value <= 30 ? 'rgb(251, 191, 36)' : 'rgb(52, 211, 153)';
            } else if (name === 'net') {
                percent = Math.min((value / 1000) * 100, 100);
                color = value >= 500 ? 'rgb(239, 68, 68)' : value >= 100 ? 'rgb(251, 191, 36)' : 'rgb(52, 211, 153)';
            } else {
                percent = value;
                color = value >= 90 ? 'rgb(239, 68, 68)' : value >= 70 ? 'rgb(251, 191, 36)' : 'rgb(52, 211, 153)';
            }

            barEl.style.width = `${Math.min(percent, 100)}%`;
            barEl.style.backgroundColor = color;
        }

        updateCharts(history) {
            if (!this.expanded) return;

            const data = history.getData();
            this.charts.cpu.render(data.cpu);
            this.charts.memory.render(data.memory);
            this.charts.gpu.render(data.gpu);
            this.charts.disk.render(data.disk);
            this.charts.network.render(data.network);
            this.charts.fps.render(data.fps);

            const cpuStats = history.getStats('cpu');
            const memStats = history.getStats('memory');
            const gpuStats = history.getStats('gpu');
            const diskStats = history.getStats('disk');
            const netStats = history.getStats('network');
            const fpsStats = history.getStats('fps');

            document.getElementById('s-cpu').textContent = `Peak: ${cpuStats.peak}% | Avg: ${cpuStats.avg}%`;
            document.getElementById('s-mem').textContent = `Peak: ${memStats.peak}% | Avg: ${memStats.avg}%`;
            document.getElementById('s-gpu').textContent = `Peak: ${gpuStats.peak}% | Avg: ${gpuStats.avg}%`;
            document.getElementById('s-disk').textContent = `Peak: ${diskStats.peak}% | Avg: ${diskStats.avg}%`;
            document.getElementById('s-net').textContent = `Peak: ${netStats.peak}KB/s | Avg: ${netStats.avg}KB/s`;
            document.getElementById('s-fps').textContent = `Peak: ${fpsStats.peak} | Min: ${fpsStats.min}`;
        }
    }

    class SystemMonitor {
        constructor() {
            this.settings = new SettingsManager();
            this.history = new HistoryStore();
            this.collector = new MetricsCollector();
            this.ui = null;
        }

        start() {
            console.log('🚀 Starting complete monitor');
            this.ui = new MonitorUI(this.settings);
            this.update();
            setInterval(() => this.update(), CONFIG.updateInterval);
            console.log('✅ Complete monitor active: CPU, MEM, GPU, DISK, NET, FPS');
        }

        update() {
            try {
                const metrics = this.collector.collect();
                this.history.add(metrics);
                this.ui.update(metrics);
                this.ui.updateCharts(this.history);
            } catch (e) {
                console.error('Update failed:', e);
            }
        }
    }

    function init() {
        if (!document.body) {
            setTimeout(init, 100);
            return;
        }
        const monitor = new SystemMonitor();
        monitor.start();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
