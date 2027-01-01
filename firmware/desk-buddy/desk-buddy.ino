#include <Wire.h>
#include <Update.h>
#include "version.h"
#include <esp_sleep.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <FluxGarage_RoboEyes.h>

// Display
#define SCREEN_WIDTH   128
#define SCREEN_HEIGHT  64
#define OLED_RESET     -1
#define OLED_ADDRESS   0x3C

// I2C pins
#define I2C_SDA 20
#define I2C_SCL 21

// MPU6050 (same I2C bus as the display)
#define MPU_ADDRESS 0x68

const float SHAKE_THRESHOLD = 0.9;                 // deviation from 1 g
const int SHAKE_PEAKS = 2;                         // jolts needed to count as shaking
const unsigned long SHAKE_WINDOW_MS   = 700;       // the jolts must happen within this time
const unsigned long SHAKE_ANIM_MS     = 800;
const float SHAKE_AMPLITUDE = 32;                  // pixels
const float SHAKE_SWINGS    = 12;                   // left-right cycles per animation
const unsigned long MPU_INTERVAL_MS   = 20;        // 50 Hz
const unsigned long SHAKE_COOLDOWN_MS = 1000;

// Connection / mood timing
const unsigned long CONNECTION_TIMEOUT_MS = 6000;  // no PING for 6 s = disconnected
const unsigned long HAPPY_DURATION_MS     = 2400;  // total happy phase (about 2 s fully happy)
const unsigned long HAPPY_DELAY_MS        = 400;   // let the eyes open before the happy mood starts

bool happyMoodSet = false;

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
RoboEyes<Adafruit_SSD1306> eyes(display);

enum FaceState {FACE_SLEEPING, FACE_HAPPY, FACE_NORMAL};
FaceState state = FACE_SLEEPING;
unsigned long stateStart = 0;

bool displayOk = false;
bool havePing = false;
unsigned long lastPing = 0;
String rxLine;

enum Screen {SCREEN_FACE, SCREEN_CLOCK, SCREEN_FISH, SCREEN_FIRE};
Screen screen = SCREEN_FACE;
String clockText;          // "time|AM or PM|date", sent by the desktop app
String drawnText;          // what is currently on screen in clock mode

bool mpuOk = false;
bool shakePending = false;  // not yet reported to the desktop app
unsigned long lastMpuRead = 0;
unsigned long lastShake = 0;
int peaks = 0;
bool abovePeak = false;
unsigned long firstPeak = 0;
bool shaking = false;       // animation running
unsigned long shakeStart = 0;

bool isConnected() {
  return havePing && (millis() - lastPing < CONNECTION_TIMEOUT_MS);
}

void drawProgress(int percent) {
  if (!displayOk) return;
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(31, 16);
  display.print("Updating ");
  display.print(percent);
  display.print('%');
  display.drawRoundRect(12, 34, 104, 12, 4, SSD1306_WHITE);
  if (percent > 0) display.fillRect(14, 36, percent, 8, SSD1306_WHITE);
  display.display();
}

// Receives a new firmware image in 1024 byte chunks. It goes into the spare
// OTA partition, so the old firmware stays if anything fails.
void receiveUpdate(size_t size, const String &md5) {
  if (!Update.begin(size) || !Update.setMD5(md5.c_str())) {
    Update.abort();
    Serial.println("ERR begin");
    return;
  }
  int shown = 0;
  drawProgress(0);
  Serial.setTimeout(5000);
  Serial.println("READY");

  static uint8_t buf[1024];
  for (size_t done = 0; done < size;) {
    size_t want = min(sizeof(buf), size - done);
    if (Serial.readBytes(buf, want) != want || Update.write(buf, want) != want) {
      Update.abort();
      drawnText = "";
      Serial.println("ERR transfer");
      return;
    }
    done += want;
    int percent = done * 100 / size;
    if (percent != shown) {  // redraw only on change, drawing is slow
      shown = percent;
      drawProgress(percent);
    }
    Serial.println("OK");
  }
  if (!Update.end()) {  // verifies the MD5 before switching partitions
    Serial.println("ERR verify");
    return;
  }
  Serial.println("DONE");
  Serial.flush();
  if (displayOk) {
    display.clearDisplay();
    display.setCursor(28, 28);
    display.print("Restarting...");
    display.display();
  }
  delay(200);
  // Deep sleep with a short timer resets more thoroughly than ESP.restart()
  esp_sleep_enable_timer_wakeup(500000);  // 0.5 s
  esp_deep_sleep_start();
}

// Non-blocking serial handler: answers the desktop app's handshake
// without stalling the eye animation.
void handleSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      rxLine.trim();
      if (rxLine == "PING") {
        lastPing = millis();
        havePing = true;
        Serial.println("PONG");
      } else if (rxLine == "SHAKE?") {
        Serial.println(shakePending ? "SHAKE 1" : "SHAKE 0");
        shakePending = false;
      } else if (rxLine == "INFO") {
        Serial.println("DESKBUDDY " FW_VERSION);
      } else if (rxLine.startsWith("UPDATE ")) {
        int space = rxLine.indexOf(' ', 7);
        if (space > 0) receiveUpdate(rxLine.substring(7, space).toInt(), rxLine.substring(space + 1));
      } else if (rxLine.startsWith("CLOCK ")) {
        clockText = rxLine.substring(6);
        screen = SCREEN_CLOCK;
      } else if (rxLine == "FACE") {
        screen = SCREEN_FACE;
      } else if (rxLine == "FISH") {
        screen = SCREEN_FISH;
      } else if (rxLine == "FIRE") {
        screen = SCREEN_FIRE;
      }
      rxLine = "";
    } else if (rxLine.length() < 64) {
      rxLine += c;
    }
  }
}

bool mpuBegin() {
  Wire.beginTransmission(MPU_ADDRESS);
  Wire.write(0x6B);  // PWR_MGMT_1
  Wire.write(0x00);  // wake up
  return Wire.endTransmission() == 0;
}

// Shaking the device shakes the eyes
void handleShake() {
  if (!mpuOk || state == FACE_SLEEPING) return;
  if (millis() - lastMpuRead < MPU_INTERVAL_MS) return;
  lastMpuRead = millis();

  Wire.beginTransmission(MPU_ADDRESS);
  Wire.write(0x3B);  // ACCEL_XOUT_H
  if (Wire.endTransmission(false) != 0) return;
  if (Wire.requestFrom(MPU_ADDRESS, 6) != 6) return;

  float sum = 0;
  for (int i = 0; i < 3; i++) {
    uint8_t high = Wire.read();
    uint8_t low = Wire.read();
    float g = (int16_t)((high << 8) | low) / 16384.0;  // range +/-2 g
    sum += g * g;
  }

  // Count separate jolts, so a single bump on the desk does nothing
  bool strong = fabs(sqrt(sum) - 1.0) > SHAKE_THRESHOLD;
  if (strong && !abovePeak) {
    if (peaks == 0 || millis() - firstPeak > SHAKE_WINDOW_MS) {
      peaks = 0;
      firstPeak = millis();
    }
    peaks++;
  }
  abovePeak = strong;

  if (peaks >= SHAKE_PEAKS && millis() - lastShake > SHAKE_COOLDOWN_MS) {
    peaks = 0;
    lastShake = shakeStart = millis();
    shaking = true;
    shakePending = true;
    eyes.setIdleMode(OFF);  // keeps the random gaze from interrupting
  }
}

// Smooth swing that fades out. Call right before eyes.update().
void animateShake() {
  if (!shaking) return;
  int centre = eyes.getScreenConstraint_X() / 2;
  float p = (millis() - shakeStart) / (float)SHAKE_ANIM_MS;
  if (p >= 1) {
    shaking = false;
    eyes.eyeLxNext = centre;
    if (state == FACE_NORMAL) eyes.setIdleMode(ON, 6, 2);
    return;
  }
  eyes.eyeLxNext = centre + round(SHAKE_AMPLITUDE * (1 - p) * sin(2 * PI * SHAKE_SWINGS * p));
}

void enterSleep() {
  state = FACE_SLEEPING;
  stateStart = millis();
  shaking = false;
  eyes.setAutoblinker(OFF);
  eyes.setIdleMode(OFF);
  eyes.setCuriosity(OFF);
  eyes.setMood(DEFAULT);
  eyes.setPosition(DEFAULT);
  eyes.close();
}

void enterHappy() {
  state = FACE_HAPPY;
  stateStart = millis();
  happyMoodSet = false;
  eyes.open();
  eyes.setMood(DEFAULT);   // happy mood is applied once the eyes are fully open
  eyes.setPosition(DEFAULT);
}

void enterNormal() {
  state = FACE_NORMAL;
  stateStart = millis();
  eyes.setMood(DEFAULT);
  eyes.setCuriosity(ON);          // outer eye grows slightly when looking sideways
  eyes.setIdleMode(ON, 6, 2);     // look around every 6 s (+ up to 2 s random)
  eyes.setAutoblinker(ON, 8, 5);  // blink every 8 s (+ up to 5 s random)
}

void updateFace() {
  bool connected = isConnected();

  switch (state) {
    case FACE_SLEEPING:
      if (connected) enterHappy();
      break;

    case FACE_HAPPY:
      if (!connected) {
        enterSleep();
      } else {
        if (!happyMoodSet && millis() - stateStart >= HAPPY_DELAY_MS) {
          eyes.setMood(HAPPY);
          happyMoodSet = true;
        }
        if (millis() - stateStart >= HAPPY_DURATION_MS) {
          enterNormal();
        }
      }
      break;

    case FACE_NORMAL:
      if (!connected) enterSleep();
      break;
  }
}

// Prints text horizontally centred. A GFX character is 6 px wide per size step.
void printCentred(const String &text, int y, int size) {
  display.setTextSize(size);
  display.setCursor((SCREEN_WIDTH - (int)text.length() * 6 * size + size) / 2, y);
  display.print(text);
}

// Draws time, AM/PM and date, only when something changes.
void drawClock() {
  if (clockText == drawnText) return;
  drawnText = clockText;

  int first = clockText.indexOf('|');
  int second = clockText.indexOf('|', first + 1);
  if (first < 0 || second < 0) return;
  String time = clockText.substring(0, first);
  String period = clockText.substring(first + 1, second);
  String date = clockText.substring(second + 1);

  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextWrap(false);
  printCentred(time, date.length() ? 12 : 18, 4);
  display.setTextSize(1);
  display.setCursor(SCREEN_WIDTH - 12, 0);
  display.print(period);
  if (date.length()) printCentred(date, 50, 1);
  display.display();
}

// Fish tank
const unsigned long FISH_FRAME_MS = 40;  // 25 fps
const int FISH_EVERY_N_FRAMES = 3;       // higher = slower fish (about 8 px per second)
int fishFrame = 0;
unsigned long lastFishFrame = 0;
int fishX = 30;
int fishDir = 1;                         // 1 = swims right, -1 = swims left

const int BUBBLES = 5;
const int bubbleX[BUBBLES] = {22, 30, 62, 96, 104};
const int bubbleR[BUBBLES] = {2, 3, 2, 2, 1};
int bubbleY[BUBBLES] = {60, 40, 25, 50, 10};

void drawFish() {
  if (millis() - lastFishFrame < FISH_FRAME_MS) return;
  lastFishFrame = millis();

  if (++fishFrame >= FISH_EVERY_N_FRAMES) {
    fishFrame = 0;
    fishX += fishDir;
    if (fishX >= 104) fishDir = -1;
    if (fishX <= 24) fishDir = 1;
  }
  int y = 28 + (int)(6 * sin(millis() / 1400.0));

  display.clearDisplay();

  // body, tail and eye, mirrored by the swimming direction
  display.fillRoundRect(fishX - 13, y - 8, 27, 17, 8, SSD1306_WHITE);
  display.fillTriangle(fishX - fishDir * 10, y,
                       fishX - fishDir * 22, y - 8,
                       fishX - fishDir * 22, y + 8, SSD1306_WHITE);
  display.fillCircle(fishX + fishDir * 7, y - 3, 2, SSD1306_BLACK);

  // bubbles rise and start again at the bottom
  for (int i = 0; i < BUBBLES; i++) {
    if (--bubbleY[i] < -3) bubbleY[i] = 60;
    int wobble = (bubbleY[i] / 6) % 2;
    display.drawCircle(bubbleX[i] + wobble, bubbleY[i], bubbleR[i], SSD1306_WHITE);
  }

  // swaying weeds and sand
  int sway = (int)(3 * sin(millis() / 500.0));
  display.drawLine(10, 63, 7, 50, SSD1306_WHITE);
  display.drawLine(7, 50, 10 + sway, 38, SSD1306_WHITE);
  display.drawLine(117, 63, 120, 52, SSD1306_WHITE);
  display.drawLine(120, 52, 117 + sway, 42, SSD1306_WHITE);
  display.drawFastHLine(0, 63, SCREEN_WIDTH, SSD1306_WHITE);

  display.display();
}

// Fire: a heat map at half resolution. Heat rises, cools down and is dithered.
const int FIRE_W = 64;
const int FIRE_H = 30;
const unsigned long FIRE_FRAME_MS = 50;  // 20 fps
unsigned long lastFireFrame = 0;
uint8_t heat[FIRE_H + 2][FIRE_W];        // the two extra rows at the bottom are fuel

void drawFire() {
  if (millis() - lastFireFrame < FIRE_FRAME_MS) return;
  lastFireFrame = millis();

  // new random embers in the middle
  for (int x = 0; x < FIRE_W; x++) {
    bool fuel = x >= 20 && x < 44;
    heat[FIRE_H][x] = heat[FIRE_H + 1][x] = fuel ? random(120, 256) : 0;
  }

  // every cell takes the average of the cells below it, minus some cooling
  for (int y = 0; y < FIRE_H; y++) {
    for (int x = 0; x < FIRE_W; x++) {
      int left = x > 0 ? heat[y + 1][x - 1] : 0;
      int right = x < FIRE_W - 1 ? heat[y + 1][x + 1] : 0;
      int value = (left + heat[y + 1][x] + right + heat[y + 2][x]) / 4 - (int)random(0, 20);
      heat[y][x] = value > 0 ? value : 0;
    }
  }

  // 2x2 pixels per cell; the pattern turns heat into shades of on/off
  const uint8_t dither[2][2] = {{40, 120}, {160, 80}};
  display.clearDisplay();
  for (int y = 0; y < FIRE_H; y++) {
    for (int x = 0; x < FIRE_W; x++) {
      for (int dy = 0; dy < 2; dy++) {
        for (int dx = 0; dx < 2; dx++) {
          if (heat[y][x] > dither[dy][dx]) display.drawPixel(x * 2 + dx, y * 2 + dy, SSD1306_WHITE);
        }
      }
    }
  }

  // two crossed logs
  for (int i = 0; i < 3; i++) {
    display.drawLine(36, 56 + i, 92, 61 + i, SSD1306_WHITE);
    display.drawLine(36, 61 + i, 92, 56 + i, SSD1306_WHITE);
  }
  display.display();
}

void setup() {
  Serial.setRxBufferSize(2048);  // holds a whole update chunk
  Serial.begin(115200);

  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(400000);  // fast I2C for smooth animation

  mpuOk = mpuBegin();
  if (!mpuOk) Serial.println("MPU6050 not found");  // everything else keeps working

  displayOk = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS);
  if (!displayOk) {
    Serial.println("SSD1306 init failed");  // the serial handshake keeps working
    return;
  }

  eyes.begin(SCREEN_WIDTH, SCREEN_HEIGHT, 60);  // 60 fps

  // Eye shape
  eyes.setWidth(36, 36);
  eyes.setHeight(36, 36);
  eyes.setBorderradius(12, 12);
  eyes.setSpacebetween(10);

  enterSleep();  // start asleep until the desktop app connects
}

void loop() {
  handleSerial();

  if (displayOk) {
    if (!isConnected()) screen = SCREEN_FACE;  // without the app, go back to sleep

    if (screen != SCREEN_CLOCK) drawnText = "";  // redraw the next time the clock is shown

    if (screen == SCREEN_CLOCK) {
      drawClock();
    } else if (screen == SCREEN_FISH) {
      drawFish();
    } else if (screen == SCREEN_FIRE) {
      drawFire();
    } else {
      updateFace();
      handleShake();
      animateShake();
      eyes.update();  // draws the next frame (frame rate is limited internally)
    }
  }
}