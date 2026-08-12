const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mqtt = require('mqtt');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 8080;
const MQTT_BROKER_URL = process.env.MQTT_URL || 'mqtt://127.0.0.1:1883';

// Trạng thái hệ thống
let isMqttConnected = false;
let isSimulationActive = false; // Mặc định tự bật giả lập để hiển thị web ngay cả khi chưa cắm ESP32
let simulationInterval = null;

// Phục vụ các file tĩnh trong thư mục public
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// --- KẾT NỐI MQTT BROKER ---
console.log(`[MQTT] Đang kết nối tới Broker: ${MQTT_BROKER_URL}...`);
const mqttClient = mqtt.connect(MQTT_BROKER_URL, {
    reconnectPeriod: 3000,
    connectTimeout: 5000
});

mqttClient.on('connect', () => {
    isMqttConnected = true;
    console.log(`[MQTT] ✅ Đã kết nối thành công tới Mosquitto Broker tại ${MQTT_BROKER_URL}`);

    // Subscribe tất cả topic
    mqttClient.subscribe('esp32/#', (err) => {
        if (!err) {
            console.log('[MQTT] 📡 Đã đăng ký lắng nghe tất cả topic (#)');
        } else {
            console.error('[MQTT] ❌ Lỗi đăng ký topic:', err);
        }
    });

    io.emit('mqtt_status', { connected: true, brokerUrl: MQTT_BROKER_URL });
});

mqttClient.on('error', (err) => {
    isMqttConnected = false;
    console.log(`[MQTT] ⚠️ Không thể kết nối Mosquitto Broker (${err.message}). Web dashboard vẫn hoạt động với chế độ Giả lập!`);
    io.emit('mqtt_status', { connected: false, brokerUrl: MQTT_BROKER_URL, error: err.message });
});

mqttClient.on('close', () => {
    isMqttConnected = false;
    io.emit('mqtt_status', { connected: false, brokerUrl: MQTT_BROKER_URL });
});

// Xử lý gói tin MQTT từ ESP32 thực tế
mqttClient.on('message', (topic, message) => {
    const payloadStr = message.toString();
    const timestamp = new Date().toISOString();

    console.log(`[MQTT RX] [${topic}]`, payloadStr);

    let jsonMsg = null;
    try {
        jsonMsg = JSON.parse(payloadStr);
    } catch (e) {
        console.warn(`[MQTT RX WARN] Dữ liệu từ topic ${topic} không phải JSON chuẩn:`, payloadStr);
        jsonMsg = { raw: payloadStr, parseError: true };
    }

    // Gửi tới tất cả Web Client qua Socket.IO
    io.emit('sensor_data', {
        topic: topic,
        data: jsonMsg,
        timestamp: timestamp,
        source: 'hardware'
    });
});

// --- CHỨC NĂNG GIẢ LẬP DỮ LIỆU (SIMULATOR) ---
function startSimulation() {
    if (simulationInterval) clearInterval(simulationInterval);
    isSimulationActive = true;
    console.log('[SIMULATOR] ▶️ Đã BẬT chế độ giả lập cảm biến');
    io.emit('simulation_status', { active: true });

    let simTemp = 28.5;
    let simHumi = 65.0;
    let simLight = 2400;
    let motionCounter = 0;

    simulationInterval = setInterval(() => {
        if (!isSimulationActive) return;

        const timestamp = new Date().toISOString();

        // 1. Giả lập Cảm biến ánh sáng (node2)
        simLight += Math.floor(Math.random() * 200) - 100;
        if (simLight < 300) simLight = 300;
        if (simLight > 3900) simLight = 3900;
        const lightStatus = simLight < 1500 ? "bright" : "dark";

        const lightPayload = {
            device: "node2_light",
            status: lightStatus,
            light_level: simLight
        };

        // 2. Giả lập Cảm biến chuyển động PIR (node1)
        motionCounter++;
        const isMotion = (motionCounter % 7 === 0 || motionCounter % 11 === 0);
        const motionPayload = {
            device: "node1_motion",
            motion: isMotion,
            status: isMotion ? "detected" : "safe",
            raw_val: isMotion ? 1 : 0
        };

        // 3. Giả lập Cảm biến Nhiệt độ & Độ ẩm DHT11 (node3)
        simTemp += (Math.random() - 0.5) * 0.4;
        simHumi += (Math.random() - 0.5) * 0.8;
        if (simTemp < 20) simTemp = 20; if (simTemp > 38) simTemp = 38;
        if (simHumi < 40) simHumi = 40; if (simHumi > 90) simHumi = 90;

        const dhtPayload = {
            device: "node3_dht",
            temperature: parseFloat(simTemp.toFixed(1)),
            humidity: parseFloat(simHumi.toFixed(1)),
            status: "ok"
        };

        // Phát dữ liệu tới Web UI
        io.emit('sensor_data', { topic: 'esp32/node2/light_sensor', data: lightPayload, timestamp, source: 'simulator' });
        io.emit('sensor_data', { topic: 'esp32/node1/motion_sensor', data: motionPayload, timestamp, source: 'simulator' });
        io.emit('sensor_data', { topic: 'esp32/node3/dht_sensor', data: dhtPayload, timestamp, source: 'simulator' });

        // Nếu MQTT Broker đang mở, publish luôn dữ liệu giả lập lên Broker để test client khác
        if (isMqttConnected) {
            mqttClient.publish('esp32/node2/light_sensor', JSON.stringify(lightPayload));
            mqttClient.publish('esp32/node1/motion_sensor', JSON.stringify(motionPayload));
            mqttClient.publish('esp32/node3/dht_sensor', JSON.stringify(dhtPayload));
        }

    }, 2000);
}

function stopSimulation() {
    isSimulationActive = false;
    if (simulationInterval) {
        clearInterval(simulationInterval);
        simulationInterval = null;
    }
    console.log('[SIMULATOR] ⏹️ Đã TẮT chế độ giả lập cảm biến');
    io.emit('simulation_status', { active: false });
}

// --- SOCKET.IO CLIENT CONNECTIONS ---
io.on('connection', (socket) => {
    console.log(`[WEB] 🌐 Client kết nối mới: ${socket.id}`);

    // Gửi trạng thái ban đầu cho client
    socket.emit('mqtt_status', { connected: isMqttConnected, brokerUrl: MQTT_BROKER_URL });
    socket.emit('simulation_status', { active: isSimulationActive });

    // Lắng nghe lệnh bật/tắt giả lập từ giao diện web
    socket.on('toggle_simulation', (data) => {
        if (data.active) {
            startSimulation();
        } else {
            stopSimulation();
        }
    });

    socket.on('disconnect', () => {
        console.log(`[WEB] ❌ Client ngắt kết nối: ${socket.id}`);
    });
});

// Tự động bật Giả lập khi khởi động server để giao diện hiển thị ngay lập tức
startSimulation();

// Khởi chạy HTTP Server
server.listen(PORT, () => {
    console.log(`\n==================================================`);
    console.log(`🚀 ESP32 IoT Dashboard đang chạy tại: http://localhost:${PORT}`);
    console.log(`==================================================\n`);
});
