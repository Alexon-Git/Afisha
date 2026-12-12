"""Registration link/action and import snapshot for safe re-import.

Revision ID: 0015_event_registration
Revises: 0014_promotion_metrics
"""
from alembic import op
import sqlalchemy as sa

revision = '0015_event_registration'
down_revision = '0014_promotion_metrics'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('events') as batch:
        batch.add_column(sa.Column('registration_url', sa.String(length=2048), nullable=True))
        batch.add_column(sa.Column('registration_action', sa.String(length=16), nullable=True))
        batch.add_column(sa.Column('import_snapshot', sa.Text(), nullable=True))


def downgrade():
    with op.batch_alter_table('events') as batch:
        batch.drop_column('import_snapshot')
        batch.drop_column('registration_action')
        batch.drop_column('registration_url')
