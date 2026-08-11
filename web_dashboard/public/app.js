// --- APP.JS: CLIENT LOGIC & REAL-TIME DASHBOARD ---

const socket = io();

// State Variables
let motionDetectCount = 0;
const MAX_CHART_POINTS = 15;

// DOM Elements
const mqttDot = document.getElementById('mqtt-dot');
const mqttText = document.getElementById('mqtt-text');
const simToggle = document.getElementById('sim-toggle');
const liveClock = document.getElementById('live-clock');

// Summary DOM
const sumTemp = document.getElementById('sum-temp');
const tempStatus = document.getElementById('temp-status');
const sumHumi = document.getElementById('sum-humi');
const humiStatus = document.getElementById('humi-status');
const sumLight = document.getElementById('sum-light');
const lightStatus = document.getElementById('light-status');
const sumMotion = document.getElementById('sum-motion');
const motionStatus = document.getElementById('motion-status');

// DHT11 DOM
const dhtTemp = document.getElementById('dht-temp');
const dhtHumi = document.getElementById('dht-humi');
const dhtTempBar = document.getElementById('dht-temp-bar');
const dhtHumiBar = document.getElementById('dht-humi-bar');

// Light DOM
const lightAdcVal = document.getElementById('light-adc-val');
const lightStateBadge = document.getElementById('light-state-badge');
const lightStateText = document.getElementById('light-state-text');
const luxFillBar = document.getElementById('lux-fill-bar');

// Motion DOM
const motionBanner = document.getElementById('motion-banner');
const motionIcon = document.getElementById('motion-icon');
const motionMainText = document.getElementById('motion-main-text');
const motionSubText = document.getElementById('motion-sub-text');
const motionCount = document.getElementById('motion-count');
const motionLastTime = document.getElementById('motion-last-time');
const motionLogList = document.getElementById('motion-log-list');

// Terminal DOM
const terminalLogs = document.getElementById('terminal-logs');
const clearLogBtn = document.getElementById('clear-log-btn');

// --- 1. LIVE CLOCK ---
function updateClock() {
    const now = new Date();
    liveClock.textContent = now.toLocaleTimeString('vi-VN');
}
setInterval(updateClock, 1000);
updateClock();

// --- 2. SETUP CHART.JS CHARTS ---
// A. Chart DHT11 (Temp & Humidity)
const ctxDht = document.getElementById('dhtChart').getContext('2d');
const dhtChart = new Chart(ctxDht, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            {
                label: 'Nhiệt độ (°C)',
                borderColor: '#ff6b6b',
                backgroundColor: 'rgba(255, 107, 107, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                data: []
            },
            {
                label: 'Độ ẩm (%)',
                borderColor: '#4dabf7',
                backgroundColor: 'rgba(77, 171, 247, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                data: []
            }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { labels: { color: '#94a3b8', font: { family: 'Outfit' } } }
        },
        scales: {
            x: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255, 255, 255, 0.03)' } },
            y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255, 255, 255, 0.05)' } }
        }
    }
});

// B. Chart Light (LDR)
const ctxLight = document.getElementById('lightChart').getContext('2d');
const lightChart = new Chart(ctxLight, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            {
                label: 'Cường độ sáng (ADC)',
                borderColor: '#ffd43b',
                backgroundColor: 'rgba(255, 212, 59, 0.15)',
                borderWidth: 2,
                fill: true,
                tension: 0.3,
                data: []
            }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { labels: { color: '#94a3b8', font: { family: 'Outfit' } } }
        },
        scales: {
            x: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255, 255, 255, 0.03)' } },
            y: { 
                min: 0, 
                max: 4095, 
                ticks: { color: '#64748b' }, 
                grid: { color: 'rgba(255, 255, 255, 0.05)' } 
            }
        }
    }
});

// --- 3. SOCKET.IO EVENT HANDLERS ---

// A. Trạng thái kết nối MQTT Broker
socket.on('mqtt_status', (data) => {
    if (data.connected) {
        mqttDot.className = 'dot green';
        mqttText.textContent = `Mosquitto Broker: Đã kết nối (${data.brokerUrl})`;
    } else {
        mqttDot.className = 'dot red';
        mqttText.textContent = `Mosquitto Broker: Mất kết nối (${data.brokerUrl})`;
    }
});

// B. Trạng thái bật/tắt Giả lập
socket.on('simulation_status', (data) => {
    simToggle.checked = data.active;
});

simToggle.addEventListener('change', () => {
    socket.emit('toggle_simulation', { active: simToggle.checked });
});

// C. Nhận dữ liệu cảm biến thời gian thực
socket.on('sensor_data', (payload) => {
    const { topic, data, timestamp } = payload;
    const timeStr = new Date(timestamp).toLocaleTimeString('vi-VN');

    // Thêm vào Terminal Log
    appendLog(topic, data, timeStr);

    // 1. DỮ LIỆU CẢM BIẾN NHIỆT ĐỘ & ĐỘ ẨM (DHT11 - node3)
    if (topic === 'esp32/node3/dht_sensor') {
        const temp = typeof data.temperature === 'number' ? data.temperature.toFixed(1) : data.temperature;
        const humi = typeof data.humidity === 'number' ? data.humidity.toFixed(1) : data.humidity;

        // Cập nhật summary & card
        sumTemp.textContent = temp;
        sumHumi.textContent = humi;
        dhtTemp.textContent = temp;
        dhtHumi.textContent = humi;

        // Cập nhật mini bar (Nhiệt độ max 50°C, Độ ẩm max 100%)
        const tempPct = Math.min(Math.max((temp / 50) * 100, 0), 100);
        const humiPct = Math.min(Math.max((humi / 100) * 100, 0), 100);
        dhtTempBar.style.width = `${tempPct}%`;
        dhtHumiBar.style.width = `${humiPct}%`;

        // Trạng thái đánh giá
        if (temp < 25) {
            tempStatus.textContent = "Mát mẻ";
            tempStatus.className = "badge blue";
        } else if (temp <= 32) {
            tempStatus.textContent = "Nhiệt độ tốt";
            tempStatus.className = "badge green";
        } else {
            tempStatus.textContent = "Cảnh báo Nóng";
            tempStatus.className = "badge red";
        }

        humiStatus.textContent = (humi >= 50 && humi <= 70) ? "Lý tưởng" : "Cao/Thấp";
        humiStatus.className = (humi >= 50 && humi <= 70) ? "badge green" : "badge blue";

        // Thêm dữ liệu vào biểu đồ
        updateChartData(dhtChart, timeStr, [temp, humi]);
    }

    // 2. DỮ LIỆU CẢM BIẾN ÁNH SÁNG (LDR - node2)
    else if (topic === 'esp32/node2/light_sensor') {
        const adcVal = data.light_level;
        const statusStr = data.status; // "bright" hoặc "dark"
        const isBright = statusStr === "bright";

        sumLight.textContent = adcVal;
        lightAdcVal.textContent = adcVal;

        if (isBright) {
            lightStatus.textContent = "Môi trường Sáng ✨";
            lightStatus.className = "badge green";
            lightStateText.textContent = "Môi trường Sáng";
            lightStateBadge.style.color = "#ffd43b";
        } else {
            lightStatus.textContent = "Môi trường Tối 🌙";
            lightStatus.className = "badge blue";
            lightStateText.textContent = "Môi trường Tối";
            lightStateBadge.style.color = "#94a3b8";
        }

        // Cập nhật thanh Lux meter (4095 ADC)
        const lightPct = Math.min(Math.max(((4095 - adcVal) / 4095) * 100, 0), 100);
        luxFillBar.style.width = `${lightPct}%`;

        // Thêm dữ liệu vào biểu đồ
        updateChartData(lightChart, timeStr, [adcVal]);
    }

    // 3. DỮ LIỆU CẢM BIẾN CHUYỂN ĐỘNG (PIR - node1)
    else if (topic === 'esp32/node1/motion_sensor') {
        const isMotion = data.motion === true || data.status === "detected" || data.raw_val === 1;

        if (isMotion) {
            motionDetectCount++;
            motionCount.textContent = motionDetectCount;
            motionLastTime.textContent = timeStr;

            sumMotion.textContent = "CẢNH BÁO!";
            sumMotion.style.color = "#ff3366";
            motionStatus.textContent = "Phát hiện chuyển động";
            motionStatus.className = "badge red";

            motionBanner.className = "motion-status-banner detected";
            motionIcon.className = "fa-solid fa-triangle-exclamation";
            motionMainText.textContent = "CẢNH BÁO CHUYỂN ĐỘNG!";
            motionSubText.textContent = `Phát hiện di chuyển tại khu vực vào lúc ${timeStr}`;

            // Ghi nhật ký event log
            addMotionLogEntry(timeStr);
        } else {
            sumMotion.textContent = "An toàn";
            sumMotion.style.color = "#fff";
            motionStatus.textContent = "Không phát hiện";
            motionStatus.className = "badge green";

            motionBanner.className = "motion-status-banner safe";
            motionIcon.className = "fa-solid fa-shield-halved";
            motionMainText.textContent = "HỆ THỐNG AN TOÀN";
            motionSubText.textContent = "Không có chuyển động nào xung quanh khu vực cảm biến";
        }
    }
});

// Helper: Cập nhật Biểu đồ
function updateChartData(chart, label, newValues) {
    if (chart.data.labels.length >= MAX_CHART_POINTS) {
        chart.data.labels.shift();
        chart.data.datasets.forEach(ds => ds.data.shift());
    }
    chart.data.labels.push(label);
    chart.data.datasets.forEach((ds, idx) => {
        ds.data.push(newValues[idx]);
    });
    chart.update('none'); // Update mượt không animate lại toàn bộ
}

// Helper: Nhật ký Chuyển động
function addMotionLogEntry(timeStr) {
    // Xóa dòng thông báo trống nếu có
    const emptyLi = motionLogList.querySelector('.empty');
    if (emptyLi) emptyLi.remove();

    const li = document.createElement('li');
    li.innerHTML = `
        <span><i class="fa-solid fa-person-running" style="color: #ff3366;"></i> Phát hiện di chuyển</span>
        <span style="font-family: var(--font-mono); color: #94a3b8;">${timeStr}</span>
    `;
    motionLogList.insertBefore(li, motionLogList.firstChild);

    // Giữ tối đa 5 dòng log
    while (motionLogList.children.length > 5) {
        motionLogList.removeChild(motionLogList.lastChild);
    }
}

// Helper: Append Terminal Logs
function appendLog(topic, data, timeStr) {
    let nodeClass = 'info';
    if (topic.includes('node1')) nodeClass = 'node1';
    else if (topic.includes('node2')) nodeClass = 'node2';
    else if (topic.includes('node3')) nodeClass = 'node3';

    const line = document.createElement('div');
    line.className = `log-line ${nodeClass}`;
    line.textContent = `[${timeStr}] [${topic}] ${JSON.stringify(data)}`;

    terminalLogs.appendChild(line);
    terminalLogs.scrollTop = terminalLogs.scrollHeight;

    // Giữ tối đa 50 dòng log trong terminal
    while (terminalLogs.children.length > 50) {
        terminalLogs.removeChild(terminalLogs.firstChild);
    }
}

// Clear Terminal
clearLogBtn.addEventListener('click', () => {
    terminalLogs.innerHTML = '<div class="log-line info">[SYSTEM] Đã xóa nhật ký. Tiếp tục lắng nghe MQTT...</div>';
});
