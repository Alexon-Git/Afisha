#!/usr/bin/env python3
"""Seed demo data for partner showcase."""
import sys
from datetime import datetime, timedelta
from app.database import SessionLocal
from app.models import Event, Category, User, Organizer
from app.schemas import EventCreate
from app.services.event_service import EventService
from sqlalchemy import func

# Demo categories
DEMO_CATEGORIES = [
    {"name": "business_meetings", "slug": "business_meetings", "description": "Business meetings"},
    {"name": "conferences", "slug": "conferences", "description": "Conferences"},
    {"name": "workshops", "slug": "workshops", "description": "Workshops"},
    {"name": "networking", "slug": "networking", "description": "Networking events"},
]

# Demo organizers
DEMO_ORGANIZERS = [
    {
        "name": "Новосибирский бизнес-клуб",
        "description": "Ведущий клуб для предпринимателей и руководителей",
        "website_url": "https://business-club.local",
        "public_contact": "info@business-club.local"
    },
    {
        "name": "Мой Бизнес",
        "description": "Комьюнити для развития предпринимательства",
        "website_url": "https://my-business.local",
        "public_contact": "hello@my-business.local"
    },
]

# Demo events (30 events over next 30 days)
DEMO_EVENTS = []
base_date = datetime.utcnow()

for i in range(30):
    event_date = base_date + timedelta(days=i)
    organizer_idx = i % len(DEMO_ORGANIZERS)
    category_idx = i % len(DEMO_CATEGORIES)

    DEMO_EVENTS.append({
        "title": f"Деловая встреча #{i+1}: Тренды и возможности",
        "description": f"Встреча №{i+1} для обсуждения тенденций на рынке, нетворкинга и поиска партнёров.\n\n"
                      f"Программа:\n"
                      f"- Приветствие и регистрация (10 мин)\n"
                      f"- Основной доклад (30 мин)\n"
                      f"- Дискуссия и Q&A (20 мин)\n"
                      f"- Нетворкинг (15 мин)\n\n"
                      f"Целевая аудитория: руководители, предприниматели, маркетологи, инвесторы.",
        "datetime": event_date.isoformat() + "Z",
        "location": f"Новосибирск, ул. Демонстрирующая, дом {10 + (i % 100)}",
        "category_id": category_idx + 1,
        "organizer_id": organizer_idx + 1,
        "price": 0,
        "event_url": f"https://afisha-demo.local/event/{i+1}",
        "source": "manual",
    })


def seed_database():
    """Seed database with demo data."""
    db = SessionLocal()
    try:
        # Check if already seeded
        if db.query(func.count(Event.id)).scalar() > 0:
            print("Database already contains events, skipping seed.")
            return

        # Create demo categories
        categories = []
        for cat_data in DEMO_CATEGORIES:
            cat = Category(**cat_data)
            db.add(cat)
            categories.append(cat)
        db.commit()
        print(f"✓ Created {len(categories)} demo categories")

        # Create demo organizers
        organizers = []
        for org_data in DEMO_ORGANIZERS:
            org = Organizer(**org_data)
            db.add(org)
            organizers.append(org)
        db.commit()
        print(f"✓ Created {len(organizers)} demo organizers")

        # Create demo events
        event_service = EventService(db)
        created_count = 0
        for event_data in DEMO_EVENTS:
            event = Event(
                title=event_data["title"],
                description=event_data["description"],
                datetime=datetime.fromisoformat(event_data["datetime"].replace('Z', '+00:00')),
                location=event_data["location"],
                category_id=event_data["category_id"],
                organizer_id=event_data["organizer_id"],
                price=event_data["price"],
                event_url=event_data["event_url"],
                source=event_data["source"],
                publication_status="published",
                event_status="scheduled",
                verified_at=datetime.utcnow(),
            )
            db.add(event)
            created_count += 1

            if created_count % 10 == 0:
                db.commit()

        db.commit()
        print(f"✓ Created {created_count} demo events")
        print("✓ Database seeded successfully!")

    except Exception as e:
        db.rollback()
        print(f"✗ Error seeding database: {e}", file=sys.stderr)
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
