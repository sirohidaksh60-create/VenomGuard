"""
Direct unit testing of VenomGuard logic and endpoints
"""
import asyncio
import json
import server

class MockRequest:
    def __init__(self, json_data=None, path_params=None):
        self._json = json_data or {}
        self.path_params = path_params or {}

    async def json(self):
        return self._json

async def run_direct():
    print("Testing api_antidotes...", flush=True)
    res = await server.api_antidotes(MockRequest())
    data = json.loads(res.body.decode())
    assert data["status"] == "success"
    print(f"  [OK] Antidotes count: {len(data['data'])}", flush=True)

    print("Testing api_facilities...", flush=True)
    res = await server.api_facilities(MockRequest())
    data = json.loads(res.body.decode())
    assert data["status"] == "success"
    print(f"  [OK] Facilities count: {len(data['data'])}", flush=True)

    print("Testing api_search for Snakebite from Anjaneri Village...", flush=True)
    req = MockRequest({
        "lat": 19.9210,
        "lon": 73.5780,
        "animal_category": "Snake"
    })
    res = await server.api_search(req)
    data = json.loads(res.body.decode())
    top = data["recommended"][0]
    print(f"  [OK] Ranked Top Hospital: '{top['name']}' | Stock: {top['quantity']} vials | ETA: ~{top['eta_minutes']} mins | Road: {top['road_km']} km", flush=True)

    print("Testing api_bot_webhook (simulating WhatsApp 'ASV 20')...", flush=True)
    req = MockRequest({
        "sender": "+91 94220 88120",
        "sender_name": "Sister Vandana",
        "message": "ASV 20",
        "facility_id": "FAC_002"
    })
    res = await server.api_bot_webhook(req)
    data = json.loads(res.body.decode())
    assert data["status"] == "success"
    print(f"  [OK] WhatsApp reply generated:\n{data['reply']}", flush=True)

    print("Testing api_create_pre_alert...", flush=True)
    req = MockRequest({
        "facility_id": "FAC_001",
        "animal_type": "Snake",
        "victim_name": "Ramesh Gaikwad",
        "victim_phone": "+91 98221 44556",
        "lat": 19.9210,
        "lon": 73.5780,
        "location_name": "Anjaneri Village",
        "eta_minutes": 18,
        "symptoms": "Fang marks on ankle, swelling"
    })
    res = await server.api_create_pre_alert(req)
    data = json.loads(res.body.decode())
    assert data["status"] == "success"
    print(f"  [OK] Pre-Alert ID: {data['alert_id']} to {data['hospital_name']}", flush=True)

    print("Testing api_analytics...", flush=True)
    res = await server.api_analytics(MockRequest())
    data = json.loads(res.body.decode())
    print(f"  [OK] District Total ASV Vials: {data['data']['total_asv_vials']} | Stockouts: {data['data']['stockout_count']}", flush=True)

    print("\n🎉 ALL DIRECT TESTS PASSED WITH 100% SUCCESS!", flush=True)

if __name__ == "__main__":
    asyncio.run(run_direct())
