"""002_coach_verification

Revision ID: 002_coach_verification
Revises: 001_core_schema
Create Date: 2026-10-23 20:54:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '002_coach_verification'
down_revision: Union[str, Sequence[str], None] = '001_core_schema'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Coach Athlete Assignments table
    op.create_table(
        'coach_athlete_assignments',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('coach_id', sa.String(length=128), nullable=False),
        sa.Column('athlete_id', sa.String(length=128), nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='1', nullable=False),
        sa.Column('assigned_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['athlete_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['coach_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('coach_id', 'athlete_id', name='uq_coach_athlete')
    )
    with op.batch_alter_table('coach_athlete_assignments', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_coach_athlete_assignments_athlete_id'), ['athlete_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_coach_athlete_assignments_coach_id'), ['coach_id'], unique=False)

    # 2. Verification Audits table
    op.create_table(
        'verification_audits',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('session_id', sa.String(length=36), nullable=False),
        sa.Column('reviewer_id', sa.String(length=128), nullable=False),
        sa.Column('previous_status', sa.String(length=50), nullable=False),
        sa.Column('new_status', sa.String(length=50), nullable=False),
        sa.Column('decision_reason', sa.Text(), nullable=False),
        sa.Column('verified_score', sa.Float(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['reviewer_id'], ['users.id'], ),
        sa.ForeignKeyConstraint(['session_id'], ['assessment_sessions.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('verification_audits', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_verification_audits_id'), ['id'], unique=False)
        batch_op.create_index(batch_op.f('ix_verification_audits_reviewer_id'), ['reviewer_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_verification_audits_session_id'), ['session_id'], unique=False)


def downgrade() -> None:
    op.drop_table('verification_audits')
    op.drop_table('coach_athlete_assignments')
