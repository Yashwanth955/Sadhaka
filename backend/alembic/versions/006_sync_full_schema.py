"""sync full SQLAlchemy schema (PostgreSQL + SQLite safe, idempotent)

Revision ID: 006_sync_full_schema
Revises: 005_coach_feedback
Create Date: 2026-12-23

Adds all tables, columns, unique constraints, and indexes required by current
SQLAlchemy models:
  - users: status, hashed_password, phone, location, specialization,
           experience_years, dob, sports_interests, is_demo + indexes
  - assessment_sessions: is_demo + index
  - athlete_recommendations table + unique constraint + indexes
  - system_settings table for persistent Admin settings
"""
from alembic import op
import sqlalchemy as sa

revision = '006_sync_full_schema'
down_revision = '005_coach_feedback'
branch_labels = None
depends_on = None


def _cols(inspector, table_name):
    return {c['name'] for c in inspector.get_columns(table_name)}


def _idxs(inspector, table_name):
    return {i['name'] for i in inspector.get_indexes(table_name)}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    # 1. Missing columns and indexes on users
    if 'users' in tables:
        user_cols = _cols(inspector, 'users')
        user_additions = [
            ('status', sa.Column('status', sa.String(length=50), server_default='active', nullable=False)),
            ('hashed_password', sa.Column('hashed_password', sa.String(length=256), nullable=True)),
            ('phone', sa.Column('phone', sa.String(length=50), nullable=True)),
            ('location', sa.Column('location', sa.String(length=150), nullable=True)),
            ('specialization', sa.Column('specialization', sa.String(length=150), nullable=True)),
            ('experience_years', sa.Column('experience_years', sa.Integer(), nullable=True)),
            ('dob', sa.Column('dob', sa.String(length=50), nullable=True)),
            ('sports_interests', sa.Column('sports_interests', sa.String(length=255), nullable=True)),
            ('is_demo', sa.Column('is_demo', sa.Boolean(), server_default=sa.false(), nullable=False)),
        ]
        for name, col in user_additions:
            if name not in user_cols:
                op.add_column('users', col)

        user_idxs = _idxs(inspector, 'users')
        if 'ix_users_status' not in user_idxs:
            op.create_index('ix_users_status', 'users', ['status'])
        if 'ix_users_is_demo' not in user_idxs:
            op.create_index('ix_users_is_demo', 'users', ['is_demo'])

    # 2. Missing column and index on assessment_sessions
    if 'assessment_sessions' in tables:
        sess_cols = _cols(inspector, 'assessment_sessions')
        if 'is_demo' not in sess_cols:
            op.add_column(
                'assessment_sessions',
                sa.Column('is_demo', sa.Boolean(), server_default=sa.false(), nullable=False),
            )
        sess_idxs = _idxs(inspector, 'assessment_sessions')
        if 'ix_assessment_sessions_is_demo' not in sess_idxs:
            op.create_index('ix_assessment_sessions_is_demo', 'assessment_sessions', ['is_demo'])

    # 3. athlete_recommendations table
    if 'athlete_recommendations' not in tables:
        op.create_table(
            'athlete_recommendations',
            sa.Column('id', sa.String(length=36), primary_key=True),
            sa.Column('user_id', sa.String(length=128), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('rules_version', sa.String(length=32), nullable=False),
            sa.Column('methodology', sa.String(length=64), server_default='provisional_rules', nullable=False),
            sa.Column('input_data_hash', sa.String(length=64), nullable=False),
            sa.Column('is_data_sufficient', sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column('readiness_score', sa.Float(), nullable=True),
            sa.Column('domain_scores', sa.JSON(), nullable=True),
            sa.Column('ranked_sports', sa.JSON(), nullable=True),
            sa.Column('invalid_measurements', sa.JSON(), nullable=True),
            sa.Column('disclaimer', sa.Text(), nullable=True),
            sa.Column('sync_source', sa.String(length=32), server_default='mobile', nullable=True),
            sa.Column('client_generated_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('is_demo', sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.UniqueConstraint('user_id', 'input_data_hash', 'rules_version', name='uq_athlete_rec_hash_version'),
        )
    else:
        rec_cols = _cols(inspector, 'athlete_recommendations')
        if 'is_demo' not in rec_cols:
            op.add_column(
                'athlete_recommendations',
                sa.Column('is_demo', sa.Boolean(), server_default=sa.false(), nullable=False),
            )

    rec_idxs = _idxs(inspector, 'athlete_recommendations')
    if 'ix_athlete_recommendations_user_id' not in rec_idxs:
        op.create_index('ix_athlete_recommendations_user_id', 'athlete_recommendations', ['user_id'])
    if 'ix_athlete_recommendations_rules_version' not in rec_idxs:
        op.create_index('ix_athlete_recommendations_rules_version', 'athlete_recommendations', ['rules_version'])
    if 'ix_athlete_recommendations_input_data_hash' not in rec_idxs:
        op.create_index('ix_athlete_recommendations_input_data_hash', 'athlete_recommendations', ['input_data_hash'])
    if 'ix_athlete_recommendations_is_demo' not in rec_idxs:
        op.create_index('ix_athlete_recommendations_is_demo', 'athlete_recommendations', ['is_demo'])

    # 4. system_settings table (persistent Admin settings)
    if 'system_settings' not in tables:
        op.create_table(
            'system_settings',
            sa.Column('key', sa.String(length=100), primary_key=True),
            sa.Column('value_json', sa.Text(), nullable=False),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    # Non-destructive downgrade: only drop newly created system_settings table
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'system_settings' in inspector.get_table_names():
        op.drop_table('system_settings')
