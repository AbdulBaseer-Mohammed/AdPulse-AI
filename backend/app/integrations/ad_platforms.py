from abc import ABC, abstractmethod
from typing import Any


class AdPlatformAdapter(ABC):
    """Clean provider adapter interface for Google Ads & Meta Ads."""

    platform_name: str

    @abstractmethod
    def get_oauth_authorization_url(self, state: str, redirect_uri: str) -> str:
        """Build OAuth consent URL when live developer credentials are configured."""

    @abstractmethod
    async def fetch_campaigns_paginated(
        self, access_token: str, page_token: str | None = None
    ) -> dict[str, Any]:
        """Paginated campaign sync with rate-limit backoff scaffolding."""


class GoogleAdsAdapter(AdPlatformAdapter):
    platform_name = "google_ads"

    def get_oauth_authorization_url(self, state: str, redirect_uri: str) -> str:
        return (
            "https://accounts.google.com/o/oauth2/v2/auth"
            f"?scope=https://www.googleapis.com/auth/adwords&response_type=code&state={state}&redirect_uri={redirect_uri}"
        )

    async def fetch_campaigns_paginated(
        self, access_token: str, page_token: str | None = None
    ) -> dict[str, Any]:
        return {
            "platform": self.platform_name,
            "items": [],
            "next_page_token": None,
            "note": "Live Google Ads API sync requires configured developer token & OAuth credentials.",
        }


class MetaAdsAdapter(AdPlatformAdapter):
    platform_name = "meta_ads"

    def get_oauth_authorization_url(self, state: str, redirect_uri: str) -> str:
        return (
            "https://www.facebook.com/v20.0/dialog/oauth"
            f"?scope=ads_read&response_type=code&state={state}&redirect_uri={redirect_uri}"
        )

    async def fetch_campaigns_paginated(
        self, access_token: str, page_token: str | None = None
    ) -> dict[str, Any]:
        return {
            "platform": self.platform_name,
            "items": [],
            "next_page_token": None,
            "note": "Live Meta Marketing API sync requires configured App ID & OAuth credentials.",
        }
