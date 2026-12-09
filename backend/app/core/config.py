"""Application settings loaded from environment variables."""

from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration for Nutriva.ai FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENV: str = "development"
    FAMILY_INVITE_CODE: str = "NUTRIVA-FAMILY-2026"
    CRON_SECRET: str = "dev-cron-secret-change-me"
    JWT_DEV_SECRET: str = "dev-local-jwt-secret-change-in-production"
    MAX_DAILY_AI_CALLS: int = 15
    CORS_ORIGINS: str = "http://localhost:3000"
    LOCAL_DB_PATH: str = "nutriva_local.db"

    # Supabase
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""

    # Azure OpenAI
    AZURE_OPENAI_ENDPOINT: str = ""
    AZURE_OPENAI_API_KEY: str = ""
    AZURE_OPENAI_API_VERSION: str = "2024-08-01-preview"
    AZURE_OPENAI_DEPLOYMENT_MINI: str = "gpt-4o-mini"
    AZURE_OPENAI_DEPLOYMENT_4O: str = "gpt-4o"

    # Azure AI Speech
    AZURE_SPEECH_KEY: str = ""
    AZURE_SPEECH_REGION: str = "centralindia"

    # Fitbit OAuth2 PKCE
    FITBIT_CLIENT_ID: str = ""
    FITBIT_CLIENT_SECRET: str = ""
    FITBIT_REDIRECT_URI: str = "http://localhost:8000/api/fitbit/callback"
    FRONTEND_APP_URL: str = "http://localhost:3000"

    # Web Push
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_CLAIMS_EMAIL: str = "mailto:admin@example.com"

    @property
    def cors_origin_list(self) -> List[str]:
        """Parse comma-separated CORS origins."""
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def use_supabase(self) -> bool:
        """Whether cloud Supabase credentials are configured."""
        return bool(self.SUPABASE_URL and self.SUPABASE_SERVICE_ROLE_KEY)

    @property
    def azure_openai_configured(self) -> bool:
        """Whether Azure OpenAI credentials are configured."""
        return bool(self.AZURE_OPENAI_ENDPOINT and self.AZURE_OPENAI_API_KEY)

    @property
    def azure_speech_configured(self) -> bool:
        """Whether Azure AI Speech credentials are configured."""
        return bool(self.AZURE_SPEECH_KEY and self.AZURE_SPEECH_REGION)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
