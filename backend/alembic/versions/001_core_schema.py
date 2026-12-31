"""001_core_schema

Revision ID: 001_core_schema
Revises: None
Create Date: 2026-10-23 20:53:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '001_core_schema'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Users table
    op.create_table(
        'users',
        sa.Column('id', sa.String(length=128), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=True),
        sa.Column('full_name', sa.String(length=150), nullable=True),
        sa.Column('gender', sa.String(length=20), server_default='male', nullable=True),
        sa.Column('age', sa.Integer(), nullable=True),
        sa.Column('primary_sport', sa.String(length=100), server_default='Cricket', nullable=True),
        sa.Column('height_cm', sa.Float(), nullable=True),
        sa.Column('weight_kg', sa.Float(), nullable=True),
        sa.Column('role', sa.String(length=50), server_default='athlete', nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_users_id'), ['id'], unique=False)
        batch_op.create_index(batch_op.f('ix_users_email'), ['email'], unique=True)

    # 2. Test definitions table
    op.create_table(
        'test_definitions',
        sa.Column('id', sa.String(length=100), nullable=False),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('short_description', sa.Text(), nullable=True),
        sa.Column('why_it_matters', sa.Text(), nullable=True),
        sa.Column('instructions', sa.Text(), nullable=True),
        sa.Column('fixed_duration', sa.Integer(), nullable=True),
        sa.Column('detection_method', sa.String(length=100), nullable=True),
        sa.Column('implementation_status', sa.String(length=100), nullable=True),
        sa.Column('benchmark_unit', sa.String(length=50), nullable=True),
        sa.Column('benchmark_direction', sa.String(length=50), nullable=True),
        sa.Column('benchmark_rules', sa.JSON(), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default='1', nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('test_definitions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_test_definitions_id'), ['id'], unique=False)
        batch_op.create_index(batch_op.f('ix_test_definitions_category'), ['category'], unique=False)

    # 3. Assessment sessions table
    op.create_table(
        'assessment_sessions',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=128), nullable=False),
        sa.Column('test_id', sa.String(length=100), nullable=False),
        sa.Column('client_session_id', sa.Integer(), nullable=True),
        sa.Column('raw_score', sa.Float(), nullable=False),
        sa.Column('rep_count', sa.Integer(), server_default='0', nullable=True),
        sa.Column('valid_reps', sa.Integer(), server_default='0', nullable=True),
        sa.Column('invalid_reps', sa.Integer(), server_default='0', nullable=True),
        sa.Column('duration_seconds', sa.Float(), server_default='0.0', nullable=True),
        sa.Column('feedback', sa.Text(), nullable=True),
        sa.Column('client_metadata', sa.JSON(), nullable=True),
        sa.Column('telemetry_history', sa.JSON(), nullable=True),
        sa.Column('video_uri', sa.String(length=512), nullable=True),
        sa.Column('verification_status', sa.String(length=50), server_default='client_reported', nullable=False),
        sa.Column('client_timestamp', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['test_id'], ['test_definitions.id'], ),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'client_session_id', name='uq_user_client_session')
    )
    with op.batch_alter_table('assessment_sessions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_assessment_sessions_id'), ['id'], unique=False)
        batch_op.create_index(batch_op.f('ix_assessment_sessions_user_id'), ['user_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_assessment_sessions_test_id'), ['test_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_assessment_sessions_client_session_id'), ['client_session_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_assessment_sessions_verification_status'), ['verification_status'], unique=False)


def downgrade() -> None:
    op.drop_table('assessment_sessions')
    op.drop_table('test_definitions')
    op.drop_table('users')
