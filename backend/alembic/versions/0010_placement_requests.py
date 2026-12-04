"""Add the small manual placement-request inbox."""
from alembic import op
import sqlalchemy as sa

revision = "0010_placement_requests"
down_revision = "0009_articles"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "placement_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("request_type", sa.String(20), nullable=False),
        sa.Column("contact_name", sa.String(120), nullable=False),
        sa.Column("contact_email", sa.String(254), nullable=False),
        sa.Column("organization", sa.String(160), nullable=True),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("consent", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="new"),
        sa.Column("source_key", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("request_type IN ('event','advertising','partnership')", name="ck_placement_requests_type"),
        sa.CheckConstraint("status IN ('new','reviewed','rejected')", name="ck_placement_requests_status"),
        sa.CheckConstraint("consent", name="ck_placement_requests_consent"),
    )
    op.create_index("ix_placement_requests_status_created", "placement_requests", ["status", "created_at"])
    op.create_index("ix_placement_requests_source_created", "placement_requests", ["source_key", "created_at"])


def downgrade():
    # DESTRUCTIVE: removes submitted requests. Back up this table first.
    op.drop_index("ix_placement_requests_source_created", table_name="placement_requests")
    op.drop_index("ix_placement_requests_status_created", table_name="placement_requests")
    op.drop_table("placement_requests")
