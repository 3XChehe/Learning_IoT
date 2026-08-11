// --- ESP32 #1: Code cho cảm biến chuyển động PIR (HC-SR501) + MQTT Publish ---
#include <WiFi.h>
#include <ESPmDNS.h>
#include <PubSubClient.h>
#include <ArduinoJson.h> // Thư viện đóng gói dữ liệu JSON

#define PIR_PIN 13  // Chân GPIO nhận tín hiệu digital từ PIR (HC-SR501)

const char* ssid = "TEN_WIFI_CUA_BAN";
const char* password = "MAT_KHAU_WIFI";
const char* hostName = "DESKTOP-A39PMLJ"; // Tên laptop của bạn (không có đuôi .local)

// Topic MQTT để gửi dữ liệu cảm biến chuyển động
const char* mqtt_publish_topic = "esp32/node1/motion_sensor";

WiFiClient espClient;
PubSubClient client(espClient);

// Khai báo biến thời gian cho timer non-blocking
unsigned long lastMsgTime = 0;

// Hàm xử lý kết nối MQTT Broker
void reconnect() {
    while (!client.connected()) {
        Serial.print("Đang kết nối MQTT Broker...");
        
        // Tạo ID ngẫu nhiên cho ESP32 #1
        String clientId = "ESP32-MotionSensor-";
        clientId += String(random(0xffff), HEX);
        
        if (client.connect(clientId.c_str())) {
            Serial.println(" Kết nối thành công!");
        } else {
            Serial.print(" Thất bại, mã lỗi: ");
            Serial.print(client.state());
            Serial.println(" -> Thử lại sau 5 giây...");
            delay(5000); // Tạm dừng 5s trước khi thử lại
        }
    }
}

void setup() {
    Serial.begin(115200);
    
    // --- 1. CẤU HÌNH CẢM BIẾN ---
    pinMode(PIR_PIN, INPUT);
    
    // --- 2. KẾT NỐI WIFI ---
    WiFi.begin(ssid, password);
    Serial.print("Đang kết nối WiFi");
    while (WiFi.status() != WL_CONNECTED) { 
        delay(500); 
        Serial.print(".");
    }
    Serial.println("\nĐã kết nối WiFi!");
  
    // --- 3. KHỞI TẠO mDNS ---
    if (!MDNS.begin("esp32-node1")) {
        Serial.println("Lỗi mDNS");
        return;
    }

    // --- 4. TÌM IP CỦA BROKER ---
    Serial.println("Đang tìm Mosquitto Broker...");
    IPAddress brokerIP = MDNS.queryHost(hostName);
  
    if (brokerIP.toString() != "0.0.0.0") {
        Serial.print("Đã tìm thấy Mosquitto tại IP: ");
        Serial.println(brokerIP);
        
        // Cấu hình PubSubClient với IP vừa tìm được
        client.setServer(brokerIP, 1883);
    } else {
        Serial.println("CẢNH BÁO: Không tìm thấy Broker! Hãy kiểm tra lại tên hostName hoặc mạng LAN.");
    }
    
    Serial.println("ESP32 #1 - Hệ thống cảm biến chuyển động PIR đã sẵn sàng.");
}

void loop() {
    // 1. Kiểm tra và duy trì kết nối MQTT
    if (!client.connected()) {
        reconnect();
    }
    
    // 2. Duy trì giao tiếp MQTT client loop
    client.loop();

    // 3. Logic Publish dữ liệu định kỳ (Mỗi 1 giây = 1000ms)
    unsigned long now = millis();
    if (now - lastMsgTime > 1000) {
        lastMsgTime = now;
        
        // Đọc trạng thái từ chân OUT của cảm biến PIR
        int motionState = digitalRead(PIR_PIN);
        bool isMotion = (motionState == HIGH);
        
        // In ra Serial Monitor để theo dõi
        Serial.print("Trạng thái PIR: ");
        if (isMotion) {
            Serial.println("CẢNH BÁO - Phát hiện chuyển động!");
        } else {
            Serial.println("An toàn - Không có chuyển động.");
        }

        // Đóng gói JSON
        StaticJsonDocument<200> doc;
        doc["device"] = "node1_motion";
        doc["motion"] = isMotion;
        doc["status"] = isMotion ? "detected" : "safe";
        doc["raw_val"] = motionState;

        // Chuyển đối tượng JSON thành chuỗi
        char jsonBuffer[256];
        serializeJson(doc, jsonBuffer);

        // Gửi lên MQTT Broker
        client.publish(mqtt_publish_topic, jsonBuffer);
    }
}