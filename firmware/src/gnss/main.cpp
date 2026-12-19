// ObraPulse route recorder: GNSS of the SIM7670G modem, printed over serial.
// F2: read valid lat/lon. F4: record the demo route; every fix is one line
//   POINT {"ts":...,"lat":...,"lon":...,"speed_kmh":...,"sats":...}
// that a script turns into data/routes/real.json.
#include <Arduino.h>

#define TINY_GSM_RX_BUFFER 1024
#include <TinyGsmClient.h>

#include "board.h"

#define SerialAT Serial1

static TinyGsm modem(SerialAT);

static const unsigned long SAMPLE_EVERY_MS = 5000;
static const uint8_t GNSS_MODE_ALL = 15;  // GPS + GLONASS + GALILEO + BDS
static const double KNOTS_TO_KMH = 1.852;

static unsigned long startMs = 0;
static unsigned long lastSampleMs = 0;
static bool rawShown = false;

static void pulsePwrKey() {
  digitalWrite(MODEM_PWRKEY_PIN, LOW);
  delay(100);
  digitalWrite(MODEM_PWRKEY_PIN, HIGH);
  delay(MODEM_POWERON_PULSE_MS);
  digitalWrite(MODEM_PWRKEY_PIN, LOW);
}

// Power-on sequence from LILYGO's examples for this board.
static void powerOnModem() {
  pinMode(MODEM_RESET_PIN, OUTPUT);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);
  delay(100);
  digitalWrite(MODEM_RESET_PIN, MODEM_RESET_LEVEL);
  delay(2600);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);

  // DTR low keeps the modem awake.
  pinMode(MODEM_DTR_PIN, OUTPUT);
  digitalWrite(MODEM_DTR_PIN, LOW);

  pinMode(MODEM_PWRKEY_PIN, OUTPUT);
  pulsePwrKey();
}

static int splitCsv(const String &line, String *out, int max) {
  int count = 0;
  int start = 0;
  while (count < max) {
    const int comma = line.indexOf(',', start);
    out[count++] = comma < 0 ? line.substring(start) : line.substring(start, comma);
    if (comma < 0) break;
    start = comma + 1;
  }
  return count;
}

// Accepts ddmm.mmmm (NMEA style) or decimal degrees; the digits before the dot tell
// them apart: ddmm has degDigits + 2 of them.
static double toDegrees(const String &field, int degDigits) {
  const int dot = field.indexOf('.');
  const int intDigits = dot < 0 ? field.length() : dot;
  const double value = strtod(field.c_str(), nullptr);
  if (intDigits < degDigits + 2) return value;
  const int degrees = static_cast<int>(value / 100);
  return degrees + (value - degrees * 100) / 60.0;
}

// Days since 1970-01-01 for a civil date (Howard Hinnant's algorithm).
static long daysFromCivil(int y, unsigned m, unsigned d) {
  y -= m <= 2;
  const long era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + static_cast<long>(doe) - 719468;
}

// date ddmmyy and time hhmmss.s, both UTC. Returns 0 if they are missing.
static long toUnix(const String &date, const String &time) {
  if (date.length() < 6 || time.length() < 6) return 0;
  const int day = date.substring(0, 2).toInt();
  const int month = date.substring(2, 4).toInt();
  const int year = 2000 + date.substring(4, 6).toInt();
  const int hour = time.substring(0, 2).toInt();
  const int minute = time.substring(2, 4).toInt();
  const int second = time.substring(4, 6).toInt();
  return daysFromCivil(year, month, day) * 86400L + hour * 3600L + minute * 60L + second;
}

struct Fix {
  double lat;
  double lon;
  double speedKmh;
  long ts;
  int sats;
};

// Parses the +CGNSSINFO payload. The number of satellite-count fields before the
// latitude changes between modem firmwares, so the latitude is found as the field
// followed by N/S and then longitude followed by E/W.
static bool parseFix(const String &raw, Fix &fix) {
  String f[24];
  const int n = splitCsv(raw, f, 24);
  for (int i = 1; i + 7 < n; i++) {
    const bool ns = f[i + 1] == "N" || f[i + 1] == "S";
    const bool ew = f[i + 3] == "E" || f[i + 3] == "W";
    if (!ns || !ew || f[i].length() == 0) continue;

    fix.lat = toDegrees(f[i], 2) * (f[i + 1] == "S" ? -1 : 1);
    fix.lon = toDegrees(f[i + 2], 3) * (f[i + 3] == "W" ? -1 : 1);
    fix.ts = toUnix(f[i + 4], f[i + 5]);
    fix.speedKmh = f[i + 7].toFloat() * KNOTS_TO_KMH;
    fix.sats = 0;
    for (int s = 1; s < i; s++) fix.sats += f[s].toInt();
    return true;
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  // USB CDC: give the serial monitor a moment to attach so the banner is not lost.
  const unsigned long waitStart = millis();
  while (!Serial && millis() - waitStart < 3000) delay(10);

  Serial.println("Encendiendo modem...");
  powerOnModem();
  SerialAT.begin(MODEM_BAUDRATE, SERIAL_8N1, MODEM_RX_PIN, MODEM_TX_PIN);
  delay(3000);

  int retry = 0;
  while (!modem.testAT(1000)) {
    Serial.print('.');
    if (++retry % 30 == 0) pulsePwrKey();
  }
  Serial.println();
  modem.sendAT("E0");  // no command echo
  modem.waitResponse();
  Serial.printf("Modem: %s\n", modem.getModemName().c_str());

  while (!modem.enableGPS(MODEM_GPS_ENABLE_GPIO, MODEM_GPS_ENABLE_LEVEL)) {
    Serial.print('.');
    delay(500);
  }
  Serial.println(modem.setGPSMode(GNSS_MODE_ALL) ? "GNSS: GPS + GLONASS + GALILEO + BDS"
                                                 : "GNSS: modo por defecto");
  Serial.println("GNSS encendido. Necesita cielo abierto; el primer fix puede tardar 1-2 min.");
  startMs = millis();
}

void loop() {
  const unsigned long now = millis();
  if (lastSampleMs != 0 && now - lastSampleMs < SAMPLE_EVERY_MS) {
    delay(10);
    return;
  }
  lastSampleMs = now;

  const String raw = modem.getGPSraw();
  Fix fix;
  if (!parseFix(raw, fix)) {
    Serial.printf("GNSS sin fix (%lus)\n", (now - startMs) / 1000);
    return;
  }
  // Show the modem's own line once, to check the field order on this firmware.
  if (!rawShown) {
    Serial.printf("RAW %s\n", raw.c_str());
    rawShown = true;
  }
  Serial.printf("POINT {\"ts\":%ld,\"lat\":%.6f,\"lon\":%.6f,\"speed_kmh\":%.1f,\"sats\":%d}\n",
                fix.ts, fix.lat, fix.lon, fix.speedKmh, fix.sats);
}
