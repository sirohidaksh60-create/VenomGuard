/**
 * VenomGuard (विषकवच) - Frontend Reactive Logic
 */

// Application State
let currentTab = 'victim';
let currentLanguage = 'en'; // 'en' or 'hi'
let currentAnimal = 'Snake';
let userCoords = { lat: 19.9210, lon: 73.5780, name: 'Anjaneri Village (Trimbak Highway)' };
let leafletMap = null;
let mapMarkers = [];
let allFacilities = [];
let liveAlerts = [];

// Language Dictionary for Panic Mode
const translations = {
  en: {
    verifiedNetwork: "Verified District Hospital Antivenom Network",
    headline: "Find Nearest Antivenom Right Now",
    subhead: "Do not waste critical minutes traveling to hospitals with zero stock. Verified live within seconds.",
    selectBite: "Step 1: Select Creature / Sting Type",
    pilotSim: "Simulate Victim Location:",
    rankedHospitals: "Ranked Facilities with Verified Stock",
    useGps: "Auto-Detect My GPS",
    faTitle: "Critical Do's & Don'ts While Travelling",
    faText: "DO: Keep victim calm, immobilize bitten limb with a splint/cloth. Rush to hospital immediately.<br>DO NOT: Cut the wound, suck venom, or tie tight tourniquets (causes limb necrosis!).",
    callHospital: "Call Hospital",
    preAlert: "Dispatch Pre-Alert",
    stockAvailable: "In Stock",
    vials: "vials",
    verifiedLive: "Live Verified",
    unverified: "Unverified (Call First)",
    stockout: "Stockout (0 Vials)"
  },
  hi: {
    verifiedNetwork: "सत्यापित जिला अस्पताल एंटीवेनम नेटवर्क",
    headline: "तुरंत नजदीकी एंटीवेनम (सर्पविष रोधी) खोजें",
    subhead: "बिना स्टॉक वाले अस्पतालों में जाकर कीमती समय बर्बाद न करें। कुछ ही सेकंड में लाइव सत्यापित।",
    selectBite: "चरण 1: जीव / दंश का प्रकार चुनें",
    pilotSim: "पीड़ित का स्थान चुनें:",
    rankedHospitals: "सत्यापित स्टॉक वाले अनुशंसित अस्पताल",
    useGps: "मेरा जीपीएस (GPS) खोजें",
    faTitle: "यात्रा के दौरान महत्वपूर्ण सावधानियां (डू एंड डोंट)",
    faText: "करें: पीड़ित को शांत रखें, डंक लगे अंग को लकड़ी/कपड़े से स्थिर करें। तुरंत अस्पताल पहुंचें।<br>न करें: घाव पर चीरा न लगाएं, मुंह से जहर न चूसें, न ही कसकर रस्सी बांधें (अंग सड़ सकता है!)।",
    callHospital: "अस्पताल को कॉल करें",
    preAlert: "पूर्व सूचना भेजें (Pre-Alert)",
    stockAvailable: "स्टॉक उपलब्ध",
    vials: "शीशियां (vials)",
    verifiedLive: "लाइव सत्यापित",
    unverified: "असत्यापित (पहले फोन करें)",
    stockout: "स्टॉक समाप्त (0 शीशियां)"
  }
};

// Initialize Application on DOM Ready
document.addEventListener("DOMContentLoaded", () => {
  initMap();
  triggerSearch();
  loadFacilitiesTable();
  loadERAlerts();

  // Poll ER alerts every 10 seconds for real-time feel
  setInterval(loadERAlerts, 10000);
});

// View Switcher
function switchTab(tabName) {
  currentTab = tabName;
  ['victim', 'bot', 'er', 'officials'].forEach(t => {
    const el = document.getElementById(`view-${t}`);
    const btn = document.getElementById(`tab-${t}`);
    if (el) el.classList.toggle('hidden', t !== tabName);
    if (btn) {
      if (t === tabName) {
        btn.className = "tab-btn px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white shadow";
      } else {
        btn.className = "tab-btn px-4 py-2 text-sm font-semibold rounded-lg text-slate-400 hover:text-white";
      }
    }
  });

  if (tabName === 'victim' && leafletMap) {
    setTimeout(() => leafletMap.invalidateSize(), 200);
  }
  if (tabName === 'officials') {
    loadOfficialsAnalytics();
  }
}

// Language Switcher
function toggleLanguage() {
  currentLanguage = (currentLanguage === 'en') ? 'hi' : 'en';
  document.getElementById('current-lang').innerText = (currentLanguage === 'en') ? 'English' : 'हिंदी';
  applyLanguage();
}

function applyLanguage() {
  const t = translations[currentLanguage];
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = val;
  };

  setTxt('txt-verified-network', t.verifiedNetwork);
  setTxt('txt-headline', t.headline);
  setTxt('txt-subhead', t.subhead);
  setTxt('txt-select-bite', t.selectBite);
  setTxt('txt-pilot-sim', t.pilotSim);
  setTxt('txt-ranked-hospitals', t.rankedHospitals);
  setTxt('btn-use-gps', t.useGps);
  setTxt('fa-box-title', t.faTitle);
  setTxt('fa-box-text', t.faText);

  // Re-render hospital cards with updated language
  triggerSearch();
}

// Select Creature Type
function selectAnimal(animalName) {
  currentAnimal = animalName;
  document.querySelectorAll('.animal-card').forEach(btn => {
    btn.classList.remove('active', 'border-red-500', 'bg-red-500/10');
    btn.classList.add('border-slate-800', 'bg-slate-800/60');
  });

  const activeBtn = document.getElementById(`btn-animal-${animalName.split('/')[0]}`);
  if (activeBtn) {
    activeBtn.classList.remove('border-slate-800', 'bg-slate-800/60');
    activeBtn.classList.add('active', 'border-red-500', 'bg-red-500/10');
  }

  triggerSearch();
}

// Set Location Presets
function setLocationPreset(lat, lon, name) {
  userCoords = { lat, lon, name };
  document.getElementById('current-location-text').innerHTML = `<i class="ph-bold ph-map-pin mr-1"></i> ${name}`;
  triggerSearch();
}

// Auto Detect GPS
function triggerLocateUser() {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        userCoords = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          name: "Your Exact GPS Position"
        };
        document.getElementById('current-location-text').innerHTML = `<i class="ph-bold ph-crosshair mr-1 text-emerald-400"></i> GPS Locked`;
        triggerSearch();
      },
      (err) => {
        alert("GPS not allowed or unavailable. Using pilot demo location (Anjaneri Village).");
      }
    );
  } else {
    alert("Geolocation is not supported by your browser.");
  }
}

// Initialize Leaflet Map
function initMap() {
  const mapContainer = document.getElementById('victim-map');
  if (!mapContainer) return;

  leafletMap = L.map('victim-map').setView([userCoords.lat, userCoords.lon], 11);

  // High contrast OpenStreetMap tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 18
  }).addTo(leafletMap);
}

// Perform Search against Backend
async function triggerSearch() {
  const container = document.getElementById('hospital-results-container');
  if (!container) return;

  try {
    const res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: userCoords.lat,
        lon: userCoords.lon,
        animal_category: currentAnimal
      })
    });
    const data = await res.json();

    if (data.status === 'success') {
      renderHospitalResults(data.recommended, data.antidote_info);
      updateMapMarkers(data.recommended);
    }
  } catch (err) {
    console.error("Search failed:", err);
    container.innerHTML = `<div class="p-4 bg-red-900/30 text-red-300 rounded-xl">Error scanning hospital grid. Please ensure backend server is running.</div>`;
  }
}

// Render Results Cards
function renderHospitalResults(hospitals, antidoteInfo) {
  const container = document.getElementById('hospital-results-container');
  const counter = document.getElementById('search-counter');
  const t = translations[currentLanguage];

  if (!hospitals || hospitals.length === 0) {
    container.innerHTML = `
      <div class="p-8 text-center text-slate-400 bg-slate-900 rounded-xl border border-slate-800">
        <i class="ph-bold ph-warning text-3xl mb-2 text-amber-500"></i>
        <p class="font-bold">No facilities found with stock for ${currentAnimal} nearby.</p>
        <p class="text-xs text-slate-500 mt-1">Please call District Civil Hospital directly on 108 or 112.</p>
      </div>
    `;
    counter.innerText = "0 Centers";
    return;
  }

  counter.innerText = `Found ${hospitals.length} Centers`;

  let html = '';
  hospitals.forEach((h, idx) => {
    const isRecommended = idx === 0 && h.has_stock;
    
    // Status badges
    let trustBadge = '';
    if (h.freshness_status === 'fresh') {
      trustBadge = `<span class="bg-emerald-500/20 text-emerald-400 text-[11px] px-2 py-0.5 rounded-full font-bold border border-emerald-500/30">🟢 ${h.freshness_label}</span>`;
    } else if (h.freshness_status === 'valid') {
      trustBadge = `<span class="bg-blue-500/20 text-blue-400 text-[11px] px-2 py-0.5 rounded-full font-bold border border-blue-500/30">🔵 ${h.freshness_label}</span>`;
    } else {
      trustBadge = `<span class="bg-amber-500/20 text-amber-400 text-[11px] px-2 py-0.5 rounded-full font-bold border border-amber-500/30">⚠️ ${t.unverified}</span>`;
    }

    // Stock badge
    let stockBadge = '';
    if (h.quantity >= 10) {
      stockBadge = `<div class="text-right"><div class="text-xl font-black text-emerald-400">${h.quantity} ${t.vials}</div><div class="text-[10px] text-emerald-300 font-semibold">${t.stockAvailable}</div></div>`;
    } else if (h.quantity > 0) {
      stockBadge = `<div class="text-right"><div class="text-xl font-black text-amber-400">${h.quantity} ${t.vials}</div><div class="text-[10px] text-amber-300 font-semibold">Low Stock</div></div>`;
    } else {
      stockBadge = `<div class="text-right"><div class="text-xl font-black text-red-400">0 ${t.vials}</div><div class="text-[10px] text-red-400 font-semibold">${t.stockout}</div></div>`;
    }

    html += `
      <div class="p-4 sm:p-5 rounded-2xl border transition ${
        isRecommended 
          ? 'bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border-emerald-500 shadow-xl shadow-emerald-950/40 relative' 
          : 'bg-slate-950 border-slate-800 hover:border-slate-700'
      }">
        ${isRecommended ? '<div class="absolute -top-3 left-4 bg-emerald-500 text-slate-950 text-[10px] uppercase font-black px-2.5 py-0.5 rounded-full shadow">⭐ Fastest Arrival with Stock</div>' : ''}
        
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2 mb-1">
              <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">${h.type}</span>
              ${trustBadge}
            </div>
            <h4 class="text-lg font-bold text-white">${h.name}</h4>
            <p class="text-xs text-slate-400 mt-0.5">${h.address}</p>
          </div>
          ${stockBadge}
        </div>

        <div class="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="flex items-center space-x-4">
            <span class="flex items-center text-slate-300 font-semibold">
              <i class="ph-bold ph-car mr-1 text-slate-400"></i>
              ~${h.road_km} km (Road)
            </span>
            <span class="flex items-center text-amber-400 font-bold">
              <i class="ph-bold ph-clock mr-1 text-amber-400"></i>
              ETA ~${h.eta_minutes} mins
            </span>
            ${h.icu_available ? '<span class="text-purple-400 font-semibold flex items-center"><i class="ph-bold ph-heartbeat mr-1"></i> ICU Ready</span>' : ''}
          </div>

          <div class="flex items-center space-x-2 w-full sm:w-auto">
            <a href="tel:${h.phone}" class="flex-1 sm:flex-none text-center bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3 py-2 rounded-xl border border-slate-700 flex items-center justify-center transition">
              <i class="ph-bold ph-phone-call mr-1.5 text-emerald-400"></i> ${t.callHospital}
            </a>
            ${h.has_stock ? `
              <button onclick="openPreAlertModal('${h.id}', '${h.name.replace(/'/g, "\\'")}', ${h.eta_minutes})" class="flex-1 sm:flex-none text-center bg-red-600 hover:bg-red-500 text-white font-bold px-4 py-2 rounded-xl shadow-lg shadow-red-600/30 flex items-center justify-center transition active:scale-95">
                <i class="ph-bold ph-paper-plane-tilt mr-1.5"></i> ${t.preAlert}
              </button>
            ` : `
              <span class="text-red-400 text-xs italic">Stockout: Route Diverted</span>
            `}
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

// Update Map Pins
function updateMapMarkers(hospitals) {
  if (!leafletMap) return;

  // Clear existing pins
  mapMarkers.forEach(m => leafletMap.removeLayer(m));
  mapMarkers = [];

  // Add Victim Location Marker (Red Pulsing Pin)
  const victimIcon = L.divIcon({
    className: 'custom-user-marker',
    html: `<div class="w-6 h-6 bg-red-600 border-2 border-white rounded-full flex items-center justify-center text-white text-xs font-bold shadow-lg pulse-emergency">🚨</div>`,
    iconSize: [24, 24]
  });

  const victimMarker = L.marker([userCoords.lat, userCoords.lon], { icon: victimIcon })
    .bindPopup(`<b>Victim Location:</b><br>${userCoords.name}`)
    .addTo(leafletMap);
  mapMarkers.push(victimMarker);

  // Add Hospital Pins
  const bounds = [[userCoords.lat, userCoords.lon]];

  hospitals.forEach(h => {
    bounds.push([h.lat, h.lon]);

    let color = h.quantity >= 10 ? '#10b981' : (h.quantity > 0 ? '#f59e0b' : '#ef4444');
    let hospitalIcon = L.divIcon({
      className: 'custom-hosp-marker',
      html: `<div style="background-color: ${color};" class="w-7 h-7 border-2 border-white rounded-full flex items-center justify-center text-white text-xs font-bold shadow-lg">🏥</div>`,
      iconSize: [28, 28]
    });

    const marker = L.marker([h.lat, h.lon], { icon: hospitalIcon })
      .bindPopup(`
        <div class="text-xs">
          <b>${h.name}</b><br>
          Stock: <b>${h.quantity} vials</b><br>
          ETA: ~${h.eta_minutes} mins (${h.road_km} km)<br>
          Phone: ${h.phone}
        </div>
      `)
      .addTo(leafletMap);
    mapMarkers.push(marker);
  });

  leafletMap.fitBounds(bounds, { padding: [40, 40] });
}

// Pre-Alert Modal Handlers
function openPreAlertModal(facilityId, facilityName, etaMinutes) {
  document.getElementById('modal-facility-id').value = facilityId;
  document.getElementById('modal-eta-minutes').value = etaMinutes;
  document.getElementById('modal-target-hospital').innerText = facilityName;
  document.getElementById('modal-display-eta').innerText = `~${etaMinutes} mins road arrival`;
  document.getElementById('pre-alert-modal').classList.remove('hidden');
}

function closePreAlertModal() {
  document.getElementById('pre-alert-modal').classList.add('hidden');
}

async function submitPreAlert(e) {
  e.preventDefault();

  const facilityId = document.getElementById('modal-facility-id').value;
  const eta = document.getElementById('modal-eta-minutes').value;
  const victimName = document.getElementById('modal-victim-name').value;
  const victimPhone = document.getElementById('modal-victim-phone').value;
  const symptoms = document.getElementById('modal-symptoms').value;

  try {
    const res = await fetch('/api/pre-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facility_id: facilityId,
        animal_type: currentAnimal,
        victim_name: victimName,
        victim_phone: victimPhone,
        lat: userCoords.lat,
        lon: userCoords.lon,
        location_name: userCoords.name,
        eta_minutes: parseInt(eta),
        symptoms: symptoms
      })
    });
    const data = await res.json();

    if (data.status === 'success') {
      closePreAlertModal();
      alert(`🚨 PRE-ALERT DISPATCHED TO ${data.hospital_name.toUpperCase()}!\n\nThe ER duty team has received your ETA (~${data.eta_minutes} mins). Antivenom vials are being prepared.`);
      loadERAlerts();
    }
  } catch (err) {
    alert("Failed to dispatch alert. Please call the emergency number directly.");
  }
}

// First Aid Modal Handlers
function openFirstAidModal() {
  document.getElementById('first-aid-modal').classList.remove('hidden');
}

function closeFirstAidModal() {
  document.getElementById('first-aid-modal').classList.add('hidden');
}

// =====================================
// WHATSAPP BOT SIMULATION LOGIC
// =====================================
async function sendSimulatedMessage(e) {
  if (e) e.preventDefault();
  const inputEl = document.getElementById('bot-input-text');
  const text = inputEl.value.trim();
  if (!text) return;

  inputEl.value = '';
  appendChatMessage(text, 'sent');

  try {
    const res = await fetch('/api/bot/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: '+91 94220 88120',
        sender_name: 'Sister Vandana (ER Staff)',
        message: text,
        facility_id: 'FAC_002' // Igatpuri SDH
      })
    });
    const data = await res.json();

    setTimeout(() => {
      appendChatMessage(data.reply.replace(/\n/g, '<br>'), 'received');
      // Refresh search and facilities table
      triggerSearch();
      loadFacilitiesTable();
    }, 600);

  } catch (err) {
    appendChatMessage("Network error contacting VenomGuard webhook.", 'received');
  }
}

function testQuickMessage(text) {
  document.getElementById('bot-input-text').value = text;
  sendSimulatedMessage();
}

function appendChatMessage(message, type) {
  const container = document.getElementById('chat-messages');
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const bubble = document.createElement('div');
  bubble.className = `flex ${type === 'sent' ? 'justify-end' : 'justify-start'}`;

  bubble.innerHTML = `
    <div class="${type === 'sent' ? 'chat-bubble-sent' : 'chat-bubble-received'} p-3 max-w-[85%] text-slate-900 leading-snug">
      <div>${message}</div>
      <div class="text-[9px] text-slate-400 text-right mt-1">${time} ${type === 'sent' ? '✓✓' : ''}</div>
    </div>
  `;

  container.appendChild(bubble);
  container.scrollTop = container.scrollHeight;
}

// =====================================
// HOSPITAL ER LIVE RADAR LOGIC
// =====================================
async function loadERAlerts() {
  try {
    const res = await fetch('/api/alerts');
    const data = await res.json();
    if (data.status === 'success') {
      liveAlerts = data.data;
      renderERAlerts();
      const badge = document.getElementById('er-badge');
      if (badge) badge.innerText = liveAlerts.filter(a => a.status === 'en_route').length;
    }
  } catch (err) {
    console.error("Failed to load ER alerts:", err);
  }
}

function filterERAlerts() {
  renderERAlerts();
}

function renderERAlerts() {
  const container = document.getElementById('er-alerts-list');
  const filter = document.getElementById('er-facility-filter') ? document.getElementById('er-facility-filter').value : 'ALL';
  if (!container) return;

  const filtered = filter === 'ALL' ? liveAlerts : liveAlerts.filter(a => a.facility_id === filter);

  if (!filtered || filtered.length === 0) {
    container.innerHTML = `
      <div class="p-8 text-center bg-slate-950 rounded-2xl border border-slate-800 text-slate-400">
        <i class="ph-bold ph-bell-slash text-3xl mb-2 text-slate-600"></i>
        <p class="font-bold">No incoming envenomation pre-alerts right now.</p>
        <p class="text-xs text-slate-500 mt-1">Ward is on standby.</p>
      </div>
    `;
    return;
  }

  let html = '';
  filtered.forEach(alert => {
    const isEnRoute = alert.status === 'en_route';

    html += `
      <div class="p-5 rounded-2xl border ${isEnRoute ? 'bg-gradient-to-r from-red-950/60 via-slate-950 to-slate-950 border-red-500' : 'bg-slate-950 border-slate-800'} shadow-xl">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center space-x-3">
            <div class="w-12 h-12 rounded-xl ${isEnRoute ? 'bg-red-600 text-white animate-pulse' : 'bg-slate-800 text-slate-300'} flex items-center justify-center text-2xl font-bold">
              ${alert.animal_type === 'Snake' ? '🐍' : (alert.animal_type === 'Scorpion' ? '🦂' : '🕷️')}
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <span class="text-xs font-bold uppercase tracking-wider text-red-400">${alert.animal_type} Envenomation</span>
                <span class="text-xs text-slate-400">• Dispatched ${new Date(alert.alert_timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
              </div>
              <h3 class="text-lg font-bold text-white">${alert.victim_name} (${alert.victim_location_name})</h3>
              <p class="text-xs text-slate-300 mt-0.5">📞 Contact: ${alert.victim_phone} | Destination: <strong>${alert.hospital_name}</strong></p>
            </div>
          </div>

          <div class="flex flex-col items-end">
            <div class="text-xs text-slate-400">Estimated Transit ETA:</div>
            <div class="text-2xl font-black text-amber-400">~${alert.estimated_eta_minutes} Minutes</div>
            <span class="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${isEnRoute ? 'bg-red-500/20 text-red-400 border border-red-500/40' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'} mt-1">
              ${alert.status === 'en_route' ? '🚨 Patient En-Route' : '✅ Team Prepped'}
            </span>
          </div>
        </div>

        <div class="mt-4 pt-3 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div class="bg-slate-900/80 p-3 rounded-xl border border-slate-800 text-slate-300">
            <strong class="text-slate-400 block mb-1">Reported Symptoms & History:</strong>
            ${alert.symptoms}
          </div>

          <div class="bg-slate-900/80 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
            <div>
              <strong class="text-slate-400 block mb-1">ER Action Checklist:</strong>
              <span class="text-emerald-400 font-semibold">10 ASV Vials defrosting • Saline IV primed</span>
            </div>
            <div>
              ${isEnRoute ? `
                <button onclick="acknowledgeAlert('${alert.id}', 'ready')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg transition text-xs shadow">
                  Acknowledge & Confirm Ready
                </button>
              ` : `
                <span class="text-emerald-400 text-xs font-bold">Confirmed Ready ✓</span>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

async function acknowledgeAlert(alertId, action) {
  try {
    const res = await fetch(`/api/alerts/${alertId}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    const data = await res.json();
    if (data.status === 'success') {
      loadERAlerts();
    }
  } catch (err) {
    console.error("Ack failed:", err);
  }
}

// =====================================
// OFFICIALS HEALTH COMMAND CENTER
// =====================================
async function loadOfficialsAnalytics() {
  try {
    const res = await fetch('/api/analytics');
    const data = await res.json();
    if (data.status === 'success') {
      const stats = data.data;
      document.getElementById('stat-total-fac').innerText = stats.total_facilities;
      document.getElementById('stat-total-asv').innerText = `${stats.total_asv_vials} Vials`;
      document.getElementById('stat-stockouts').innerText = `${stats.stockout_count} Center`;
      document.getElementById('stat-alerts-count').innerText = `${stats.total_emergency_alerts} Today`;
    }
  } catch (err) {
    console.error("Analytics fetch failed:", err);
  }

  loadFacilitiesTable();
}

async function loadFacilitiesTable() {
  const tbody = document.getElementById('facilities-table-body');
  if (!tbody) return;

  try {
    const res = await fetch('/api/facilities');
    const data = await res.json();
    if (data.status === 'success') {
      allFacilities = data.data;

      let html = '';
      allFacilities.forEach(f => {
        const asv = f.stock && f.stock['ASV_POLY'] ? f.stock['ASV_POLY'].quantity : 0;
        const sav = f.stock && f.stock['SAV_SCORP'] ? f.stock['SAV_SCORP'].quantity : 0;
        const asvData = f.stock && f.stock['ASV_POLY'] ? f.stock['ASV_POLY'] : null;

        let trustLabel = 'Unknown';
        let trustClass = 'text-slate-400';
        if (asvData) {
          if (asvData.freshness_status === 'fresh') {
            trustLabel = '🟢 Live Fresh (<6h)';
            trustClass = 'text-emerald-400';
          } else if (asvData.freshness_status === 'valid') {
            trustLabel = '🔵 Verified Today';
            trustClass = 'text-blue-400';
          } else if (asvData.freshness_status === 'unverified') {
            trustLabel = '🟠 Unverified (>24h)';
            trustClass = 'text-amber-400';
          } else {
            trustLabel = '🔴 Stale (>72h)';
            trustClass = 'text-red-400';
          }
        }

        html += `
          <tr class="hover:bg-slate-900/50">
            <td class="py-2.5 px-3 font-semibold text-white">${f.name}</td>
            <td class="py-2.5 px-2 text-slate-400">${f.type}</td>
            <td class="py-2.5 px-2 font-bold ${asv === 0 ? 'text-red-400' : (asv < 5 ? 'text-amber-400' : 'text-emerald-400')}">${asv} vials</td>
            <td class="py-2.5 px-2 text-slate-300">${sav} vials</td>
            <td class="py-2.5 px-2 text-slate-400">${asvData ? asvData.freshness_label : 'Never'}</td>
            <td class="py-2.5 px-2 font-semibold ${trustClass}">${trustLabel}</td>
            <td class="py-2.5 px-2 text-right">
              <button onclick="promptQuickStockUpdate('${f.id}', '${f.name}')" class="text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded border border-slate-700">
                Update
              </button>
            </td>
          </tr>
        `;
      });

      tbody.innerHTML = html;
    }
  } catch (err) {
    console.error("Failed to load facilities table:", err);
  }
}

function promptQuickStockUpdate(facId, facName) {
  const newQty = prompt(`Enter new ASV stock for ${facName}:`, "10");
  if (newQty !== null && !isNaN(parseInt(newQty))) {
    fetch('/api/bot/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: '+91 98221 00000',
        sender_name: 'District Health Officer',
        message: `ASV ${parseInt(newQty)}`,
        facility_id: facId
      })
    }).then(() => {
      loadFacilitiesTable();
      loadOfficialsAnalytics();
      triggerSearch();
    });
  }
}
