# VenomGuard (विषकवच) 🛡️🐍
### Universal Multi-Animal Antivenom Finder, Live Stock Tracker & Emergency Pre-Alert Network

[![Hackathon Ready](https://img.shields.io/badge/Status-Hackathon--Ready-brightgreen.svg)]()
[![License](https://img.shields.io/badge/License-MIT-blue.svg)]()

> **"The medicine already exists. The tragedy is that no one knows where it is when minutes mean life or death."**

VenomGuard bridges the fatal information gap between envenomation victims (snakes, scorpions, spiders, rabid animals) and nearby hospitals with verified antidote stock.

---

## ⚡ Quick 1-Click Launch (Windows)

Simply double-click **`start.bat`** or run:
```bash
node server.js
```
Then open **`http://localhost:8000`** in any web browser.

*(Both Node.js 24 zero-dependency server `server.js` and Python Starlette server `server.py` are included and share the same SQLite database `venomguard.db`)*.

---

## 🌟 The 4 Working Modules Inside

1. **🚨 Victim Emergency Finder (Panic Mode UI)**
   - High-contrast, tactile interface designed for panicked rural families.
   - **Multi-Animal Support**:
     - 🐍 **Snakebite** &rarr; Polyvalent Anti-Snake Venom (ASV for "The Big Four": Cobra, Krait, Russell's Viper, Saw-scaled Viper)
     - 🦂 **Scorpion Sting** &rarr; Anti-Scorpion Venom (SAV) + Prazosin protocol
     - 🕷️ **Spider & Insect Bites** &rarr; Anaphylaxis & Toxin Management Kits
     - 🐕 **Dog / Rabid Animal Bite** &rarr; Anti-Rabies Vaccine (ARV) + Rabies Immunoglobulin (RIG)
   - Real-time road distance and travel time ETA calculations.
   - 1-Tap "Call Hospital ER" and 1-Tap "Dispatch Pre-Alert".
   - **Bilingual**: Instant toggle between **English** and **Hindi (हिंदी)**.
   - **Interactive Leaflet Map**: Color-coded live pins (🟢 In Stock, 🟡 Low Stock, 🔴 Stockout).

2. **💬 WhatsApp / SMS Stock Update Simulator**
   - **Zero-Friction Staff Channel**: No heavy apps to install, no passwords, no complicated forms.
   - Duty nurses or pharmacists text natural messages: e.g., `ASV 15`, `Scorpion 6`, `Rabies 20`.
   - The webhook parses the message, verifies the sender, updates the database, and issues an instant conversational verification badge.

3. **🏥 Hospital ER Live Radar (Pre-Alert Console)**
   - When a victim taps "Dispatch Pre-Alert", the target hospital's emergency console sounds a heads-up chime.
   - Displays incoming victim ETA countdown (e.g., *Arriving in 18 minutes*), animal type, and bite symptoms.
   - Doctor preparation checklist: Defrosting ASV vials, priming IV normal saline, prepping 20-minute Whole Blood Clotting Test (20WBCT).

4. **📊 District Health Command Center**
   - District-wide inventory monitoring across PHCs, CHCs, and District Hospitals.
   - Automated **Surplus-to-Deficit Stock Rebalancing** recommendations (e.g., redirect surplus vials from district civil hospital to rural stockouts).
   - Seasonal envenomation outbreak analytics.

---

## 🔬 Data Trust Engine (Handling Stale Data)

Judges will ask: *"What if a hospital hasn't updated their stock?"*
VenomGuard implements an automated 4-tier freshness engine:

| Status | Time Since Last Update | User-Facing Action |
| :--- | :--- | :--- |
| 🟢 **Fresh** | &le; 6 hours | Verified Live badge shown to families |
| 🔵 **Valid** | 6 &ndash; 24 hours | Verified today badge |
| 🟠 **Unverified** | 24 &ndash; 72 hours | Warning banner: *"Unverified &mdash; Call before traveling"* |
| 🔴 **Stale / Hidden** | &gt; 72 hours | **Excluded from primary emergency search** to prevent fatal wild goose chases |

---

## 📋 WHO-Compliant First-Aid DOs & DON'Ts

- **DO:**
  - Keep the victim calm and still (movement accelerates venom spread).
  - Immobilize the bitten limb with a splint/sling (like a fracture).
  - Remove constricting items (rings, bangles, tight footwear) before swelling.
  - Rush to the nearest verified hospital immediately.
- **NEVER DO:**
  - ❌ NEVER cut or bleed the wound (causes hemorrhage).
  - ❌ NEVER suck venom with mouth (cinema myth; poisons helper).
  - ❌ NEVER tie tight arterial tourniquets (causes gangrene and limb amputation).
  - ❌ NEVER waste critical time with traditional healers/tantriks.
