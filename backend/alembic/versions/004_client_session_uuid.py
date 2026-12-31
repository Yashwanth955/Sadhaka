"""change client_session_id to string uuid

Revision ID: 004_client_session_uuid
Revises: 003_video_upload_and_storage
Create Date: 2026-10-26

"""
from alembic import op
import sqlalchemy as sa

revision = '004_client_session_uuid'
down_revision = '003_video_upload_and_storage'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('assessment_sessions', schema=None) as batch_op:
        batch_op.alter_column(
            'client_session_id',
            existing_type=sa.Integer(),
            type_=sa.String(length=64),
            existing_nullable=True
        )


def downgrade() -> None:
    with op.batch_alter_table('assessment_sessions', schema=None) as batch_op:
        batch_op.alter_column(
            'client_session_id',
            existing_type=sa.String(length=64),
            type_=sa.Integer(),
            existing_nullable=True
        )
