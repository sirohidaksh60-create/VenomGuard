import sys
import traceback

try:
    import server
    print("1. Server imported")
    import asyncio

    async def main():
        print("2. Calling api_antidotes")
        class Req:
            async def json(self): return {}
        res = await server.api_antidotes(Req())
        print("3. Response received:", res.status_code, res.body[:50])

    asyncio.run(main())
    print("4. Done")
except Exception as e:
    traceback.print_exc()
