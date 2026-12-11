"""Add category links and optional verified event details.

Revision ID: 0013_event_discovery
Revises: 0012_event_time_precision
"""
from alembic import op
import sqlalchemy as sa

revision = '0013_event_discovery'
down_revision = '0012_event_time_precision'
branch_labels = None
depends_on = None

RUBRICS = (
    ('forums', 'Форумы'),
    ('conferences', 'Конференции'),
    ('business-breakfasts', 'Бизнес-завтраки'),
    ('networking', 'Нетворкинг'),
    ('business-meetings', 'Деловые встречи'),
    ('master-classes', 'Мастер-классы и тренинги'),
    ('exhibitions', 'Выставки и отраслевые события'),
    ('business-clubs', 'Бизнес-клубы и сообщества'),
    ('presentations', 'Презентации и открытия'),
)

def upgrade():
    op.create_table('event_categories',
        sa.Column('event_id', sa.Integer(), sa.ForeignKey('events.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('category_id', sa.Integer(), sa.ForeignKey('categories.id', ondelete='CASCADE'), primary_key=True))
    op.create_index('ix_event_categories_category_id', 'event_categories', ['category_id'])
    connection = op.get_bind()
    connection.execute(sa.text('INSERT INTO event_categories (event_id, category_id) SELECT id, category_id FROM events WHERE category_id IS NOT NULL'))
    for name in ('audience', 'benefit', 'participants_qualifier', 'experts', 'price_terms', 'venue_name'):
        op.add_column('events', sa.Column(name, sa.Text(), nullable=True))
    op.add_column('events', sa.Column('participants_expected', sa.Integer(), nullable=True))
    categories = sa.table('categories', sa.column('name', sa.String), sa.column('slug', sa.String), sa.column('is_active', sa.Boolean))
    if connection.dialect.name == 'postgresql':
        connection.execute(sa.text("SELECT setval(pg_get_serial_sequence('categories', 'id'), COALESCE((SELECT MAX(id) FROM categories), 0) + 1, false)"))
    for slug, name in RUBRICS:
        existing = connection.execute(sa.text('SELECT id FROM categories WHERE slug=:slug OR name=:name'), {'slug': slug, 'name': name}).first()
        if existing is None:
            connection.execute(categories.insert().values(name=name, slug=slug, is_active=True))

def downgrade():
    for name in ('participants_expected', 'venue_name', 'price_terms', 'experts', 'participants_qualifier', 'benefit', 'audience'):
        op.drop_column('events', name)
    op.drop_index('ix_event_categories_category_id', 'event_categories')
    op.drop_table('event_categories')
