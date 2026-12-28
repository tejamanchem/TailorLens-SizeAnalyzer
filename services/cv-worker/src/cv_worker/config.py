from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CV_", env_file=".env", extra="ignore")

    mode: Literal["mock", "production"] = "mock"
    internal_api_key: str = "dev-internal-hmac-secret"
    max_image_bytes: int = 10 * 1024 * 1024  # 10 MB hard cap
    auto_delete_objects: bool = True
    s3_bucket: str = "tailorlens-scans-dev"


settings = Settings()
