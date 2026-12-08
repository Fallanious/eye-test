from flask import jsonify
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker
import os

# One engine for DATABASE_URL_SQLALCHEMY. Read it on first use so dotenv
# has already loaded; this module is imported before the app starts.
engine = None
SessionLocal = sessionmaker(autoflush=False)


def dispose_engine():
    """Close pooled connections so a local test database can shut down."""
    global engine
    if engine is not None:
        engine.dispose()
        engine = None


def _pipeline_read(cursor, statement, parameters, context):
    """One round trip per buffered ORM query, including transaction cleanup.

    Each SELECT has its own read-only transaction. Like PostgreSQL READ COMMITTED,
    consecutive reads can see newly committed rows. Keep the original cursor so
    SQLAlchemy still handles binding, result mapping and relationship loading.
    """
    if not context.execution_options.get("pipeline_reads"):
        return
    raw = cursor.connection
    try:
        with raw.pipeline():
            raw.execute("BEGIN READ ONLY")
            raw.execute("SET LOCAL statement_timeout = '8s'")
            cursor.execute(statement, parameters)
            raw.execute("ROLLBACK")
    except Exception:
        # A pipeline error skips queued commands through the next sync, including
        # ROLLBACK. Never return an aborted transaction to the pool.
        try:
            raw.rollback()
        except Exception:
            context.root_connection.invalidate()
        raise
    return True


def _reject_unprotected_execution(*args):
    # These dispatch paths bypass do_execute and its read-only transaction.
    if args[-1].execution_options.get("pipeline_reads"):
        raise RuntimeError("Unsupported execution mode in read-only session")


def open_session():
    """Open a session on the shared engine."""
    global engine
    if engine is None:
        url = os.environ.get("DATABASE_URL_SQLALCHEMY")
        if not url:
            raise RuntimeError("DATABASE_URL_SQLALCHEMY is not set")
        engine = create_engine(url, pool_size=10, connect_args={"connect_timeout": 8})
        event.listen(engine, "do_execute", _pipeline_read)
        event.listen(engine, "do_executemany", _reject_unprotected_execution)
        event.listen(engine, "do_execute_no_params", _reject_unprotected_execution)
        SessionLocal.configure(bind=engine)
    return SessionLocal()


def connect():
    """Open a read-only session. Callers close it with a `with` block."""
    if not os.environ.get("DATABASE_URL_SQLALCHEMY"):
        return None, (jsonify(error="Player library is unavailable."), 503)
    session = None
    try:
        session = open_session()
        if session.get_bind().dialect.driver == "psycopg":
            # Suppress implicit BEGIN. Each pipeline explicitly brackets its query.
            session.connection(execution_options={
                "isolation_level": "AUTOCOMMIT", "pipeline_reads": True,
            })
        else:
            session.execute(text("SET TRANSACTION READ ONLY"))
            session.execute(text("SET LOCAL statement_timeout = '8s'"))
    except Exception:
        if session is not None:
            session.close()
        return None, (jsonify(error="Unable to connect."), 503)
    return session, None
