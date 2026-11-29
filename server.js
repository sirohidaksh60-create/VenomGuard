/**
 * VenomGuard - Zero-Dependency High-Speed Server (Node.js 24 + node:sqlite)
 * Multi-Animal Antivenom Finder, WhatsApp Simulator & Hospital Pre-Alert Network
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'venomguard.db');
const STATIC_DIR = path.join(__dirname, 'static');
const PORT = process.env.PORT || 8000;

// Initialize Database Connection
const db = new DatabaseSync(DB_PATH);

// Utility: Haversine distance in KM
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Road ETA calculation (winding factor 1.35x, avg speed 40 km/h)
function calculateRoadEta(straightKm) {
  const roadKm = Math.round(straightKm * 1.35 * 10) / 10;
  const etaMinutes = Math.max(3, Math.round((roadKm / 40.0) * 60));
  return { roadKm, etaMinutes };
}

// Freshness classification
function getFreshnessStatus(lastUpdatedIso) {
  if (!lastUpdatedIso) return { status: 'unverified', label: 'Unknown', hours: 999 };
  const deltaMs = Date.now() - new Date(lastUpdatedIso).getTime();
  const hours = deltaMs / (1000 * 3600);

  if (hours < 1) {
    const mins = Math.max(1, Math.round(deltaMs / (1000 * 60)));
    return { status: 'fresh', label: `Updated ${mins}m ago (Live)`, hours: Math.round(hours * 10) / 10 };
  } else if (hours <= 6) {
    return { status: 'fresh', label: `Updated ${Math.round(hours)}h ago (Fresh)`, hours: Math.round(hours * 10) / 10 };
  } else if (hours <= 24) {
    return { status: 'valid', label: `Updated ${Math.round(hours)}h ago (Verified Today)`, hours: Math.round(hours * 10) / 10 };
  } else if (hours <= 72) {
    return { status: 'unverified', label: `Updated ${Math.round(hours)}h ago (Needs Re-verification)`, hours: Math.round(hours * 10) / 10 };
  } else {
    const days = Math.round(hours / 24);
    return { status: 'stale', label: `Updated ${days}d ago (Stale)`, hours: Math.round(hours * 10) / 10 };
  }
}

// Helper: Parse JSON Body
function parseJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

// Helper: Send JSON
function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

// Request Router
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  // --- API ROUTING ---

  // 1. Antidote list
  if (pathname === '/api/antidotes' && req.method === 'GET') {
    const stmt = db.prepare('SELECT * FROM antidote_types');
    const rows = stmt.all();
    return sendJson(res, 200, { status: 'success', data: rows });
  }

  // 2. Facilities list & stock
  if (pathname === '/api/facilities' && req.method === 'GET') {
    const stmt = db.prepare('SELECT * FROM facilities');
    const facilities = stmt.all();

    const stockStmt = db.prepare('SELECT * FROM stock');
    const allStock = stockStmt.all();

    const facilitiesMap = facilities.map(f => {
      const fStock = allStock.filter(s => s.facility_id === f.id);
      const stockObj = {};
      fStock.forEach(s => {
        const fresh = getFreshnessStatus(s.last_updated);
        stockObj[s.antidote_id] = {
          quantity: s.quantity,
          last_updated: s.last_updated,
          freshness_status: fresh.status,
          freshness_label: fresh.label,
          hours_ago: fresh.hours
        };
      });
      return { ...f, stock: stockObj };
    });

    return sendJson(res, 200, { status: 'success', data: facilitiesMap });
  }

  // 3. Search nearest with stock
  if (pathname === '/api/search' && req.method === 'POST') {
    const body = await parseJson(req);
    const userLat = parseFloat(body.lat || 19.9975);
    const userLon = parseFloat(body.lon || 73.7898);
    const animalCategory = body.animal_category || 'Snake';

    // Find antidote for animal
    const antStmt = db.prepare('SELECT id, common_name, dosage_guideline FROM antidote_types WHERE animal_category = ?');
    let antRows = antStmt.all(animalCategory);
    if (antRows.length === 0) {
      antRows = db.prepare('SELECT id, common_name, dosage_guideline FROM antidote_types WHERE id = "ASV_POLY"').all();
    }
    const primaryAntidote = antRows[0];

    // Join facilities and stock
    const qStmt = db.prepare(`
      SELECT f.id, f.name, f.type, f.district, f.lat, f.lon, f.address, f.phone, f.is_24x7, f.icu_available, f.ventilator_count,
             s.antidote_id, s.quantity, s.last_updated, s.batch_no, s.updated_by
      FROM facilities f
      JOIN stock s ON f.id = s.facility_id
      WHERE s.antidote_id = ?
    `);
    const rows = qStmt.all(primaryAntidote.id);

    const results = [];
    rows.forEach(r => {
      const crowKm = haversineKm(userLat, userLon, r.lat, r.lon);
      const { roadKm, etaMinutes } = calculateRoadEta(crowKm);
      const fresh = getFreshnessStatus(r.last_updated);

      if (fresh.status === 'stale') return; // Exclude > 72h

      results.push({
        ...r,
        crow_flies_km: Math.round(crowKm * 10) / 10,
        road_km: roadKm,
        eta_minutes: etaMinutes,
        freshness_status: fresh.status,
        freshness_label: fresh.label,
        hours_ago: fresh.hours,
        has_stock: r.quantity > 0,
        antidote_name: primaryAntidote.common_name,
        dosage_guideline: primaryAntidote.dosage_guideline
      });
    });

    // Ranking algorithm
    results.sort((a, b) => {
      // 1. Stock availability first
      if (a.has_stock !== b.has_stock) return a.has_stock ? -1 : 1;
      // 2. Freshness
      const aFresh = (a.freshness_status === 'fresh' || a.freshness_status === 'valid') ? 0 : 1;
      const bFresh = (b.freshness_status === 'fresh' || b.freshness_status === 'valid') ? 0 : 1;
      if (aFresh !== bFresh) return aFresh - bFresh;
      // 3. Travel time ETA
      return a.eta_minutes - b.eta_minutes;
    });

    return sendJson(res, 200, {
      status: 'success',
      user_coords: { lat: userLat, lon: userLon },
      animal_category: animalCategory,
      antidote_info: primaryAntidote,
      total_found: results.length,
      recommended: results.slice(0, 5)
    });
  }

  // 4. Pre-Alert Dispatch
  if (pathname === '/api/pre-alert' && req.method === 'POST') {
    const body = await parseJson(req);
    const alertId = `ALERT-${Date.now().toString().slice(-6)}`;
    const nowIso = new Date().toISOString();

    const stmt = db.prepare(`
      INSERT INTO emergency_alerts (
        id, animal_type, victim_name, victim_phone, victim_lat, victim_lon,
        victim_location_name, facility_id, estimated_eta_minutes, status,
        symptoms, bitten_at_time, alert_timestamp, hospital_acknowledged
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    stmt.run(
      alertId,
      body.animal_type || 'Snake',
      body.victim_name || 'Anonymous Patient',
      body.victim_phone || '+91 90000 00000',
      parseFloat(body.lat || 19.9975),
      parseFloat(body.lon || 73.7898),
      body.location_name || 'Rural Area',
      body.facility_id,
      parseInt(body.eta_minutes || 20),
      'en_route',
      body.symptoms || 'Acute envenomation',
      nowIso,
      nowIso
    );

    const facStmt = db.prepare('SELECT name, phone FROM facilities WHERE id = ?');
    const fac = facStmt.get(body.facility_id);

    return sendJson(res, 200, {
      status: 'success',
      alert_id: alertId,
      hospital_name: fac ? fac.name : 'Target Hospital',
      hospital_phone: fac ? fac.phone : '',
      eta_minutes: parseInt(body.eta_minutes || 20),
      message: `Pre-alert dispatched! ${fac ? fac.name : 'Hospital'} emergency team has been notified.`
    });
  }

  // 5. Get Live Alerts
  if (pathname === '/api/alerts' && req.method === 'GET') {
    const stmt = db.prepare(`
      SELECT a.*, f.name as hospital_name, f.phone as hospital_phone, f.type as hospital_type
      FROM emergency_alerts a
      JOIN facilities f ON a.facility_id = f.id
      ORDER BY a.alert_timestamp DESC
      LIMIT 20
    `);
    const rows = stmt.all();
    return sendJson(res, 200, { status: 'success', data: rows });
  }

  // 6. Acknowledge Alert
  if (pathname.startsWith('/api/alerts/') && pathname.endsWith('/ack') && req.method === 'POST') {
    const alertId = pathname.split('/')[3];
    const body = await parseJson(req);
    const action = body.action || 'acknowledge';

    let newStatus = 'team_ready';
    if (action === 'arrived') newStatus = 'arrived';
    if (action === 'treated') newStatus = 'treated';

    const stmt = db.prepare('UPDATE emergency_alerts SET hospital_acknowledged = 1, status = ? WHERE id = ?');
    stmt.run(newStatus, alertId);

    return sendJson(res, 200, { status: 'success', alert_id: alertId, new_status: newStatus });
  }

  // 7. WhatsApp / SMS Bot Webhook
  if (pathname === '/api/bot/webhook' && req.method === 'POST') {
    const body = await parseJson(req);
    const rawMessage = (body.message || '').trim();
    const senderName = body.sender_name || 'Staff Member';
    const senderPhone = body.sender || '+91 94220 88120';
    let targetFacilityId = body.facility_id || 'FAC_002'; // default Igatpuri SDH

    const textLower = rawMessage.toLowerCase();
    const numMatch = rawMessage.match(/\b\d+\b/);
    const qty = numMatch ? parseInt(numMatch[0]) : 10;

    let antidoteId = 'ASV_POLY';
    if (textLower.includes('scorp') || textLower.includes('sav')) antidoteId = 'SAV_SCORP';
    if (textLower.includes('spider') || textLower.includes('insect')) antidoteId = 'SPIDER_KIT';
    if (textLower.includes('rabies') || textLower.includes('arv') || textLower.includes('dog')) antidoteId = 'ARV_VACCINE';

    const nowIso = new Date().toISOString();
    const nowTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Upsert stock
    const upsertStmt = db.prepare(`
      INSERT INTO stock (facility_id, antidote_id, quantity, last_updated, updated_by, update_source)
      VALUES (?, ?, ?, ?, ?, 'whatsapp')
      ON CONFLICT(facility_id, antidote_id) DO UPDATE SET
        quantity = excluded.quantity,
        last_updated = excluded.last_updated,
        updated_by = excluded.updated_by,
        update_source = 'whatsapp'
    `);
    upsertStmt.run(targetFacilityId, antidoteId, qty, nowIso, `${senderName} (${senderPhone})`);

    const facStmt = db.prepare('SELECT name FROM facilities WHERE id = ?');
    const fac = facStmt.get(targetFacilityId);
    const facName = fac ? fac.name : 'Health Center';

    const antStmt = db.prepare('SELECT common_name FROM antidote_types WHERE id = ?');
    const ant = antStmt.get(antidoteId);
    const antName = ant ? ant.common_name : 'Antivenom';

    const replyText = `✅ *STOCK VERIFIED & UPDATED*\n🏥 Facility: ${facName}\n📦 ${antName}: ${qty} vials\n⏰ Time: ${nowTimeStr}\n👤 Updated By: ${senderName}\n\n🟢 Your facility is now marked as *VERIFIED LIVE* in the emergency network.`;

    return sendJson(res, 200, {
      status: 'success',
      facility_id: targetFacilityId,
      facility_name: facName,
      reply: replyText
    });
  }

  // 8. Analytics & Outbreak Intelligence
  if (pathname === '/api/analytics' && req.method === 'GET') {
    const facCount = db.prepare('SELECT COUNT(*) as count FROM facilities').get().count;
    const asvSum = db.prepare('SELECT SUM(quantity) as total FROM stock WHERE antidote_id = "ASV_POLY"').get().total || 0;
    const stockoutCount = db.prepare('SELECT COUNT(*) as count FROM stock WHERE antidote_id = "ASV_POLY" AND quantity = 0').get().count;
    const alertsCount = db.prepare('SELECT COUNT(*) as count FROM emergency_alerts').get().count;

    return sendJson(res, 200, {
      status: 'success',
      data: {
        total_facilities: facCount,
        total_asv_vials: asvSum,
        stockout_count: stockoutCount,
        total_emergency_alerts: alertsCount
      }
    });
  }

  // --- STATIC FILE SERVING ---
  let filePath = path.join(STATIC_DIR, pathname === '/' ? 'index.html' : pathname.replace('/static/', ''));

  if (!fs.existsSync(filePath)) {
    filePath = path.join(STATIC_DIR, 'index.html');
  }

  const ext = path.extname(filePath);
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
  };

  const contentType = mimeTypes[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n========================================================`);
  console.log(`🚀 VenomGuard (विषकवच) Server Active on http://127.0.0.1:${PORT}`);
  console.log(`🏥 Pilot Zone: Nashik District Antivenom Logistics Grid`);
  console.log(`💬 WhatsApp Webhook Simulator: Ready`);
  console.log(`🚨 Hospital ER Pre-Alert Radar: Online`);
  console.log(`========================================================\n`);
});
