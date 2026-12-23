"""
ForgeAI — Persistent Database Layer
=====================================
SQLAlchemy 2.0 persistence for users (local + OAuth 2.0 / OIDC),
projects/tasks, and generated project files.
Defaults to local SQLite and supports PostgreSQL via DATABASE_URL.
"""

import time
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional

from sqlalchemy import (
    create_engine,
    String,
    Text,
    Integer,
    Float,
    Boolean,
    JSON,
    ForeignKey,
    desc,
    text,
    inspect,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    sessionmaker,
    relationship,
    Session,
)

logger = logging.getLogger("forgeai.db")


class Base(DeclarativeBase):
    pass


class UserModel(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, default="")
    name: Mapped[str] = mapped_column(String(255), default="")
    picture: Mapped[str] = mapped_column(String(512), default="")
    provider: Mapped[str] = mapped_column(String(64), default="local")
    provider_sub: Mapped[str] = mapped_column(String(255), index=True, default="")
    password_hash: Mapped[str] = mapped_column(String(512), default="")
    roles: Mapped[List[str]] = mapped_column(JSON, default=lambda: ["user"])
    created_at: Mapped[float] = mapped_column(Float, default=time.time)
    last_login: Mapped[float] = mapped_column(Float, default=time.time)


class ProjectModel(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    slug: Mapped[str] = mapped_column(String(255), index=True, default="")
    name: Mapped[str] = mapped_column(String(255), default="")
    query: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="COMPLETED")
    user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    tech_stack: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict)
    entrypoint: Mapped[str] = mapped_column(String(255), default="")
    run_command: Mapped[str] = mapped_column(String(512), default="")
    output_dir: Mapped[str] = mapped_column(String(512), default="")
    file_count: Mapped[int] = mapped_column(Integer, default=0)
    terminal_success: Mapped[bool] = mapped_column(Boolean, default=False)
    browser_success: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[float] = mapped_column(Float, default=time.time)
    updated_at: Mapped[float] = mapped_column(Float, default=time.time)

    files: Mapped[List["ProjectFileModel"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
    )


class ProjectFileModel(Base):
    __tablename__ = "project_files"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    path: Mapped[str] = mapped_column(String(512))
    content: Mapped[str] = mapped_column(Text, default="")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[float] = mapped_column(Float, default=time.time)

    project: Mapped["ProjectModel"] = relationship(back_populates="files")


class DatabaseManager:
    """Manages SQLAlchemy engine, sessions, and CRUD operations."""

    def _configure_sqlite(self) -> None:
        """Enable WAL mode, busy timeout, and foreign key enforcement for SQLite."""
        from sqlalchemy import event

        @event.listens_for(self.engine, "connect")
        def _set_sqlite_pragma(dbapi_conn, _connection_record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=5000")
            try:
                cursor.execute("PRAGMA journal_mode=WAL")
            except Exception:
                pass
            cursor.close()

    def __init__(self, database_url: str = "sqlite:///./forgeai.db"):
        url = (database_url or "sqlite:///./forgeai.db").strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+psycopg://", 1)
        elif url.startswith("postgresql://") and "+psycopg" not in url and "+asyncpg" not in url:
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)
        elif url.startswith("mysql://"):
            url = url.replace("mysql://", "mysql+pymysql://", 1)

        is_sqlite = url.startswith("sqlite")
        if is_sqlite and url.startswith("sqlite:///") and ":memory:" not in url:
            sqlite_path = Path(url.replace("sqlite:///", "", 1))
            sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        connect_args = {"check_same_thread": False} if is_sqlite else {}
        engine_kwargs = {"connect_args": connect_args, "pool_pre_ping": True}
        if not is_sqlite:
            engine_kwargs.update({
                "pool_size": 10,
                "max_overflow": 20,
                "pool_timeout": 30,
                "pool_recycle": 1800,
            })

        self.url = url
        self.engine = create_engine(url, **engine_kwargs)
        if is_sqlite:
            self._configure_sqlite()
        self.SessionLocal = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=self.engine,
        )

    def init_db(self) -> None:
        """Create all tables if they do not exist and apply lightweight column migrations."""
        Base.metadata.create_all(bind=self.engine)
        try:
            insp = inspect(self.engine)
            if insp.has_table("users"):
                cols = {c["name"] for c in insp.get_columns("users")}
                if "password_hash" not in cols:
                    with self.engine.begin() as conn:
                        conn.execute(text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(512) DEFAULT ''"))
        except Exception as exc:
            logger.warning(f"Schema check note: {exc}")
        logger.info(f"Database initialized ({self.url.split('://')[0]})")

    def get_session(self) -> Session:
        return self.SessionLocal()

    def health_check(self) -> Dict[str, Any]:
        try:
            with self.SessionLocal() as db:
                count = db.query(ProjectModel).count()
                users_count = db.query(UserModel).count()
                files_count = db.query(ProjectFileModel).count()
            info: Dict[str, Any] = {
                "status": "connected",
                "dialect": self.engine.dialect.name,
                "projects_count": count,
                "users_count": users_count,
                "files_count": files_count,
            }
            pool = self.engine.pool
            if hasattr(pool, "checkedout"):
                info["pool"] = {
                    "size": pool.size(),
                    "checked_in": pool.checkedin(),
                    "checked_out": pool.checkedout(),
                    "overflow": pool.overflow(),
                }
            return info
        except Exception as exc:
            return {
                "status": "error",
                "dialect": self.engine.dialect.name,
                "error": str(exc),
            }

    def prometheus_metrics(self) -> List[str]:
        """Return Prometheus exposition lines for database pool & table metrics."""
        dialect = self.engine.dialect.name
        lines = [
            "# HELP forgeai_db_up Database connectivity status (1=up, 0=down)",
            "# TYPE forgeai_db_up gauge",
        ]
        try:
            with self.SessionLocal() as db:
                users_c = db.query(UserModel).count()
                projects_c = db.query(ProjectModel).count()
                files_c = db.query(ProjectFileModel).count()
            lines.append(f'forgeai_db_up{{dialect="{dialect}"}} 1')
            lines.extend([
                "# HELP forgeai_db_rows_total Total rows per core ForgeAI table",
                "# TYPE forgeai_db_rows_total gauge",
                f'forgeai_db_rows_total{{table="users",dialect="{dialect}"}} {users_c}',
                f'forgeai_db_rows_total{{table="projects",dialect="{dialect}"}} {projects_c}',
                f'forgeai_db_rows_total{{table="project_files",dialect="{dialect}"}} {files_c}',
            ])
        except Exception:
            lines.append(f'forgeai_db_up{{dialect="{dialect}"}} 0')

        pool = self.engine.pool
        if hasattr(pool, "checkedout"):
            lines.extend([
                "# HELP forgeai_db_pool_connections SQLAlchemy pool connections by state",
                "# TYPE forgeai_db_pool_connections gauge",
                f'forgeai_db_pool_connections{{state="size"}} {pool.size()}',
                f'forgeai_db_pool_connections{{state="checked_in"}} {pool.checkedin()}',
                f'forgeai_db_pool_connections{{state="checked_out"}} {pool.checkedout()}',
                f'forgeai_db_pool_connections{{state="overflow"}} {pool.overflow()}',
            ])
        return lines

    # ── User Operations ───────────────────────────────────────────────────────

    def upsert_user(
        self,
        user_id: str,
        email: str,
        name: str = "",
        picture: str = "",
        provider: str = "local",
        provider_sub: str = "",
        password_hash: str = "",
        roles: Optional[List[str]] = None,
        email_verified: bool = True,
    ) -> Dict[str, Any]:
        now = time.time()
        norm_email = (email or "").lower().strip()
        with self.SessionLocal() as db:
            user = db.get(UserModel, user_id)
            if not user and norm_email and email_verified:
                existing = db.query(UserModel).filter(UserModel.email == norm_email).first()
                if existing and existing.provider == provider:
                    user = existing
            if user:
                user.name = name or user.name
                user.picture = picture or user.picture
                user.provider = provider or user.provider
                user.provider_sub = provider_sub or user.provider_sub
                if password_hash:
                    user.password_hash = password_hash
                user.last_login = now
            else:
                safe_email = norm_email or f"{user_id}@no-email.local"
                if norm_email and db.query(UserModel).filter(UserModel.email == norm_email).first():
                    safe_email = f"{user_id}@unverified.local"
                user = UserModel(
                    id=user_id,
                    email=safe_email,
                    name=name,
                    picture=picture,
                    provider=provider,
                    provider_sub=provider_sub,
                    password_hash=password_hash,
                    roles=roles or ["user"],
                    created_at=now,
                    last_login=now,
                )
                db.add(user)
            db.commit()
            db.refresh(user)
            return {
                "id": user.id,
                "email": user.email,
                "name": user.name,
                "picture": user.picture,
                "provider": user.provider,
                "roles": user.roles,
            }

    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        norm_email = email.lower().strip()
        with self.SessionLocal() as db:
            user = db.query(UserModel).filter(UserModel.email == norm_email).first()
            if not user:
                return None
            return {
                "id": user.id,
                "email": user.email,
                "name": user.name,
                "picture": user.picture,
                "provider": user.provider,
                "password_hash": user.password_hash,
                "roles": user.roles,
            }

    def get_user(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self.SessionLocal() as db:
            user = db.get(UserModel, user_id)
            if not user:
                return None
            return {
                "id": user.id,
                "email": user.email,
                "name": user.name,
                "picture": user.picture,
                "provider": user.provider,
                "roles": user.roles,
            }

    # ── Project / Task Operations ─────────────────────────────────────────────

    def save_project_record(
        self,
        project_id: str,
        name: str,
        slug: str = "",
        query: str = "",
        description: str = "",
        status: str = "COMPLETED",
        user_id: Optional[str] = None,
        tech_stack: Optional[Dict[str, Any]] = None,
        entrypoint: str = "",
        run_command: str = "",
        output_dir: str = "",
        terminal_success: bool = False,
        browser_success: bool = False,
        files: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        now = time.time()
        file_list = files or []
        with self.SessionLocal() as db:
            proj = db.get(ProjectModel, project_id)
            if proj:
                proj.name = name or proj.name
                proj.slug = slug or proj.slug
                proj.query = query or proj.query
                proj.description = description or proj.description
                proj.status = status
                proj.tech_stack = tech_stack or proj.tech_stack
                proj.entrypoint = entrypoint or proj.entrypoint
                proj.run_command = run_command or proj.run_command
                proj.output_dir = output_dir or proj.output_dir
                proj.file_count = len(file_list) if file_list else proj.file_count
                proj.terminal_success = terminal_success
                proj.browser_success = browser_success
                proj.updated_at = now
            else:
                proj = ProjectModel(
                    id=project_id,
                    slug=slug or project_id,
                    name=name or project_id,
                    query=query,
                    description=description,
                    status=status,
                    user_id=user_id,
                    tech_stack=tech_stack or {},
                    entrypoint=entrypoint,
                    run_command=run_command,
                    output_dir=output_dir,
                    file_count=len(file_list),
                    terminal_success=terminal_success,
                    browser_success=browser_success,
                    created_at=now,
                    updated_at=now,
                )
                db.add(proj)

            if file_list:
                db.query(ProjectFileModel).filter(
                    ProjectFileModel.project_id == project_id
                ).delete()
                for f in file_list:
                    content = f.get("content", "")
                    db.add(
                        ProjectFileModel(
                            project_id=project_id,
                            path=f.get("path", ""),
                            content=content,
                            size_bytes=len(content.encode("utf-8", errors="ignore")),
                            updated_at=now,
                        )
                    )

            db.commit()
            return self._project_to_dict(proj)

    def _project_to_dict(self, proj: ProjectModel) -> Dict[str, Any]:
        has_zip = False
        if proj.output_dir:
            has_zip = Path(proj.output_dir + ".zip").exists()
        return {
            "id": proj.id,
            "slug": proj.slug,
            "name": proj.name,
            "query": proj.query,
            "description": proj.description,
            "status": proj.status,
            "user_id": proj.user_id,
            "tech_stack": proj.tech_stack or {},
            "entrypoint": proj.entrypoint,
            "run_command": proj.run_command,
            "path": proj.output_dir,
            "file_count": proj.file_count,
            "has_zip": has_zip,
            "terminal_success": proj.terminal_success,
            "browser_success": proj.browser_success,
            "created_at": proj.created_at,
            "updated_at": proj.updated_at,
        }

    def list_projects(self, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self.SessionLocal() as db:
            q = db.query(ProjectModel)
            if user_id:
                q = q.filter(ProjectModel.user_id == user_id)
            rows = q.order_by(desc(ProjectModel.updated_at)).all()
            return [self._project_to_dict(r) for r in rows]

    def list_all_known_keys(self) -> tuple[set, set]:
        """Return (all_ids, all_slugs) across all users for safe disk-sync deduplication."""
        with self.SessionLocal() as db:
            rows = db.query(ProjectModel.id, ProjectModel.slug).all()
            return {r[0] for r in rows}, {r[1] for r in rows if r[1]}

    def get_project(self, project_id: str) -> Optional[Dict[str, Any]]:
        with self.SessionLocal() as db:
            proj = db.get(ProjectModel, project_id)
            if not proj:
                proj = db.query(ProjectModel).filter(ProjectModel.slug == project_id).first()
            return self._project_to_dict(proj) if proj else None

    def get_project_files(self, project_id: str) -> List[Dict[str, Any]]:
        with self.SessionLocal() as db:
            target_id = project_id
            proj = db.get(ProjectModel, project_id)
            if not proj:
                proj = db.query(ProjectModel).filter(ProjectModel.slug == project_id).first()
                if proj:
                    target_id = proj.id
            rows = (
                db.query(ProjectFileModel)
                .filter(ProjectFileModel.project_id == target_id)
                .order_by(ProjectFileModel.path)
                .all()
            )
            return [
                {"path": r.path, "content": r.content, "size_bytes": r.size_bytes}
                for r in rows
            ]

    def delete_project(self, project_id: str) -> bool:
        with self.SessionLocal() as db:
            proj = db.get(ProjectModel, project_id)
            if not proj:
                proj = db.query(ProjectModel).filter(ProjectModel.slug == project_id).first()
            if not proj:
                return False
            db.delete(proj)
            db.commit()
            return True
