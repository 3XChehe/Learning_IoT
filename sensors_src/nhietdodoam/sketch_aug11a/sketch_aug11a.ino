// --- ESP32 #3: Code cho cảm biến nhiệt độ & độ ẩm DHT11 + MQTT Publish ---
#include <WiFi.h>
#include <ESPmDNS.h>
#include <PubSubClient.h>
#include <ArduinoJson.h> // Thư viện đóng gói dữ liệu JSON
#include "DHT.h"         // Thư viện đọc cảm biến DHT

#define DHTPIN 4        // Chân DATA nối với GPIO 4 của ESP32
#define DHTTYPE DHT11   // Khai báo loại cảm biến DHT11 (đổi thành DHT22 nếu dùng DHT22)

const char* ssid = "TEN_WIFI_CUA_BAN";
const char* password = "MAT_KHAU_WIFI";
const char* hostName = "DESKTOP-A39PMLJ"; // Tên laptop của bạn (không có đuôi .local)

// Topic MQTT để gửi dữ liệu nhiệt độ và độ ẩm
const char* mqtt_publish_topic = "esp32/node3/dht_sensor";

// Khởi tạo đối tượng cảm biến DHT
DHT dht(DHTPIN, DHTTYPE);

WiFiClient espClient;
PubSubClient client(espClient);

// Khai báo biến thời gian cho timer non-blocking (DHT11 đọc tối thiểu 2 giây 1 lần)
unsigned long lastMsgTime = 0;

// Hàm xử lý kết nối MQTT Broker
void reconnect() {
    while (!client.connected()) {
        Serial.print("Đang kết nối MQTT Broker...");
        
        // Tạo ID ngẫu nhiên cho ESP32 #3
        String clientId = "ESP32-DHT11Sensor-";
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
    
    // --- 1. KHỞI TẠO CẢM BIẾN DHT11 ---
    Serial.println("Khởi động cảm biến DHT11...");
    dht.begin();
    
    // --- 2. KẾT NỐI WIFI ---
    WiFi.begin(ssid, password);
    Serial.print("Đang kết nối WiFi");
    while (WiFi.status() != WL_CONNECTED) { 
        delay(500); 
        Serial.print(".");
    }
    Serial.println("\nĐã kết nối WiFi!");
  
    // --- 3. KHỞI TẠO mDNS ---
    if (!MDNS.begin("esp32-node3")) {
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
    
    Serial.println("ESP32 #3 - Hệ thống đo môi trường DHT11 đã sẵn sàng.");
}

void loop() {
    // 1. Kiểm tra và duy trì kết nối MQTT
    if (!client.connected()) {
        reconnect();
    }
    
    // 2. Duy trì giao tiếp MQTT client loop
    client.loop();

    // 3. Logic Publish dữ liệu định kỳ (Mỗi 2 giây = 2000ms do DHT11 cần thời gian đọc)
    unsigned long now = millis();
    if (now - lastMsgTime > 2000) {
        lastMsgTime = now;
        
        // Đọc độ ẩm (Humidity) và nhiệt độ (°C)
        float h = dht.readHumidity();
        float t = dht.readTemperature();
        
        // Kiểm tra dữ liệu bị lỗi (NaN - Not a Number)
        if (isnan(h) || isnan(t)) {
            Serial.println("Lỗi: Không thể đọc dữ liệu từ cảm biến DHT!");
            
            StaticJsonDocument<200> errDoc;
            errDoc["device"] = "node3_dht";
            errDoc["error"] = true;
            errDoc["message"] = "DHT_READ_ERROR";
            
            char errBuffer[256];
            serializeJson(errDoc, errBuffer);
            client.publish(mqtt_publish_topic, errBuffer);
            return;
        }
        
        // In kết quả ra Serial Monitor để theo dõi
        Serial.print("Nhiệt độ: ");
        Serial.print(t, 1);
        Serial.print(" °C | Độ ẩm: ");
        Serial.print(h, 1);
        Serial.println(" %");

        // Đóng gói JSON
        StaticJsonDocument<200> doc;
        doc["device"] = "node3_dht";
        doc["temperature"] = t;
        doc["humidity"] = h;
        doc["status"] = "ok";

        // Chuyển đối tượng JSON thành chuỗi
        char jsonBuffer[256];
        serializeJson(doc, jsonBuffer);

        // Gửi lên MQTT Broker
        client.publish(mqtt_publish_topic, jsonBuffer);
    }
}