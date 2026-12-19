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

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
RoboEyes<Adafruit_SSD1306> eyes(display);

bool displayOk = false;
String rxLine;

// Non-blocking serial handler: answers the desktop app's handshake
// without stalling the eye animation.
void handleSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      rxLine.trim();
      if (rxLine == "PING") {
        Serial.println("PONG");
      }
      rxLine = "";
    } else if (rxLine.length() < 32) {
      rxLine += c;
    }
  }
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

  eyes.setAutoblinker(ON, 15, 0);   // blink every 15 s, no random variation
  eyes.setIdleMode(ON, 2, 3);       // look around every 2 s (+ up to 3 s random)
  eyes.setCuriosity(ON);            // outer eye grows slightly when looking sideways
  eyes.setMood(DEFAULT);

  // Eye shape
  eyes.setWidth(36, 36);
  eyes.setHeight(36, 36);
  eyes.setBorderradius(8, 8);
  eyes.setSpacebetween(10);
}

void loop() {
  handleSerial();

  if (displayOk) {
    eyes.update();  // draws the next frame (frame rate is limited internally)
  }
}