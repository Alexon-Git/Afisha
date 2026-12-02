"""Prevent case-insensitive duplicate organizer names.

Revision ID: 0011_organizer_name_unique
Revises: 0010_placement_requests
"""

from alembic import op
from sqlalchemy import text

revision = "0011_organizer_name_unique"
down_revision = "0010_placement_requests"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    duplicate = connection.execute(text(
        "SELECT lower(name) FROM organizers GROUP BY lower(name) HAVING count(*) > 1 LIMIT 1"
    )).first()
    if duplicate:
        raise RuntimeError("Duplicate organizer names must be resolved before migration")
    op.create_index("uq_organizers_name_ci", "organizers", [text("lower(name)")], unique=True)


def downgrade() -> None:
    op.drop_index("uq_organizers_name_ci", table_name="organizers")
