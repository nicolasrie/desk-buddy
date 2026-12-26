#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <FluxGarage_RoboEyes.h>

// Display
#define SCREEN_WIDTH   128
#define SCREEN_HEIGHT  64
#define OLED_RESET     -1
#define OLED_ADDRESS   0x3C

// I2C pins
#define I2C_SDA 5
#define I2C_SCL 6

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

bool clockMode = false;
String clockText;          // "time|AM or PM|date", sent by the desktop app
String drawnText;          // what is currently on screen in clock mode

bool isConnected() {
  return havePing && (millis() - lastPing < CONNECTION_TIMEOUT_MS);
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
      } else if (rxLine.startsWith("CLOCK ")) {
        clockText = rxLine.substring(6);
        clockMode = true;
      } else if (rxLine == "FACE") {
        clockMode = false;
      }
      rxLine = "";
    } else if (rxLine.length() < 32) {
      rxLine += c;
    }
  }
}

void enterSleep() {
  state = FACE_SLEEPING;
  stateStart = millis();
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

void setup() {
  Serial.begin(115200);

  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(400000);  // fast I2C for smooth animation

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
    if (!isConnected()) clockMode = false;  // without the app, go back to sleep

    if (clockMode) {
      drawClock();
    } else {
      drawnText = "";  // redraw the next time the clock is shown
      updateFace();
      eyes.update();   // draws the next frame (frame rate is limited internally)
    }
  }
}