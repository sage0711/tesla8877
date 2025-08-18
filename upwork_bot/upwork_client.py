from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List, Optional, Protocol


@dataclass
class UpworkJob:
	job_id: str
	title: str
	url: str
	posted_at: datetime
	job_type: str  # hourly or fixed
	budget: Optional[float]
	hourly_min: Optional[float]
	hourly_max: Optional[float]
	skills: List[str]
	client_country: Optional[str]
	connects_required: Optional[int]


class UpworkClient(Protocol):
	def fetch_jobs(self, time_from: datetime, time_to: datetime, skills: List[str]) -> List[UpworkJob]:
		...


def _parse_iso_utc(value: str) -> datetime:
	# Accepts strings like 2025-08-16T12:45:00Z or with timezone offset
	if value.endswith("Z"):
		value = value.replace("Z", "+00:00")
	return datetime.fromisoformat(value).astimezone(timezone.utc)


class MockUpworkClient:
	def __init__(self, mock_data_path: Optional[str] = None) -> None:
		if mock_data_path is None:
			mock_data_path = os.path.join(os.path.dirname(__file__), "mock_jobs.json")
		self.mock_data_path = mock_data_path

	def fetch_jobs(self, time_from: datetime, time_to: datetime, skills: List[str]) -> List[UpworkJob]:
		with open(self.mock_data_path, "r", encoding="utf-8") as f:
			data = json.load(f)
		results: List[UpworkJob] = []
		for item in data:
			posted_at = _parse_iso_utc(item["posted_at"])
			if posted_at < time_from.astimezone(timezone.utc) or posted_at > time_to.astimezone(timezone.utc):
				continue
			job_skills = [s.strip() for s in item.get("skills", [])]
			if skills:
				if not any(s.lower() in [js.lower() for js in job_skills] for s in skills):
					continue
			results.append(
				UpworkJob(
					job_id=str(item["job_id"]),
					title=item["title"],
					url=item["url"],
					posted_at=posted_at,
					job_type=item.get("job_type", "unknown"),
					budget=item.get("budget"),
					hourly_min=item.get("hourly_min"),
					hourly_max=item.get("hourly_max"),
					skills=job_skills,
					client_country=item.get("client_country"),
					connects_required=item.get("connects_required"),
				)
			)
		return results


class UpworkApiClient:
	def __init__(
		self,
		consumer_key: Optional[str],
		consumer_secret: Optional[str],
		access_token: Optional[str],
		access_token_secret: Optional[str],
	) -> None:
		self.consumer_key = consumer_key
		self.consumer_secret = consumer_secret
		self.access_token = access_token
		self.access_token_secret = access_token_secret
		# TODO: Implement real API authentication once credentials are supplied.

	def fetch_jobs(self, time_from: datetime, time_to: datetime, skills: List[str]) -> List[UpworkJob]:
		raise NotImplementedError(
			"UpworkApiClient is not implemented. Provide credentials and implement the API calls."
		)