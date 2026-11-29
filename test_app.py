"""
Async test using httpx ASGITransport
"""
import asyncio
import httpx
from server import app

async def run_tests():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Antidotes
        res = await client.get("/api/antidotes")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "success"
        print(f"✓ Antidotes API: {len(data['data'])} categories available")

        # 2. Facilities
        res = await client.get("/api/facilities")
        assert res.status_code == 200
        data = res.json()
        print(f"✓ Facilities API: {len(data['data'])} facilities loaded")

        # 3. Emergency Search
        res = await client.post("/api/search", json={
            "lat": 19.9210,
            "lon": 73.5780,
            "animal_category": "Snake"
        })
        assert res.status_code == 200
        data = res.json()
        top = data["recommended"][0]
        print(f"✓ Emergency Search: Nearest verified hospital is '{top['name']}' with {top['quantity']} vials (ETA: ~{top['eta_minutes']}m)")

        # 4. WhatsApp Webhook simulation
        res = await client.post("/api/bot/webhook", json={
            "sender": "+91 94220 88120",
            "sender_name": "Sister Vandana",
            "message": "ASV 15",
            "facility_id": "FAC_002"
        })
        assert res.status_code == 200
        data = res.json()
        print("✓ WhatsApp Bot Webhook Response:\n" + data["reply"])

        # 5. Pre-Alert Dispatch
        res = await client.post("/api/pre-alert", json={
            "facility_id": "FAC_001",
            "animal_type": "Snake",
            "victim_name": "Kishore Patil",
            "victim_phone": "+91 99887 66554",
            "lat": 19.9210,
            "lon": 73.5780,
            "location_name": "Anjaneri Village",
            "eta_minutes": 22,
            "symptoms": "Fang puncture, swelling."
        })
        assert res.status_code == 200
        data = res.json()
        print(f"✓ Pre-Alert Dispatched: {data['alert_id']} -> {data['hospital_name']}")

        # 6. Analytics
        res = await client.get("/api/analytics")
        assert res.status_code == 200
        data = res.json()
        print(f"✓ Analytics: Total ASV Vials: {data['data']['total_asv_vials']}, Stockouts: {data['data']['stockout_count']}")

    print("\n🎉 ALL 6 INTEGRATION TESTS PASSED 100%!")

if __name__ == "__main__":
    asyncio.run(run_tests())
