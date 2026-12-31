"""security hardening schema: token versioning, revocation, audit logs, rate limits

Revision ID: 007_security_hardening
Revises: 006_sync_full_schema
Create Date: 2026-12-24

Idempotent and compatible with both SQLite and PostgreSQL.
Adds:
  - users.token_version (Integer, default 0) for instant session invalidation
  - users.password_changed_at (DateTime, nullable)
  - users.display_id + unique index (if missing from prior runtime auto-migration)
  - revoked_tokens table (JWT jti denylist with expiration index)
  - security_audit_logs table (persistent non-sensitive security event trail)
  - login_rate_limits table (persistent, worker-safe throttling buckets)
"""
from alembic import op
import sqlalchemy as sa

revision = '007_security_hardening'
down_revision = '006_sync_full_schema'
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

    if 'users' in tables:
        user_cols = _cols(inspector, 'users')
        if 'token_version' not in user_cols:
            op.add_column(
                'users',
                sa.Column('token_version', sa.Integer(), server_default='0', nullable=False),
            )
        if 'password_changed_at' not in user_cols:
            op.add_column(
                'users',
                sa.Column('password_changed_at', sa.DateTime(timezone=True), nullable=True),
            )
        if 'display_id' not in user_cols:
            op.add_column(
                'users',
                sa.Column('display_id', sa.String(length=32), nullable=True),
            )
        user_idxs = _idxs(inspector, 'users')
        if 'ix_users_display_id' not in user_idxs:
            op.create_index('ix_users_display_id', 'users', ['display_id'], unique=True)

    if 'revoked_tokens' not in tables:
        op.create_table(
            'revoked_tokens',
            sa.Column('jti', sa.String(length=64), primary_key=True),
            sa.Column('user_id', sa.String(length=128), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('reason', sa.String(length=64), nullable=True),
        )
    rev_idxs = _idxs(inspector, 'revoked_tokens')
    if 'ix_revoked_tokens_user_id' not in rev_idxs:
        op.create_index('ix_revoked_tokens_user_id', 'revoked_tokens', ['user_id'])
    if 'ix_revoked_tokens_expires_at' not in rev_idxs:
        op.create_index('ix_revoked_tokens_expires_at', 'revoked_tokens', ['expires_at'])

    if 'security_audit_logs' not in tables:
        op.create_table(
            'security_audit_logs',
            sa.Column('id', sa.String(length=36), primary_key=True),
            sa.Column('event_type', sa.String(length=64), nullable=False),
            sa.Column('actor_id', sa.String(length=128), nullable=True),
            sa.Column('target_id', sa.String(length=128), nullable=True),
            sa.Column('client_ip', sa.String(length=64), nullable=True),
            sa.Column('outcome', sa.String(length=32), nullable=False),
            sa.Column('details', sa.JSON(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        )
    aud_idxs = _idxs(inspector, 'security_audit_logs')
    for col in ('event_type', 'actor_id', 'target_id', 'created_at'):
        idx_name = f'ix_security_audit_logs_{col}'
        if idx_name not in aud_idxs:
            op.create_index(idx_name, 'security_audit_logs', [col])

    if 'login_rate_limits' not in tables:
        op.create_table(
            'login_rate_limits',
            sa.Column('bucket_key', sa.String(length=255), primary_key=True),
            sa.Column('attempts', sa.Integer(), server_default='0', nullable=False),
            sa.Column('window_started_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('blocked_until', sa.DateTime(timezone=True), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    for tbl in ('login_rate_limits', 'security_audit_logs', 'revoked_tokens'):
        if tbl in tables:
            op.drop_table(tbl)
