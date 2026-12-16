"""Add an optional phone / Telegram / MAX contact to placement requests.

Revision ID: 0016_placement_request_contact_phone
Revises: 0015_event_registration
"""
from alembic import op
import sqlalchemy as sa

revision = "0016_placement_request_contact_phone"
down_revision = "0015_event_registration"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("placement_requests") as batch:
        batch.add_column(sa.Column("contact_phone", sa.String(length=120), nullable=True))


def downgrade():
    with op.batch_alter_table("placement_requests") as batch:
        batch.drop_column("contact_phone")
