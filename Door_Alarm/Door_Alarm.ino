// =====================================================================
//  BAO DONG CUA + KET NOI SERVER (FireBeetle 2 ESP32-UE, Arduino IDE: "ESP32 Dev Module")
//
//  Trang thai:
//    DISARMED : LED xanh sang, im lang.
//    ARMED    : LED do sang, giam sat cua + chuyen dong.
//    ALARM    : coi keu lien tuc, LED do nhap nhay.
//
//  DISARMED -> ARMED : bam nut, HOAC vua troi toi, HOAC lenh tu xa tu server.
//  ARMED    -> ALARM : reed khong con nam cham (cua mo) HOAC cam bien chuyen dong.
//  ALARM    -> ARMED : nam cham quay lai gan reed (cua dong) va da keu du ALARM_MIN_MS.
//  Bam nut hoac lenh tu xa "disarm" o bat ky luc nao khi ARMED/ALARM -> DISARMED.
//
//  MANG (chay o mot task RIENG tren core 0, KHONG bao gio chan vong lap bao dong):
//    - Wi-Fi mat / server chet / mang cham  ->  coi, LED, nut, cam bien van chay binh thuong.
//    - Su kien (doi trang thai, cua mo/dong) duoc xep hang va gui sau khi co mang lai (toi da 16 su kien).
//    - Cu moi HEARTBEAT_MS gui "heartbeat" de server biet thiet bi con song.
//    - Server co the gui lenh arm/disarm ve trong phan hoi, thiet bi thuc hien va bao lai.
//  Thong tin bi mat (Wi-Fi, dia chi server, khoa) nam trong secrets.h (tab thu 2).
// =====================================================================
#include <Arduino.h>
#include <string.h>
#include <stdio.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <freertos/semphr.h>
#include "secrets.h"

// ---------------- Chan (nhan in tren board -> GPIO) ----------------
const int PIN_LED_RED   = 25;  // D2  (LED do)
const int PIN_LED_GREEN = 26;  // D3  (LED xanh)
const int PIN_BUTTON    = 14;  // D6  (nut nhan, noi xuong GND)
const int PIN_BUZZER    = 13;  // D7  (coi PKM22EPP-40)
const int PIN_LIGHT     = 36;  // A0  (photodiode; GPIO36 - chua xac nhan tu DFRobot)
const int PIN_MOTION    = 4;   // D12 (PaPIRs EKMB1107111, OUT)
const int PIN_REED      = 12;  // D13 (reed 59140-010, noi xuong GND)

// ---------------- Coi ----------------
const int BUZZER_FREQ_HZ = 4000;
const int BUZZER_DUTY    = 128;   // 8 bit: 128/255 = 50%

// ---------------- Anh sang (0-4095) ----------------
// !!! CHEP 2 SO DA HIEU CHINH TU BAN DANG DUNG VAO DAY (neu ban da sua) !!!
const int DARK_BELOW  = 300;
const int LIGHT_ABOVE = 600;
const unsigned long DARK_HOLD_MS = 0;      // 0 = ARMED ngay khi vua toi
const bool AUTO_ARM_IN_DARK = true;
const bool REARM_WHILE_DARK = false;       // false: tat bang nut luc toi thi khong tu bat lai den khi troi sang roi toi lai

// ---------------- Thoi gian ----------------
const unsigned long EXIT_DELAY_MS    = 10000;  // sau khi ARMED: 10 s de ra khoi nha, LED do nhay cham. 0 = tat.
const unsigned long MOTION_WARMUP_MS = 60000;  // bo qua cam bien chuyen dong luc moi cap dien
const unsigned long ALARM_MIN_MS     = 10000;  // ALARM keu it nhat bay nhieu truoc khi duoc phep dung
const unsigned long BUTTON_DEBOUNCE_MS = 40;
const unsigned long INPUT_DEBOUNCE_MS  = 50;
const unsigned long ALARM_BLINK_MS     = 200;
const unsigned long EXIT_BLINK_MS      = 500;
const unsigned long REMOTE_IGNORE_AFTER_LOCAL_MS = 2000;  // bo qua lenh tu xa ngay sau mot thay doi tai cho (tranh ping-pong)

// ---------------- Mang ----------------
const bool NETWORK_ENABLED = true;             // false = chay hoan toan offline (khong Wi-Fi)
const unsigned long HEARTBEAT_MS   = 30000;
const unsigned long WIFI_RETRY_MS  = 15000;
const int  HTTP_CONNECT_TIMEOUT_MS = 3000;
const int  HTTP_TIMEOUT_MS         = 5000;
const unsigned long BACKOFF_STEP_MS = 2000;    // that bai lien tiep thu n: cho n*2 s (toi da 30 s)
const unsigned long BACKOFF_MAX_MS  = 30000;

// ---------------- Kieu du lieu (dat TREN CUNG, truoc moi ham, de Arduino IDE khong loi) ----------------
struct Input {
  int pin;
  unsigned long debounceMs;
  int stable;
  int lastRaw;
  unsigned long changedAt;
  bool changed;   // true trong 1 vong lap khi vua doi muc on dinh

  void begin(int p, unsigned long d) {
    pin = p; debounceMs = d;
    stable = digitalRead(p); lastRaw = stable; changedAt = millis(); changed = false;
  }
  void update() {
    changed = false;
    int raw = digitalRead(pin);
    if (raw != lastRaw) { lastRaw = raw; changedAt = millis(); }
    if (raw != stable && millis() - changedAt >= debounceMs) { stable = raw; changed = true; }
  }
};

enum State { DISARMED = 0, ARMED = 1, ALARM = 2 };

// Mot su kien cho gui len server
struct NetEvent {
  uint32_t id;
  uint8_t  kind;          // 0 = doi trang thai, 1 = cua, 2 = heartbeat
  uint8_t  state;         // State tai thoi diem tao
  char     reason[14];    // button | dark | remote | boot | door | motion | door_closed
  bool     doorOpened;
  bool     motion;
  bool     dark;
  int16_t  light;
  uint32_t createdMs;
};

// ---------------- Coi: tuong thich ESP32 core 2.x va 3.x ----------------
#if ESP_ARDUINO_VERSION_MAJOR >= 3
void buzzerBegin() { ledcAttach(PIN_BUZZER, BUZZER_FREQ_HZ, 8); ledcWrite(PIN_BUZZER, 0); }
void buzzerSet(bool on) { ledcWrite(PIN_BUZZER, on ? BUZZER_DUTY : 0); }
#else
const int BUZZER_CH = 0;
void buzzerBegin() { ledcSetup(BUZZER_CH, BUZZER_FREQ_HZ, 8); ledcAttachPin(PIN_BUZZER, BUZZER_CH); ledcWrite(BUZZER_CH, 0); }
void buzzerSet(bool on) { ledcWrite(BUZZER_CH, on ? BUZZER_DUTY : 0); }
#endif

// ---------------- Dau vao ----------------
Input button, reed, motion;

// ---------------- Trang thai bao dong ----------------
State state = DISARMED;

unsigned long armedAt    = 0;
unsigned long exitUntil  = 0;
unsigned long alarmStart = 0;
unsigned long lastLocalChange = 0;

bool isDark = false;
unsigned long darkSince = 0;
bool autoArmAllowed = true;

int lightValue = 0;
int lightSpread = 0;
unsigned long lastLightRead = 0;

const char* stateName(int s) { return s == DISARMED ? "DISARMED" : s == ARMED ? "ARMED" : "ALARM"; }

bool doorClosed() { return reed.stable == LOW; }       // nam cham gan -> reed dong -> LOW

// ---------------- Chia se giua loop (core 1) va task mang (core 0) ----------------
volatile int  tState = 0;            // telemetry (loop ghi, task mang doc)
volatile bool tDoorOpened = false;
volatile bool tMotion = false;
volatile bool tDark = false;
volatile int  tLight = 0;
volatile int  remoteCmd = 0;         // 0 khong, 1 arm, 2 disarm (task mang ghi, loop doc roi xoa)
volatile bool netOnline = false;     // lan POST gan nhat thanh cong
volatile int  netFailStreak = 0;

const int QN = 16;
NetEvent evq[QN];
int qHead = 0, qCount = 0;
uint32_t qNextId = 1;
uint32_t qDropped = 0;
SemaphoreHandle_t qMutex = NULL;

void qPush(const NetEvent& src) {
  if (!NETWORK_ENABLED || qMutex == NULL) return;
  xSemaphoreTake(qMutex, portMAX_DELAY);
  if (qCount == QN) {                       // day: bo su kien cu nhat
    qHead = (qHead + 1) % QN;
    qCount--;
    qDropped++;
  }
  NetEvent e = src;
  e.id = qNextId++;
  evq[(qHead + qCount) % QN] = e;
  qCount++;
  xSemaphoreGive(qMutex);
}

bool qPeek(NetEvent& out) {
  xSemaphoreTake(qMutex, portMAX_DELAY);
  bool has = qCount > 0;
  if (has) out = evq[qHead];
  xSemaphoreGive(qMutex);
  return has;
}

void qPopIf(uint32_t id) {
  xSemaphoreTake(qMutex, portMAX_DELAY);
  if (qCount > 0 && evq[qHead].id == id) { qHead = (qHead + 1) % QN; qCount--; }
  xSemaphoreGive(qMutex);
}

int qSize() { return qCount; }

// Tao su kien tu trang thai hien tai (goi tu loop)
void fillSnapshot(NetEvent& e) {
  e.state = (uint8_t)state;
  e.doorOpened = !doorClosed();
  e.motion = (motion.stable == HIGH);
  e.dark = isDark;
  e.light = (int16_t)lightValue;
  e.createdMs = millis();
}

void queueState(const char* reason) {
  NetEvent e;
  memset(&e, 0, sizeof(e));
  e.kind = 0;
  strncpy(e.reason, reason, sizeof(e.reason) - 1);
  fillSnapshot(e);
  qPush(e);
}

void queueDoor() {
  NetEvent e;
  memset(&e, 0, sizeof(e));
  e.kind = 1;
  strncpy(e.reason, "door", sizeof(e.reason) - 1);
  fillSnapshot(e);
  qPush(e);
}

// ---------------- Chuyen trang thai ----------------
void enterDisarmed(const char* why) {
  state = DISARMED;
  lastLocalChange = millis();
  buzzerSet(false);
  Serial.print("State: DISARMED (");
  Serial.print(why);
  Serial.println(")");
  queueState(why);
}

void enterArmed(const char* why, bool withExitDelay) {
  state = ARMED;
  lastLocalChange = millis();
  buzzerSet(false);
  armedAt = millis();
  exitUntil = (withExitDelay && EXIT_DELAY_MS > 0) ? armedAt + EXIT_DELAY_MS : 0;
  autoArmAllowed = REARM_WHILE_DARK;
  Serial.print("State: ARMED (");
  Serial.print(why);
  Serial.println(")");
  queueState(why);
}

void enterAlarm(const char* why) {
  state = ALARM;
  lastLocalChange = millis();
  alarmStart = millis();
  Serial.print("State: ALARM (");
  Serial.print(why);
  Serial.println(")");
  queueState(why);
}

// ---------------- Cam bien anh sang ----------------
bool lightEverRead = false;
void updateLight() {
  if (lightEverRead && millis() - lastLightRead < 200) return;   // lan dau luon doc ngay
  lightEverRead = true;
  lastLightRead = millis();

  // Wi-Fi lam ADC nhieu (xung nhieu ngan). Doc nhieu mau, sap xep, bo 1/4 thap nhat va 1/4 cao nhat
  // roi lay trung binh phan giua -> loai bo cac xung nhieu.
  const int N = 32;
  int s[N];
  for (int i = 0; i < N; i++) {
    s[i] = analogRead(PIN_LIGHT);
    delayMicroseconds(150);
  }
  for (int i = 1; i < N; i++) {                 // sap xep chen
    int v = s[i], j = i - 1;
    while (j >= 0 && s[j] > v) { s[j + 1] = s[j]; j--; }
    s[j + 1] = v;
  }
  long sum = 0;
  for (int i = N / 4; i < N - N / 4; i++) sum += s[i];
  lightValue = sum / (N - 2 * (N / 4));
  lightSpread = s[N - 1] - s[0];                // do nhieu: cang lon cang nhieu

  bool wasDark = isDark;
  if (lightValue < DARK_BELOW)  isDark = true;
  if (lightValue > LIGHT_ABOVE) isDark = false;

  if (isDark && !wasDark) darkSince = millis();
  if (!isDark) autoArmAllowed = true;
}

// ---------------- LED ----------------
void updateLeds() {
  bool red = false, green = false;
  unsigned long now = millis();
  switch (state) {
    case DISARMED:
      green = true;
      break;
    case ARMED:
      if (exitUntil != 0 && now < exitUntil) red = ((now / EXIT_BLINK_MS) % 2) == 0;
      else red = true;
      break;
    case ALARM:
      red = ((now / ALARM_BLINK_MS) % 2) == 0;
      break;
  }
  digitalWrite(PIN_LED_RED,   red   ? HIGH : LOW);
  digitalWrite(PIN_LED_GREEN, green ? HIGH : LOW);
}

// =====================================================================
//  TASK MANG (core 0). Moi cho cho cua mang deu nam o day, khong bao gio trong loop().
// =====================================================================
int buildBody(char* buf, size_t n, const NetEvent& e) {
  const char* door = e.doorOpened ? "opened" : "closed";
  char head[96];
  if (e.kind == 0) {
    snprintf(head, sizeof(head), "\"type\":\"state\",\"state\":\"%s\",\"reason\":\"%s\"", stateName(e.state), e.reason);
  } else if (e.kind == 1) {
    snprintf(head, sizeof(head), "\"type\":\"door\",\"state\":\"%s\"", stateName(e.state));
  } else {
    snprintf(head, sizeof(head), "\"type\":\"heartbeat\",\"state\":\"%s\"", stateName(e.state));
  }
  return snprintf(buf, n,
    "{%s,\"door\":\"%s\",\"motion\":%s,\"light\":%d,\"dark\":%s,\"rssi\":%d,\"uptime\":%lu,\"age\":%lu}",
    head, door, e.motion ? "true" : "false", (int)e.light, e.dark ? "true" : "false",
    (int)WiFi.RSSI(), (unsigned long)(millis() / 1000), (unsigned long)((millis() - e.createdMs) / 1000));
}

// Tra ve: 1 = thanh cong, 0 = loi tam thoi (thu lai), 2 = server tu choi (4xx) -> bo su kien nay
int postBody(const char* body) {
  HTTPClient http;
  http.setConnectTimeout(HTTP_CONNECT_TIMEOUT_MS);
  http.setTimeout(HTTP_TIMEOUT_MS);
  String url = String(SERVER_URL) + "/events";
  if (!http.begin(url)) return 0;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", DEVICE_KEY);

  int code = http.POST(String(body));
  int result = 0;
  if (code >= 200 && code < 300) {
    String resp = http.getString();
    if (resp.indexOf("\"command\":\"arm\"") >= 0) remoteCmd = 1;
    else if (resp.indexOf("\"command\":\"disarm\"") >= 0) remoteCmd = 2;
    result = 1;
  } else if (code >= 400 && code < 500 && code != 408 && code != 429) {
    Serial.print("[net] server tu choi, ma ");
    Serial.println(code);
    if (code == 401) Serial.println("[net] Sai DEVICE_KEY?");
    result = 2;
  } else {
    Serial.print("[net] loi gui, ma ");
    Serial.println(code);
  }
  http.end();
  return result;
}

void netTask(void* arg) {
  (void)arg;
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  unsigned long lastWifiTry = 0;
  bool triedOnce = false;
  unsigned long lastOkMs = 0;
  unsigned long nextTryMs = 0;
  int failStreak = 0;
  bool wasConnected = false;

  for (;;) {
    if (WiFi.status() != WL_CONNECTED) {
      netOnline = false;
      if (wasConnected) { Serial.println("[net] mat Wi-Fi"); wasConnected = false; }
      if (!triedOnce || millis() - lastWifiTry >= WIFI_RETRY_MS) {
        triedOnce = true;
        lastWifiTry = millis();
        Serial.print("[net] noi Wi-Fi: ");
        Serial.println(WIFI_SSID);
        WiFi.disconnect();
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
      }
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }
    if (!wasConnected) {
      wasConnected = true;
      Serial.print("[net] da noi Wi-Fi, IP ");
      Serial.println(WiFi.localIP());
    }

    if (millis() < nextTryMs) { vTaskDelay(pdMS_TO_TICKS(200)); continue; }

    NetEvent e;
    bool fromQueue = qPeek(e);
    if (!fromQueue) {
      if (lastOkMs != 0 && millis() - lastOkMs < HEARTBEAT_MS) { vTaskDelay(pdMS_TO_TICKS(200)); continue; }
      if (lastOkMs == 0 && millis() < HEARTBEAT_MS) { vTaskDelay(pdMS_TO_TICKS(200)); continue; }
      memset(&e, 0, sizeof(e));            // heartbeat: lay so lieu moi nhat
      e.kind = 2;
      e.state = (uint8_t)tState;
      e.doorOpened = tDoorOpened;
      e.motion = tMotion;
      e.dark = tDark;
      e.light = (int16_t)tLight;
      e.createdMs = millis();
    }

    char body[320];
    buildBody(body, sizeof(body), e);
    int r = postBody(body);

    if (r == 1 || r == 2) {
      if (fromQueue) qPopIf(e.id);
      failStreak = 0;
      netFailStreak = 0;
      if (r == 1) { lastOkMs = millis(); netOnline = true; }
    } else {
      failStreak++;
      netFailStreak = failStreak;
      netOnline = false;
      unsigned long wait = BACKOFF_STEP_MS * (unsigned long)failStreak;
      if (wait > BACKOFF_MAX_MS) wait = BACKOFF_MAX_MS;
      nextTryMs = millis() + wait;
    }
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

// =====================================================================
//  setup / loop
// =====================================================================
void setup() {
  Serial.begin(115200);

  pinMode(PIN_LED_RED, OUTPUT);
  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_REED, INPUT_PULLUP);
  pinMode(PIN_MOTION, INPUT);       // PaPIRs chi cap toi da 100 uA: khong dung PULLUP
  analogReadResolution(12);
  buzzerBegin();

  button.begin(PIN_BUTTON, BUTTON_DEBOUNCE_MS);
  reed.begin(PIN_REED, INPUT_DEBOUNCE_MS);
  motion.begin(PIN_MOTION, INPUT_DEBOUNCE_MS);

  qMutex = xSemaphoreCreateMutex();
  updateLight();
  Serial.println("Bao dong cua - khoi dong");
  enterDisarmed("boot");            // xep hang su kien "boot" truoc khi task mang chay

  if (NETWORK_ENABLED) {
    xTaskCreatePinnedToCore(netTask, "net", 10240, NULL, 1, NULL, 0);
  }
}

void loop() {
  unsigned long now = millis();

  button.update();
  reed.update();
  motion.update();
  updateLight();

  // Cua mo/dong -> bao server
  if (reed.changed) {
    Serial.println(doorClosed() ? "Cua: DONG" : "Cua: MO");
    queueDoor();
  }

  bool buttonPressed = button.changed && button.stable == LOW;
  bool motionActive  = (motion.stable == HIGH) && (now >= MOTION_WARMUP_MS);

  // Lenh tu xa tu server (chi nhan khi khong co thay doi tai cho vua xay ra)
  int cmd = remoteCmd;
  if (cmd != 0) {
    remoteCmd = 0;
    if (now - lastLocalChange >= REMOTE_IGNORE_AFTER_LOCAL_MS) {
      if (cmd == 1 && state == DISARMED) {
        enterArmed("remote", true);
      } else if (cmd == 2 && state != DISARMED) {
        enterDisarmed("remote");
      }
    }
  }

  switch (state) {
    case DISARMED:
      if (buttonPressed) {
        enterArmed("button", true);
      } else if (AUTO_ARM_IN_DARK && isDark && autoArmAllowed && (now - darkSince >= DARK_HOLD_MS)) {
        enterArmed("dark", true);
      }
      break;

    case ARMED: {
      if (buttonPressed) { enterDisarmed("button"); break; }
      bool inExitDelay = (exitUntil != 0 && now < exitUntil);
      if (!inExitDelay) {
        if (!doorClosed())      enterAlarm("door");
        else if (motionActive)  enterAlarm("motion");
      }
      break;
    }

    case ALARM:
      if (buttonPressed) { enterDisarmed("button"); break; }
      if (doorClosed() && (now - alarmStart >= ALARM_MIN_MS)) {
        enterArmed("door_closed", false);
      }
      break;
  }

  // Cap nhat so lieu cho task mang
  tState = (int)state;
  tDoorOpened = !doorClosed();

  tMotion = (motion.stable == HIGH);
  tDark = isDark;
  tLight = lightValue;

  buzzerSet(state == ALARM);
  updateLeds();

  // In so do moi 2 giay de theo doi (co the xoa)
  static unsigned long lastLog = 0;
  if (now - lastLog >= 2000) {
    lastLog = now;
    Serial.print(stateName(state));
    Serial.print(" | anh sang=");  Serial.print(lightValue);
    Serial.print(isDark ? " (toi)" : " (sang)");
    Serial.print(" nhieu="); Serial.print(lightSpread);
    Serial.print(" | cua=");       Serial.print(doorClosed() ? "dong" : "MO");
    Serial.print(" | chuyen dong="); Serial.print(motion.stable == HIGH ? "CO" : "khong");
    if (NETWORK_ENABLED) {
      Serial.print(" | mang=");
      Serial.print(WiFi.status() == WL_CONNECTED ? "WiFi" : "MAT WiFi");
      Serial.print(netOnline ? " + server OK" : " + server chua lien lac duoc");
      Serial.print(" | hang doi=");
      Serial.print(qSize());
      if (qDropped) { Serial.print(" (bo "); Serial.print(qDropped); Serial.print(")"); }
    }
    Serial.println();
  }

  delay(5);
}