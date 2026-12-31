"""003_video_upload_and_storage

Revision ID: 003_video_upload_and_storage
Revises: 002_coach_verification
Create Date: 2026-10-25 19:22:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '003_video_upload_and_storage'
down_revision: Union[str, Sequence[str], None] = '002_coach_verification'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    existing_cols = {col['name'] for col in insp.get_columns('assessment_sessions')}
    existing_indexes = {idx['name'] for idx in insp.get_indexes('assessment_sessions')}

    with op.batch_alter_table('assessment_sessions', schema=None) as batch_op:
        if 'video_storage_path' not in existing_cols:
            batch_op.add_column(sa.Column('video_storage_path', sa.String(length=512), nullable=True))
        if 'video_file_size' not in existing_cols:
            batch_op.add_column(sa.Column('video_file_size', sa.Integer(), nullable=True))
        if 'video_mime_type' not in existing_cols:
            batch_op.add_column(sa.Column('video_mime_type', sa.String(length=100), nullable=True))
        if 'video_checksum' not in existing_cols:
            batch_op.add_column(sa.Column('video_checksum', sa.String(length=64), nullable=True))
        if 'video_uploaded_at' not in existing_cols:
            batch_op.add_column(sa.Column('video_uploaded_at', sa.DateTime(timezone=True), nullable=True))
        if 'video_upload_status' not in existing_cols:
            batch_op.add_column(sa.Column('video_upload_status', sa.String(length=50), server_default='none', nullable=False))
        if 'ix_assessment_sessions_video_checksum' not in existing_indexes:
            batch_op.create_index(batch_op.f('ix_assessment_sessions_video_checksum'), ['video_checksum'], unique=False)
        if 'ix_assessment_sessions_video_upload_status' not in existing_indexes:
            batch_op.create_index(batch_op.f('ix_assessment_sessions_video_upload_status'), ['video_upload_status'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('assessment_sessions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_assessment_sessions_video_upload_status'))
        batch_op.drop_index(batch_op.f('ix_assessment_sessions_video_checksum'))
        batch_op.drop_column('video_upload_status')
        batch_op.drop_column('video_uploaded_at')
        batch_op.drop_column('video_checksum')
        batch_op.drop_column('video_mime_type')
        batch_op.drop_column('video_file_size')
        batch_op.drop_column('video_storage_path')
