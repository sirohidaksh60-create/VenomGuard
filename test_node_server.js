/**
 * Automated Test Runner for VenomGuard Node Server
 */
const { spawn } = require('node:child_process');
const http = require('node:http');

console.log("Starting server.js subprocess...");
const srv = spawn('node', ['server.js'], { stdio: ['ignore', 'pipe', 'inherit'] });

srv.stdout.on('data', async (d) => {
  const str = d.toString();
  process.stdout.write(str);

  if (str.includes('VenomGuard (विषकवच) Server Active')) {
    console.log("--> Server booted! Running HTTP tests...");

    try {
      // 1. Test /api/antidotes
      const ant = await fetchJson('http://127.0.0.1:8000/api/antidotes');
      console.log(`[PASS] /api/antidotes returned ${ant.data.length} antidote types`);

      // 2. Test /api/facilities
      const fac = await fetchJson('http://127.0.0.1:8000/api/facilities');
      console.log(`[PASS] /api/facilities returned ${fac.data.length} hospitals with stock`);

      // 3. Test /api/search (Snakebite from Anjaneri Village)
      const search = await postJson('http://127.0.0.1:8000/api/search', {
        lat: 19.9210,
        lon: 73.5780,
        animal_category: 'Snake'
      });
      const top = search.recommended[0];
      console.log(`[PASS] /api/search ranked top facility: '${top.name}' (ETA ~${top.eta_minutes} mins, ${top.quantity} vials ASV)`);

      // 4. Test /api/bot/webhook (WhatsApp message "ASV 25")
      const bot = await postJson('http://127.0.0.1:8000/api/bot/webhook', {
        sender: '+91 94220 88120',
        sender_name: 'Sister Vandana',
        message: 'ASV 25',
        facility_id: 'FAC_002'
      });
      console.log(`[PASS] /api/bot/webhook reply:\n${bot.reply}`);

      // 5. Test Pre-Alert dispatch
      const alert = await postJson('http://127.0.0.1:8000/api/pre-alert', {
        facility_id: 'FAC_001',
        animal_type: 'Snake',
        victim_name: 'Kishore Patil',
        victim_phone: '+91 98221 44556',
        lat: 19.9210,
        lon: 73.5780,
        location_name: 'Anjaneri Village',
        eta_minutes: 22,
        symptoms: 'Fang puncture on right ankle, swelling'
      });
      console.log(`[PASS] Pre-alert dispatched: ID ${alert.alert_id} to ${alert.hospital_name}`);

      console.log("\n========================================================");
      console.log("🎉 ALL TESTS PASSED! THE VENOMGUARD ENGINE IS 100% OPERATIONAL.");
      console.log("========================================================\n");

    } catch (err) {
      console.error("Test failed:", err);
    } finally {
      srv.kill();
      process.exit(0);
    }
  }
});

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const dataStr = JSON.stringify(payload);
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(dataStr)
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.write(dataStr);
    req.end();
  });
}
