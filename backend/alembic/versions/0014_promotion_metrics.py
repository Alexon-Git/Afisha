"""Editable promotions, public settings and aggregate first-party counters.

Revision ID: 0014_promotion_metrics
Revises: 0013_event_discovery
"""
from alembic import op
import sqlalchemy as sa

revision = '0014_promotion_metrics'
down_revision = '0013_event_discovery'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('site_config',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('telegram_url', sa.String(300), nullable=True),
        sa.Column('utm_source', sa.String(80), nullable=False, server_default='business-afisha'))
    op.create_table('promotions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('event_id', sa.Integer(), sa.ForeignKey('events.id', ondelete='SET NULL'), nullable=True),
        sa.Column('external_url', sa.Text(), nullable=True),
        sa.Column('image_url', sa.String(500), nullable=True),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('cta', sa.String(80), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('is_ad', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('label', sa.String(100), nullable=True),
        sa.Column('erid', sa.String(100), nullable=True),
        sa.CheckConstraint("(event_id IS NOT NULL AND external_url IS NULL) OR (event_id IS NULL AND external_url IS NOT NULL)", name='ck_promotion_destination'),
        sa.CheckConstraint('starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at', name='ck_promotion_period'))
    op.create_index('ix_promotions_active_period', 'promotions', ['is_active', 'starts_at', 'ends_at'])
    op.create_table('engagement_counts',
        sa.Column('target_type', sa.String(16), primary_key=True),
        sa.Column('target_id', sa.Integer(), primary_key=True),
        sa.Column('day', sa.Date(), primary_key=True),
        sa.Column('kind', sa.String(8), primary_key=True),
        sa.Column('count', sa.Integer(), nullable=False, server_default='0'),
        sa.CheckConstraint("target_type IN ('event','promotion') AND kind IN ('view','click') AND count >= 0", name='ck_engagement_counts_shape'))


def downgrade():
    op.drop_table('engagement_counts')
    op.drop_index('ix_promotions_active_period', 'promotions')
    op.drop_table('promotions')
    op.drop_table('site_config')
