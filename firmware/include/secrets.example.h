#pragma once
// Copy to include/secrets.h (not committed) and fill in.

// Gate identifier sent in every arrival.
#define GATE_ID "gate-1"

// Deployed app; the gate calls POST {API_BASE_URL}/api/arrivals.
#define API_BASE_URL "https://obrapulse.mmoraga-m3.workers.dev"

// Same value as the Worker secret (wrangler secret put GATE_TOKEN).
#define GATE_TOKEN "change-me"

// gate (WiFi): 2.4 GHz network, e.g. a phone hotspot (no captive portal).
#define WIFI_SSID "change-me"
#define WIFI_PASSWORD "change-me"

// gate-4g: mobile data APN. Empty lets the LTE network assign its default; set it
// if registration is denied or ends up "SMS only". Claro Chile: bam.clarochile.cl
#define NETWORK_APN ""
