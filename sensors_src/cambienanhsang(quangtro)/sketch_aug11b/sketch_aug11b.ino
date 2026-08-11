// --- ESP32 #2: Code cho cảm biến ánh sáng LDR + MQTT Publish ---
#include <WiFi.h>
#include <ESPmDNS.h>
#include <PubSubClient.h>
#include <ArduinoJson.h> // Bắt buộc thêm thư viện này để đóng gói dữ liệu

#define LIGHT_DO_PIN 14  // Chân Digital đọc trạng thái Sáng/Tối
#define LIGHT_AO_PIN 34  // Chân Analog đọc cường độ sáng thực tế

const char* ssid = "TEN_WIFI_CUA_BAN";
const char* password = "MAT_KHAU_WIFI";
const char* hostName = "DESKTOP-A39PMLJ"; // Tên laptop của bạn (không có đuôi .local)

// Topic MQTT để gửi dữ liệu
const char* mqtt_publish_topic = "esp32/node2/light_sensor";

WiFiClient espClient;
PubSubClient client(espClient);

// Khai báo biến thời gian cho timer non-blocking
unsigned long lastMsgTime = 0;

// Hàm xử lý kết nối MQTT
void reconnect() {
    while (!client.connected()) {
        Serial.print("Đang kết nối MQTT Broker...");
        
        // Tạo ID ngẫu nhiên cho ESP32 này
        String clientId = "ESP32-LightSensor-";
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
    
    // --- 1. KẾT NỐI WIFI ---
    WiFi.begin(ssid, password);
    Serial.print("Đang kết nối WiFi");
    while (WiFi.status() != WL_CONNECTED) { 
        delay(500); 
        Serial.print(".");
    }
    Serial.println("\nĐã kết nối WiFi!");
  
    // --- 2. KHỞI TẠO mDNS ---
    if (!MDNS.begin("esp32-node2")) {
        Serial.println("Lỗi mDNS");
        return;
    }

    // --- 3. TÌM IP CỦA BROKER ---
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
    
    // --- 4. CẤU HÌNH CẢM BIẾN ---
    pinMode(LIGHT_DO_PIN, INPUT);
    analogReadResolution(12);
    
    Serial.println("ESP32 #2 - Hệ thống cảm biến Ánh sáng đã sẵn sàng.");
}

void loop() {
    // 1. Kiểm tra và duy trì kết nối MQTT
    // (Chỉ gọi reconnect nếu đã tìm thấy brokerIP hợp lệ trong setup)
    if (!client.connected()) {
        reconnect();
    }
    
    // 2. Lắng nghe và xử lý gói tin ngầm định của giao thức MQTT
    client.loop();

    // 3. Logic Publish dữ liệu định kỳ (Mỗi 1 giây = 1000ms)
    unsigned long now = millis();
    if (now - lastMsgTime > 1000) {
        lastMsgTime = now;
        
        // Đọc cảm biến
        int digitalState = digitalRead(LIGHT_DO_PIN);
        int analogValue = analogRead(LIGHT_AO_PIN);
        
        // In ra Serial để theo dõi
        Serial.print("Ngắt DO: ");
        Serial.print(digitalState == 0 ? "Sáng" : "Tối");
        Serial.print(" | Cường độ ADC: ");
        Serial.println(analogValue);

        // Đóng gói JSON
        StaticJsonDocument<200> doc;
        doc["device"] = "node2_light";
        doc["status"] = (digitalState == 0) ? "bright" : "dark"; // Tùy mạch, nếu sai bạn đảo 0 và 1
        doc["light_level"] = analogValue;

        // Chuyển đối tượng JSON thành chuỗi
        char jsonBuffer[256];
        serializeJson(doc, jsonBuffer);

        // Gửi lên MQTT Broker
        client.publish(mqtt_publish_topic, jsonBuffer);
    }
}