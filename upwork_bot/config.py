import os
from dataclasses import dataclass
from typing import Optional


@dataclass
class Config:
	google_sheet_id: Optional[str]
	google_sheet_name: str
	google_credentials_path: Optional[str]
	mode: str  # "mock" or "api"
	output_fallback_dir: str

	upwork_consumer_key: Optional[str]
	upwork_consumer_secret: Optional[str]
	upwork_access_token: Optional[str]
	upwork_access_token_secret: Optional[str]


def load_config() -> Config:
	return Config(
		google_sheet_id=os.getenv("GOOGLE_SHEET_ID"),
		google_sheet_name=os.getenv("GOOGLE_SHEET_NAME", "Jobs"),
		google_credentials_path=os.getenv("GOOGLE_APPLICATION_CREDENTIALS"),
		mode=os.getenv("UPWORK_MODE", "mock"),
		output_fallback_dir=os.getenv("OUTPUT_FALLBACK_DIR", "/workspace/output"),
		upwork_consumer_key=os.getenv("UPWORK_CONSUMER_KEY"),
		upwork_consumer_secret=os.getenv("UPWORK_CONSUMER_SECRET"),
		upwork_access_token=os.getenv("UPWORK_ACCESS_TOKEN"),
		upwork_access_token_secret=os.getenv("UPWORK_ACCESS_TOKEN_SECRET"),
	)