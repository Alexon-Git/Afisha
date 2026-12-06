"""Record whether an event's start time was confirmed by its source/editor.

Revision ID: 0012_event_time_precision
Revises: 0011_organizer_name_unique
"""
from alembic import op
import sqlalchemy as sa

revision = '0012_event_time_precision'
down_revision = '0011_organizer_name_unique'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('events', sa.Column('time_specified', sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade():
    op.drop_column('events', 'time_specified')
