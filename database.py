"""
VenomGuard - Database & Seeding Script
Initializes SQLite database with realistic hospitals, healthcare centers, antivenom stock, and emergency request logs.
"""
import sqlite3
import datetime
from pathlib import Path

DB_FILE = Path(__file__).parent / "venomguard.db"

def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    cursor = conn.cursor()

    # 1. Facilities table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS facilities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,          -- PHC, CHC, Sub-District, District Hospital, Medical College
        district TEXT NOT NULL,
        state TEXT NOT NULL,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        address TEXT NOT NULL,
        phone TEXT NOT NULL,
        is_24x7 INTEGER DEFAULT 1,
        icu_available INTEGER DEFAULT 0,
        ventilator_count INTEGER DEFAULT 0
    )
    """)

    # 2. Antidote/Resource types
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS antidote_types (
        id TEXT PRIMARY KEY,
        common_name TEXT NOT NULL,
        animal_category TEXT NOT NULL, -- Snake, Scorpion, Spider, Dog/Rabid, Marine
        clinical_name TEXT NOT NULL,
        unit TEXT DEFAULT 'vials',
        dosage_guideline TEXT NOT NULL,
        storage_temp TEXT NOT NULL
    )
    """)

    # 3. Stock table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS stock (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        facility_id TEXT NOT NULL,
        antidote_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        batch_no TEXT,
        expiry_date TEXT,
        last_updated DATETIME NOT NULL,
        updated_by TEXT NOT NULL,
        update_source TEXT DEFAULT 'whatsapp', -- whatsapp, sms, web, telegram
        FOREIGN KEY (facility_id) REFERENCES facilities (id),
        FOREIGN KEY (antidote_id) REFERENCES antidote_types (id),
        UNIQUE(facility_id, antidote_id)
    )
    """)

    # 4. Emergency Alerts / Pre-Alerts Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS emergency_alerts (
        id TEXT PRIMARY KEY,
        animal_type TEXT NOT NULL,
        victim_name TEXT,
        victim_phone TEXT,
        victim_lat REAL NOT NULL,
        victim_lon REAL NOT NULL,
        victim_location_name TEXT,
        facility_id TEXT NOT NULL,
        estimated_eta_minutes INTEGER NOT NULL,
        status TEXT DEFAULT 'en_route', -- en_route, arrived, treated, diverted
        symptoms TEXT,
        bitten_at_time DATETIME NOT NULL,
        alert_timestamp DATETIME NOT NULL,
        hospital_acknowledged INTEGER DEFAULT 0,
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
    )
    """)

    # 5. Stock Update Audit Log
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS stock_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        facility_id TEXT NOT NULL,
        antidote_id TEXT NOT NULL,
        previous_qty INTEGER,
        new_qty INTEGER,
        updated_by TEXT,
        timestamp DATETIME NOT NULL,
        message_raw TEXT
    )
    """)

    conn.commit()
    seed_data(conn)
    conn.close()
    print("VenomGuard database initialized and seeded successfully.")

def seed_data(conn):
    cursor = conn.cursor()

    # Check if already seeded
    cursor.execute("SELECT COUNT(*) FROM antidote_types")
    if cursor.fetchone()[0] > 0:
        return

    # Seed Antidote Categories & Items
    antidotes = [
        (
            "ASV_POLY", 
            "Anti-Snake Venom (Polyvalent)", 
            "Snake", 
            "Lyophilized Polyvalent Enzyme Refined Equine ASV (Big 4: Cobra, Russell Viper, Saw-scaled Viper, Krait)", 
            "vials", 
            "Initial dose 10 vials IV infusion in normal saline over 1 hr. Monitor clotting 20WBCT.", 
            "2°C - 8°C"
        ),
        (
            "SAV_SCORP", 
            "Scorpion Antivenom", 
            "Scorpion", 
            "Monovalent/Polyvalent Anti-Scorpion Venom Serum + Prazosin Protocol", 
            "vials", 
            "Titrated with Prazosin 30 mcg/kg/dose. Antivenom for severe systemic envenomation.", 
            "2°C - 8°C"
        ),
        (
            "SPIDER_KIT", 
            "Spider / Insect Anaphylaxis Kit", 
            "Spider", 
            "Epinephrine 1:1000 + Hydrocortisone + Chlorpheniramine + Analgesics", 
            "kits", 
            "IM Epinephrine for anaphylaxis, local wound toilet, tetanus prophylaxis.", 
            "15°C - 25°C"
        ),
        (
            "ARV_VACCINE", 
            "Anti-Rabies Vaccine (ARV)", 
            "Dog/Rabid Animal", 
            "Purified Vero Cell Rabies Vaccine (PVRV) / HDCV", 
            "vials", 
            "Intradermal regimen (0.1 ml at 2 sites on Days 0, 3, 7, 28) or IM regimen.", 
            "2°C - 8°C"
        ),
        (
            "RIG_IMMUNO", 
            "Rabies Immunoglobulin (RIG)", 
            "Dog/Rabid Animal", 
            "Equine (ERIG 40 IU/kg) or Human Rabies Immunoglobulin (HRIG 20 IU/kg)", 
            "vials", 
            "Infiltrate deep into and around wound margins for Category III bites.", 
            "2°C - 8°C"
        ),
    ]

    cursor.executemany("""
    INSERT INTO antidote_types (id, common_name, animal_category, clinical_name, unit, dosage_guideline, storage_temp)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    """, antidotes)

    # Seed Facilities (Realistic Pilot District: Nashik / Trimbak / Igatpuri rural-urban belt, famous for agricultural snakebite vulnerability)
    facilities = [
        ("FAC_001", "Nashik District Civil Hospital", "District Hospital", "Nashik", "Maharashtra", 19.9975, 73.7898, "Old Agra Road, Near Shalimar, Nashik", "+91 253 257 2345", 1, 1, 14),
        ("FAC_002", "Sub-District Hospital Igatpuri", "Sub-District Hospital", "Nashik", "Maharashtra", 19.6974, 73.5594, "Mumbai-Nashik Highway, Igatpuri", "+91 2553 244 102", 1, 1, 4),
        ("FAC_003", "Trimbakeshwar Rural Hospital", "Rural Hospital", "Nashik", "Maharashtra", 19.9392, 73.5307, "Main Road, Near Trimbak Mandir, Trimbakeshwar", "+91 2594 233 410", 1, 0, 2),
        ("FAC_004", "Dindori Community Health Center (CHC)", "CHC", "Nashik", "Maharashtra", 20.2014, 73.8329, "State Highway 17, Dindori", "+91 2557 221 340", 1, 0, 1),
        ("FAC_005", "Sinnar Rural Hospital", "Rural Hospital", "Nashik", "Maharashtra", 19.8456, 74.0012, "Nashik-Pune Road, Sinnar", "+91 2551 220 511", 1, 1, 3),
        ("FAC_006", "Girnare Primary Health Center (PHC)", "PHC", "Nashik", "Maharashtra", 19.9880, 73.6210, "Girnare Village, Gangapur Dam Road", "+91 94221 00012", 1, 0, 0),
        ("FAC_007", "Deola Community Health Center", "CHC", "Nashik", "Maharashtra", 20.4560, 74.1890, "Kalwan-Deola Road, Deola", "+91 2592 228 100", 1, 0, 1),
        ("FAC_008", "Kalwan Sub-District Hospital", "Sub-District Hospital", "Nashik", "Maharashtra", 20.4950, 73.9680, "Tribal Health Zone, Kalwan", "+91 2592 222 050", 1, 1, 3),
        ("FAC_009", "Peth Tribal Primary Health Center (PHC)", "PHC", "Nashik", "Maharashtra", 20.2580, 73.5040, "Peth Forest Area, Peth", "+91 94239 88120", 1, 0, 0),
        ("FAC_010", "Surgana Rural Hospital", "Rural Hospital", "Nashik", "Maharashtra", 20.5700, 73.6200, "Surgana Taluka Center", "+91 2593 242 120", 1, 0, 1),
        ("FAC_011", "Lifeline Multispecialty Emergency Center (Private)", "Private Hospital", "Nashik", "Maharashtra", 20.0050, 73.7650, "College Road, Nashik Urban", "+91 253 234 9900", 1, 1, 8),
        ("FAC_012", "Harsul Primary Health Center (PHC)", "PHC", "Nashik", "Maharashtra", 20.0890, 73.4110, "Trimbak Forest Belt, Harsul", "+91 94220 55109", 1, 0, 0),
    ]

    cursor.executemany("""
    INSERT INTO facilities (id, name, type, district, state, lat, lon, address, phone, is_24x7, icu_available, ventilator_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, facilities)

    # Current reference time
    now = datetime.datetime.now()

    # Seed Initial Stocks with varying freshness and stock levels
    # (Some fresh, some running low, some stale for testing verification flags)
    sample_stocks = [
        # Nashik Civil: High stock, fresh (updated 1 hr ago)
        ("FAC_001", "ASV_POLY", 34, "ASV-2026-N89", "2027-10-31", (now - datetime.timedelta(hours=1)).isoformat(), "Dr. Kulkarni (Chief Pharmacist)", "whatsapp"),
        ("FAC_001", "SAV_SCORP", 18, "SAV-991", "2027-08-15", (now - datetime.timedelta(hours=1)).isoformat(), "Dr. Kulkarni (Chief Pharmacist)", "whatsapp"),
        ("FAC_001", "SPIDER_KIT", 25, "SP-44", "2027-12-31", (now - datetime.timedelta(hours=1)).isoformat(), "Dr. Kulkarni (Chief Pharmacist)", "whatsapp"),
        ("FAC_001", "ARV_VACCINE", 60, "ARV-1120", "2027-09-30", (now - datetime.timedelta(hours=1)).isoformat(), "Dr. Kulkarni (Chief Pharmacist)", "whatsapp"),
        ("FAC_001", "RIG_IMMUNO", 14, "RIG-302", "2027-06-30", (now - datetime.timedelta(hours=1)).isoformat(), "Dr. Kulkarni (Chief Pharmacist)", "whatsapp"),

        # Igatpuri SDH: Moderate stock, updated 3 hrs ago
        ("FAC_002", "ASV_POLY", 12, "ASV-2026-N12", "2027-11-30", (now - datetime.timedelta(hours=3)).isoformat(), "Nurse Vandana (ER Duty)", "whatsapp"),
        ("FAC_002", "SAV_SCORP", 6, "SAV-882", "2027-05-20", (now - datetime.timedelta(hours=3)).isoformat(), "Nurse Vandana (ER Duty)", "whatsapp"),
        ("FAC_002", "ARV_VACCINE", 18, "ARV-980", "2027-08-30", (now - datetime.timedelta(hours=3)).isoformat(), "Nurse Vandana (ER Duty)", "whatsapp"),

        # Trimbak Rural: CRITICAL LOW (2 vials left), updated 40 mins ago
        ("FAC_003", "ASV_POLY", 2, "ASV-2026-T01", "2027-04-10", (now - datetime.timedelta(minutes=40)).isoformat(), "Pharmacist Shinde", "sms"),
        ("FAC_003", "SAV_SCORP", 1, "SAV-701", "2027-03-15", (now - datetime.timedelta(minutes=40)).isoformat(), "Pharmacist Shinde", "sms"),
        ("FAC_003", "ARV_VACCINE", 8, "ARV-310", "2027-07-20", (now - datetime.timedelta(minutes=40)).isoformat(), "Pharmacist Shinde", "sms"),

        # Dindori CHC: Good stock, updated 8 hours ago
        ("FAC_004", "ASV_POLY", 15, "ASV-2026-D44", "2027-12-15", (now - datetime.timedelta(hours=8)).isoformat(), "Staff Nurse Patil", "whatsapp"),
        ("FAC_004", "SAV_SCORP", 8, "SAV-612", "2027-06-10", (now - datetime.timedelta(hours=8)).isoformat(), "Staff Nurse Patil", "whatsapp"),
        ("FAC_004", "ARV_VACCINE", 22, "ARV-405", "2027-09-15", (now - datetime.timedelta(hours=8)).isoformat(), "Staff Nurse Patil", "whatsapp"),

        # Sinnar Rural: Out of stock (0 vials ASV), updated 2 hours ago
        ("FAC_005", "ASV_POLY", 0, "N/A", "N/A", (now - datetime.timedelta(hours=2)).isoformat(), "Dr. Deshmukh", "web"),
        ("FAC_005", "SAV_SCORP", 4, "SAV-331", "2027-04-30", (now - datetime.timedelta(hours=2)).isoformat(), "Dr. Deshmukh", "web"),
        ("FAC_005", "ARV_VACCINE", 15, "ARV-202", "2027-10-10", (now - datetime.timedelta(hours=2)).isoformat(), "Dr. Deshmukh", "web"),

        # Girnare PHC: Moderate, UNVERIFIED (Updated 32 hours ago)
        ("FAC_006", "ASV_POLY", 5, "ASV-2025-G10", "2027-01-31", (now - datetime.timedelta(hours=32)).isoformat(), "Nurse Anita", "whatsapp"),
        ("FAC_006", "SAV_SCORP", 2, "SAV-190", "2027-02-15", (now - datetime.timedelta(hours=32)).isoformat(), "Nurse Anita", "whatsapp"),

        # Deola CHC: Good stock, updated 5 hours ago
        ("FAC_007", "ASV_POLY", 9, "ASV-2026-DE2", "2027-11-15", (now - datetime.timedelta(hours=5)).isoformat(), "Pharmacist Bhamre", "whatsapp"),
        ("FAC_007", "SAV_SCORP", 5, "SAV-441", "2027-05-18", (now - datetime.timedelta(hours=5)).isoformat(), "Pharmacist Bhamre", "whatsapp"),

        # Kalwan SDH: Strong stock, updated 4 hours ago
        ("FAC_008", "ASV_POLY", 18, "ASV-2026-K9", "2027-12-01", (now - datetime.timedelta(hours=4)).isoformat(), "Dr. Jadhav", "whatsapp"),
        ("FAC_008", "SAV_SCORP", 10, "SAV-550", "2027-08-25", (now - datetime.timedelta(hours=4)).isoformat(), "Dr. Jadhav", "whatsapp"),
        ("FAC_008", "ARV_VACCINE", 30, "ARV-551", "2027-11-20", (now - datetime.timedelta(hours=4)).isoformat(), "Dr. Jadhav", "whatsapp"),

        # Peth Tribal PHC: EXPIRED/STALE (> 80 hours ago, should be flagged/hidden)
        ("FAC_009", "ASV_POLY", 4, "ASV-OLD", "2027-02-10", (now - datetime.timedelta(hours=82)).isoformat(), "Unknown", "sms"),

        # Lifeline Private: 20 vials ASV, updated 1 hr ago
        ("FAC_011", "ASV_POLY", 20, "ASV-PVT-01", "2028-01-15", (now - datetime.timedelta(hours=1)).isoformat(), "ER Reception", "web"),
        ("FAC_011", "SAV_SCORP", 8, "SAV-PVT-02", "2027-09-10", (now - datetime.timedelta(hours=1)).isoformat(), "ER Reception", "web"),
        ("FAC_011", "RIG_IMMUNO", 10, "RIG-PVT-03", "2027-08-30", (now - datetime.timedelta(hours=1)).isoformat(), "ER Reception", "web"),

        # Harsul PHC: 3 vials ASV, updated 2 hours ago
        ("FAC_012", "ASV_POLY", 3, "ASV-HAR-01", "2027-05-10", (now - datetime.timedelta(hours=2)).isoformat(), "ANM Rekha", "whatsapp"),
    ]

    cursor.executemany("""
    INSERT INTO stock (facility_id, antidote_id, quantity, batch_no, expiry_date, last_updated, updated_by, update_source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, sample_stocks)

    # Seed a couple of active pre-alerts for realistic ER monitoring
    alerts = [
        (
            "ALERT_DEMO_01", 
            "Snake", 
            "Ramesh Gaikwad (Farmer, 42M)", 
            "+91 98221 44556", 
            19.9210, 
            73.5780, 
            "Anjaneri Village, Trimbak Road", 
            "FAC_001", 
            22, 
            "en_route", 
            "Bitten on right ankle while harvesting paddy. Suspected Russell's Viper. Local swelling, continuous bleeding from fang marks.", 
            (now - datetime.timedelta(minutes=8)).isoformat(), 
            (now - datetime.timedelta(minutes=7)).isoformat(), 
            1
        ),
        (
            "ALERT_DEMO_02", 
            "Scorpion", 
            "Sunita Shinde (9F)", 
            "+91 94220 11988", 
            19.7210, 
            73.5710, 
            "Kavnai Village, Igatpuri", 
            "FAC_002", 
            14, 
            "en_route", 
            "Red scorpion sting on left toe. Severe radiating pain, excessive sweating and tachycardia.", 
            (now - datetime.timedelta(minutes=5)).isoformat(), 
            (now - datetime.timedelta(minutes=4)).isoformat(), 
            0
        )
    ]

    cursor.executemany("""
    INSERT INTO emergency_alerts (id, animal_type, victim_name, victim_phone, victim_lat, victim_lon, victim_location_name, facility_id, estimated_eta_minutes, status, symptoms, bitten_at_time, alert_timestamp, hospital_acknowledged)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, alerts)

    conn.commit()

if __name__ == "__main__":
    init_db()
