"""create coach_feedbacks table (idempotent)

Revision ID: 005_coach_feedback
Revises: 004_client_session_uuid
Create Date: 2026-10-27

"""
from alembic import op
import sqlalchemy as sa

revision = '005_coach_feedback'
down_revision = '004_client_session_uuid'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if 'coach_feedbacks' not in existing_tables:
        op.create_table(
            'coach_feedbacks',
            sa.Column('id', sa.String(length=36), primary_key=True),
            sa.Column('athlete_id', sa.String(length=128), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('coach_id', sa.String(length=128), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('session_id', sa.String(length=36), sa.ForeignKey('assessment_sessions.id', ondelete='SET NULL'), nullable=True),
            sa.Column('test_id', sa.String(length=100), nullable=True),
            sa.Column('evaluation_date', sa.DateTime(timezone=True), nullable=False),
            sa.Column('strengths', sa.Text(), nullable=True),
            sa.Column('improvements', sa.Text(), nullable=True),
            sa.Column('actionable_advice', sa.Text(), nullable=False),
            sa.Column('follow_up_date', sa.DateTime(timezone=True), nullable=True),
            sa.Column('status', sa.String(length=50), server_default='published', nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        )

    existing_indexes = {idx['name'] for idx in inspector.get_indexes('coach_feedbacks')}
    if 'ix_coach_feedbacks_athlete_id' not in existing_indexes:
        op.create_index('ix_coach_feedbacks_athlete_id', 'coach_feedbacks', ['athlete_id'])
    if 'ix_coach_feedbacks_coach_id' not in existing_indexes:
        op.create_index('ix_coach_feedbacks_coach_id', 'coach_feedbacks', ['coach_id'])
    if 'ix_coach_feedbacks_session_id' not in existing_indexes:
        op.create_index('ix_coach_feedbacks_session_id', 'coach_feedbacks', ['session_id'])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'coach_feedbacks' in inspector.get_table_names():
        existing_indexes = {idx['name'] for idx in inspector.get_indexes('coach_feedbacks')}
        for name in ('ix_coach_feedbacks_session_id', 'ix_coach_feedbacks_coach_id', 'ix_coach_feedbacks_athlete_id'):
            if name in existing_indexes:
                op.drop_index(name, table_name='coach_feedbacks')
        op.drop_table('coach_feedbacks')
