from bs4 import BeautifulSoup

from app.parsers.event_facts import event_json_ld, event_date_label, visible_ruble_price


def test_public_event_facts_show_date_and_visible_ruble_price():
    soup = BeautifulSoup('''<script type="application/ld+json">
    {"@type":"Event","startDate":"2026-12-16T10:00:00Z",
     "offers":{"price":2490000,"priceCurrency":"RUB"}}
    </script><p>24 900 ₽</p>''', 'html.parser')
    assert event_date_label(event_json_ld(soup)) == '16.12.2026 10:00'
    assert visible_ruble_price(soup) == 24900
