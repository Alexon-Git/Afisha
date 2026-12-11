"""Simple test for event parsers."""
import asyncio
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.parsers.bizafisha import BizafishaParser
from app.parsers.wize import WizeParser


async def test_parsers():
    """Test both parsers."""
    print("Testing Bizafisha parser...")
    bizafisha = BizafishaParser()
    print(f"Source: {bizafisha.source_name} - {bizafisha.source_url}")

    try:
        events = await bizafisha.fetch_events()
        print(f"Found {len(events)} events from Bizafisha")
        if events:
            print(f"First event: {events[0].title}")
    except Exception as e:
        print(f"Error from Bizafisha: {e}")

    print("\nTesting Wize parser...")
    wize = WizeParser()
    print(f"Source: {wize.source_name} - {wize.source_url}")

    try:
        events = await wize.fetch_events()
        print(f"Found {len(events)} events from Wize")
        if events:
            print(f"First event: {events[0].title}")
    except Exception as e:
        print(f"Error from Wize: {e}")


if __name__ == "__main__":
    asyncio.run(test_parsers())
