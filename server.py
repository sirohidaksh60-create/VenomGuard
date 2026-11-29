"""
VenomGuard - ASGI Server (Starlette + Uvicorn)
Multi-Animal Venom Emergency Finder, WhatsApp Bot Simulator & Pre-Alert Network
"""
import math
import json
import datetime
import sqlite3
from pathlib import Path
from starlette.applications import Starlette
from starlette.responses import JSONResponse, FileResponse
from starlette.routing import Route, Mount
from starlette.staticfiles import StaticFiles
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware

from database import DB_FILE, get_db, init_db

# Ensure DB initialized
init_db()

# --- Utility Functions ---

def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0 # Earth radius in kilometers
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dlon / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

def calculate_road_eta(straight_km):
    # Rural road winding factor ~ 1.35x
    road_km = round(straight_km * 1.35, 1)
    # Average emergency transit speed in rural/semi-urban conditions ~ 40 km/h
    eta_minutes = max(3, int(round((road_km / 40.0) * 60)))
    return road_km, eta_minutes

def get_freshness_status(last_updated_str):
    try:
        updated_time = datetime.datetime.fromisoformat(last_updated_str)
    except Exception:
        return "unverified", "Unknown update time", 999.0

    delta = datetime.datetime.now() - updated_time
    hours = delta.total_seconds() / 3600.0

    if hours < 1:
        mins = int(delta.total_seconds() / 60)
        label = f"Updated {mins} mins ago (Live)"
        status = "fresh"
    elif hours <= 6:
        label = f"Updated {int(hours)}h ago (Fresh)"
        status = "fresh"
    elif hours <= 24:
        label = f"Updated {int(hours)}h ago (Verified today)"
        status = "valid"
    elif hours <= 72:
        label = f"Updated {int(hours)}h ago (Needs Re-verification)"
        status = "unverified"
    else:
        days = int(hours / 24)
        label = f"Updated {days}d ago (Stale)"
        status = "stale"

    return status, label, round(hours, 1)

# --- API Endpoints ---

async def api_antidotes(request):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM antidote_types")
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return JSONResponse({"status": "success", "data": rows})

async def api_facilities(request):
    conn = get_db()
    cursor = conn.cursor()
    
    cursor.execute("""
    SELECT f.*, 
           GROUP_CONCAT(s.antidote_id || ':' || s.quantity || ':' || s.last_updated, ';') as stock_summary
    FROM facilities f
    LEFT JOIN stock s ON f.id = s.facility_id
    GROUP BY f.id
    """)
    
    facilities = []
    for row in cursor.fetchall():
        d = dict(row)
        stock_summary = d.pop("stock_summary")
        items = {}
        if stock_summary:
            for item in stock_summary.split(";"):
                parts = item.split(":")
                if len(parts) >= 3:
                    a_id, qty, l_up = parts[0], int(parts[1]), parts[2]
                    status, label, hours = get_freshness_status(l_up)
                    items[a_id] = {
                        "quantity": qty,
                        "last_updated": l_up,
                        "freshness_status": status,
                        "freshness_label": label,
                        "hours_ago": hours
                    }
        d["stock"] = items
        facilities.append(d)
        
    conn.close()
    return JSONResponse({"status": "success", "data": facilities})

async def api_search(request):
    """
    Search nearest facilities with stock for a selected animal category.
    Payload: { "lat": 19.9210, "lon": 73.5780, "animal_category": "Snake" }
    """
    try:
        body = await request.json()
    except Exception:
        body = {}

    user_lat = float(body.get("lat", 19.9975)) # default to Nashik center
    user_lon = float(body.get("lon", 73.7898))
    animal_category = body.get("animal_category", "Snake")

    conn = get_db()
    cursor = conn.cursor()

    # Find relevant antidote id(s) for the animal
    cursor.execute("SELECT id, common_name, dosage_guideline FROM antidote_types WHERE animal_category = ?", (animal_category,))
    antidote_rows = cursor.fetchall()
    if not antidote_rows:
        # Fallback to Snake polyvalent if not matched
        cursor.execute("SELECT id, common_name, dosage_guideline FROM antidote_types WHERE id = 'ASV_POLY'")
        antidote_rows = cursor.fetchall()

    antidote_ids = [r["id"] for r in antidote_rows]
    primary_antidote = dict(antidote_rows[0])

    # Query facilities with stock for this antidote
    placeholders = ",".join(["?"] * len(antidote_ids))
    query = f"""
    SELECT f.id, f.name, f.type, f.district, f.lat, f.lon, f.address, f.phone, f.is_24x7, f.icu_available, f.ventilator_count,
           s.antidote_id, s.quantity, s.last_updated, s.batch_no, s.updated_by
    FROM facilities f
    JOIN stock s ON f.id = s.facility_id
    WHERE s.antidote_id IN ({placeholders})
    """
    cursor.execute(query, antidote_ids)
    rows = cursor.fetchall()

    results = []
    for r in rows:
        d = dict(r)
        crow_km = haversine_km(user_lat, user_lon, d["lat"], d["lon"])
        road_km, eta_mins = calculate_road_eta(crow_km)
        freshness_status, freshness_label, hours_ago = get_freshness_status(d["last_updated"])

        # Exclude completely stale records (> 72 hours) from emergency recommendation
        if freshness_status == "stale":
            continue

        d["crow_flies_km"] = round(crow_km, 1)
        d["road_km"] = road_km
        d["eta_minutes"] = eta_mins
        d["freshness_status"] = freshness_status
        d["freshness_label"] = freshness_label
        d["hours_ago"] = hours_ago
        d["has_stock"] = d["quantity"] > 0
        d["antidote_name"] = primary_antidote["common_name"]
        d["dosage_guideline"] = primary_antidote["dosage_guideline"]

        results.append(d)

    # Sort algorithm:
    # 1. Primary: Facilities that HAVE stock (quantity > 0)
    # 2. Secondary: ETA / Travel time (closest first)
    # 3. Tertiary: Freshness (prefer verified over unverified)
    results.sort(key=lambda x: (
        0 if x["has_stock"] else 1,
        0 if x["freshness_status"] in ["fresh", "valid"] else 1,
        x["eta_minutes"]
    ))

    conn.close()

    return JSONResponse({
        "status": "success",
        "user_coords": {"lat": user_lat, "lon": user_lon},
        "animal_category": animal_category,
        "antidote_info": primary_antidote,
        "total_found": len(results),
        "recommended": results[:5] # Top 5 best candidates
    })

async def api_create_pre_alert(request):
    """
    Dispatches patient pre-arrival alert to hospital emergency room.
    """
    body = await request.json()
    alert_id = f"ALERT-{datetime.datetime.now().strftime('%m%d%H%M%S')}"

    facility_id = body.get("facility_id")
    animal_type = body.get("animal_type", "Snake")
    victim_name = body.get("victim_name", "Anonymous Patient")
    victim_phone = body.get("victim_phone", "+91 90000 00000")
    victim_lat = float(body.get("lat", 19.9975))
    victim_lon = float(body.get("lon", 73.7898))
    victim_location_name = body.get("location_name", "Rural Location")
    eta_minutes = int(body.get("eta_minutes", 20))
    symptoms = body.get("symptoms", "Acute bite/sting, swelling, severe localized pain")

    now = datetime.datetime.now().isoformat()

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
    INSERT INTO emergency_alerts (
        id, animal_type, victim_name, victim_phone, victim_lat, victim_lon,
        victim_location_name, facility_id, estimated_eta_minutes, status,
        symptoms, bitten_at_time, alert_timestamp, hospital_acknowledged
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    """, (
        alert_id, animal_type, victim_name, victim_phone, victim_lat, victim_lon,
        victim_location_name, facility_id, eta_minutes, "en_route",
        symptoms, now, now
    ))
    conn.commit()

    # Fetch facility phone for confirmation
    cursor.execute("SELECT name, phone FROM facilities WHERE id = ?", (facility_id,))
    fac = cursor.fetchone()
    conn.close()

    return JSONResponse({
        "status": "success",
        "alert_id": alert_id,
        "hospital_name": fac["name"] if fac else "Target Hospital",
        "hospital_phone": fac["phone"] if fac else "",
        "eta_minutes": eta_minutes,
        "message": f"Pre-alert dispatched! {fac['name'] if fac else 'Hospital'} emergency team has been notified of your incoming arrival."
    })

async def api_get_alerts(request):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT a.*, f.name as hospital_name, f.phone as hospital_phone, f.type as hospital_type
    FROM emergency_alerts a
    JOIN facilities f ON a.facility_id = f.id
    ORDER BY a.alert_timestamp DESC
    LIMIT 20
    """)
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return JSONResponse({"status": "success", "data": rows})

async def api_ack_alert(request):
    alert_id = request.path_params.get("id")
    body = await request.json()
    action = body.get("action", "acknowledge") # acknowledge, ready, arrived, treated

    conn = get_db()
    cursor = conn.cursor()
    if action == "ready":
        cursor.execute("UPDATE emergency_alerts SET hospital_acknowledged = 1, status = 'team_ready' WHERE id = ?", (alert_id,))
    elif action == "arrived":
        cursor.execute("UPDATE emergency_alerts SET status = 'arrived' WHERE id = ?", (alert_id,))
    elif action == "treated":
        cursor.execute("UPDATE emergency_alerts SET status = 'treated' WHERE id = ?", (alert_id,))
    else:
        cursor.execute("UPDATE emergency_alerts SET hospital_acknowledged = 1 WHERE id = ?", (alert_id,))
    
    conn.commit()
    conn.close()
    return JSONResponse({"status": "success", "alert_id": alert_id, "new_status": action})

async def api_bot_webhook(request):
    """
    Zero-friction WhatsApp / Telegram / SMS Bot Simulator webhook.
    Parses natural language updates like:
      - "ASV 12"
      - "Scorpion 5"
      - "Rabies 20"
      - "Spider 8"
      - "Trimbak ASV 10"
      - "FAC_003 ASV 6"
      - "Stock report: ASV:14, SAV:6"
    """
    body = await request.json()
    sender_phone = body.get("sender", "+91 94220 88120")
    sender_name = body.get("sender_name", "Nurse / Pharmacist")
    raw_message = body.get("message", "").strip()
    facility_id_override = body.get("facility_id", None)

    if not raw_message:
        return JSONResponse({
            "status": "error",
            "reply": "Please type something like 'ASV 10' or 'Scorpion 4' to update your hospital stock."
        }, status_code=400)

    # Parsing logic
    conn = get_db()
    cursor = conn.cursor()

    # Determine facility
    target_facility_id = facility_id_override
    cursor.execute("SELECT id, name FROM facilities")
    all_facs = cursor.fetchall()

    text_lower = raw_message.lower()

    if not target_facility_id:
        # Check if message mentions facility name or code
        for fac in all_facs:
            if fac["id"].lower() in text_lower or any(word in text_lower for word in fac["name"].lower().split() if len(word) > 4):
                target_facility_id = fac["id"]
                break

    # If still not found, default to Igatpuri or first rural facility
    if not target_facility_id:
        target_facility_id = "FAC_002" # SDH Igatpuri default for test

    cursor.execute("SELECT id, name FROM facilities WHERE id = ?", (target_facility_id,))
    fac_record = cursor.fetchone()
    fac_name = fac_record["name"] if fac_record else "Facility"

    # Match antidote types
    antidote_map = {
        "asv": "ASV_POLY",
        "snake": "ASV_POLY",
        "snakebite": "ASV_POLY",
        "antivenom": "ASV_POLY",
        "polyvalent": "ASV_POLY",
        "sav": "SAV_SCORP",
        "scorp": "SAV_SCORP",
        "scorpion": "SAV_SCORP",
        "spider": "SPIDER_KIT",
        "insect": "SPIDER_KIT",
        "arv": "ARV_VACCINE",
        "rabies": "ARV_VACCINE",
        "dog": "ARV_VACCINE",
        "rig": "RIG_IMMUNO",
        "immunoglobulin": "RIG_IMMUNO"
    }

    # Extract numbers from message
    import re
    numbers = re.findall(r'\b\d+\b', raw_message)

    matched_antidotes = []
    for keyword, a_id in antidote_map.items():
        if keyword in text_lower:
            if a_id not in matched_antidotes:
                matched_antidotes.append(a_id)

    if not matched_antidotes:
        # Default to ASV if just a number was sent or generic query
        matched_antidotes = ["ASV_POLY"]

    updates_made = []
    now = datetime.datetime.now().isoformat()
    now_display = datetime.datetime.now().strftime("%I:%M %p")

    qty = int(numbers[0]) if numbers else 10 # Default demo quantity if none stated

    for a_id in matched_antidotes:
        # Check current stock
        cursor.execute("SELECT quantity FROM stock WHERE facility_id = ? AND antidote_id = ?", (target_facility_id, a_id))
        prev_row = cursor.fetchone()
        prev_qty = prev_row["quantity"] if prev_row else 0

        # Upsert stock
        cursor.execute("""
        INSERT INTO stock (facility_id, antidote_id, quantity, last_updated, updated_by, update_source)
        VALUES (?, ?, ?, ?, ?, 'whatsapp')
        ON CONFLICT(facility_id, antidote_id) DO UPDATE SET
            quantity = excluded.quantity,
            last_updated = excluded.last_updated,
            updated_by = excluded.updated_by,
            update_source = 'whatsapp'
        """, (target_facility_id, a_id, qty, now, f"{sender_name} ({sender_phone})"))

        # Log change
        cursor.execute("""
        INSERT INTO stock_logs (facility_id, antidote_id, previous_qty, new_qty, updated_by, timestamp, message_raw)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (target_facility_id, a_id, prev_qty, qty, sender_name, now, raw_message))

        # Get antidote common name
        cursor.execute("SELECT common_name FROM antidote_types WHERE id = ?", (a_id,))
        a_name = cursor.fetchone()["common_name"]
        updates_made.append(f"{a_name}: {qty} vials")

    conn.commit()
    conn.close()

    reply_text = (
        f"✅ *STOCK VERIFIED & UPDATED*\n"
        f"🏥 Facility: {fac_name}\n"
        f"📦 {', '.join(updates_made)}\n"
        f"⏰ Time: {now_display}\n"
        f"👤 Updated By: {sender_name}\n\n"
        f"🟢 Your facility is now marked as *VERIFIED LIVE* for emergency bites in the central network."
    )

    return JSONResponse({
        "status": "success",
        "facility_id": target_facility_id,
        "facility_name": fac_name,
        "reply": reply_text,
        "updates": updates_made
    })

async def api_analytics(request):
    conn = get_db()
    cursor = conn.cursor()

    # Total facilities
    cursor.execute("SELECT COUNT(*) FROM facilities")
    total_facilities = cursor.fetchone()[0]

    # ASV stock sum
    cursor.execute("SELECT SUM(quantity) FROM stock WHERE antidote_id = 'ASV_POLY'")
    total_asv_stock = cursor.fetchone()[0] or 0

    # Low stock facilities (< 5 vials ASV)
    cursor.execute("""
    SELECT f.id, f.name, f.district, s.quantity, s.last_updated
    FROM facilities f
    JOIN stock s ON f.id = s.facility_id
    WHERE s.antidote_id = 'ASV_POLY' AND s.quantity < 5
    ORDER BY s.quantity ASC
    """)
    low_stock = [dict(r) for r in cursor.fetchall()]

    # Critical stockouts (0 vials)
    stockouts = [r for r in low_stock if r["quantity"] == 0]

    # Pre-alerts today
    cursor.execute("SELECT COUNT(*) FROM emergency_alerts")
    total_alerts = cursor.fetchone()[0]

    # Breakdown by animal type
    cursor.execute("SELECT animal_type, COUNT(*) as count FROM emergency_alerts GROUP BY animal_type")
    animal_breakdown = [dict(r) for r in cursor.fetchall()]

    conn.close()

    return JSONResponse({
        "status": "success",
        "data": {
            "total_facilities": total_facilities,
            "total_asv_vials": total_asv_stock,
            "low_stock_count": len(low_stock),
            "stockout_count": len(stockouts),
            "low_stock_facilities": low_stock,
            "total_emergency_alerts": total_alerts,
            "animal_breakdown": animal_breakdown
        }
    })

# --- Starlette App Wiring ---

routes = [
    Route("/api/antidotes", api_antidotes, methods=["GET"]),
    Route("/api/facilities", api_facilities, methods=["GET"]),
    Route("/api/search", api_search, methods=["POST"]),
    Route("/api/pre-alert", api_create_pre_alert, methods=["POST"]),
    Route("/api/alerts", api_get_alerts, methods=["GET"]),
    Route("/api/alerts/{id}/ack", api_ack_alert, methods=["POST"]),
    Route("/api/bot/webhook", api_bot_webhook, methods=["POST"]),
    Route("/api/analytics", api_analytics, methods=["GET"]),
    Mount("/static", StaticFiles(directory=str(Path(__file__).parent / "static")), name="static"),
    Route("/", lambda req: FileResponse(str(Path(__file__).parent / "static" / "index.html")), methods=["GET"]),
]

middleware = [
    Middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
]

app = Starlette(debug=True, routes=routes, middleware=middleware)

if __name__ == "__main__":
    import uvicorn
    print("\n========================================================")
    print("🚀 VenomGuard Server Starting on http://127.0.0.1:8000")
    print("========================================================\n")
    uvicorn.run("server:app", host="127.0.0.1", port=8000, reload=False)
