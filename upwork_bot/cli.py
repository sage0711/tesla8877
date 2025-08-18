from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
from typing import List

from .config import load_config
from .upwork_client import MockUpworkClient, UpworkApiClient
from .sheets_client import GoogleSheetsClient, LocalSheetsFallback


def parse_args() -> argparse.Namespace:
	parser = argparse.ArgumentParser(description="Upwork Bot: fetch and summarize jobs into Google Sheets")
	parser.add_argument("--from", dest="time_from", required=False, help="Start datetime (ISO format)")
	parser.add_argument("--to", dest="time_to", required=False, help="End datetime (ISO format)")
	parser.add_argument("--skills", dest="skills", nargs="*", default=[], help="Skills to filter by")
	parser.add_argument("--sheet-tab", dest="sheet_tab", default="Jobs", help="Google Sheet tab name")
	parser.add_argument("--summary-tab", dest="summary_tab", default="Summary", help="Summary tab name")
	return parser.parse_args()


def parse_time(value: str, default: datetime) -> datetime:
	if not value:
		return default
	if value.endswith("Z"):
		value = value.replace("Z", "+00:00")
	return datetime.fromisoformat(value).astimezone(timezone.utc)


def main() -> None:
	cfg = load_config()
	args = parse_args()

	default_to = datetime.now(timezone.utc)
	default_from = default_to - timedelta(days=7)

	time_from = parse_time(args.time_from, default_from)
	time_to = parse_time(args.time_to, default_to)
	skills: List[str] = args.skills or []

	if cfg.mode.lower() == "mock":
		client = MockUpworkClient()
	else:
		client = UpworkApiClient(
			cfg.upwork_consumer_key,
			cfg.upwork_consumer_secret,
			cfg.upwork_access_token,
			cfg.upwork_access_token_secret,
		)

	jobs = client.fetch_jobs(time_from, time_to, skills)

	# Prepare outputs
	filename_stem = f"upwork_{time_from.strftime('%Y%m%d')}_{time_to.strftime('%Y%m%d')}"

	summary_rows = [
		("Time From (UTC)", time_from.strftime("%Y-%m-%d %H:%M:%S")),
		("Time To (UTC)", time_to.strftime("%Y-%m-%d %H:%M:%S")),
		("Skills Filter", ", ".join(skills) if skills else "(none)"),
		("Total Jobs", str(len(jobs))),
	]

	# Simple aggregation: count by skill
	skill_counts = {}
	for job in jobs:
		for s in job.skills:
			sk = s.lower()
			skill_counts[sk] = skill_counts.get(sk, 0) + 1
	for sk, count in sorted(skill_counts.items(), key=lambda x: (-x[1], x[0])):
		summary_rows.append((f"Skill: {sk}", str(count)))

	# Attempt to write to Google Sheets if configured; otherwise CSV fallback
	if cfg.google_sheet_id and cfg.google_credentials_path:
		sheets = GoogleSheetsClient(cfg.google_sheet_id, cfg.google_credentials_path, cfg.google_sheet_name)
		sheets.upsert_tab(args.sheet_tab)
		sheets.upsert_tab(args.summary_tab)
		sheets.clear_sheet(args.sheet_tab)
		sheets.clear_sheet(args.summary_tab)
		sheets.write_jobs(args.sheet_tab, jobs)
		sheets.write_summary(args.summary_tab, summary_rows)
		print("Wrote data to Google Sheets.")
	else:
		fallback = LocalSheetsFallback(cfg.output_fallback_dir)
		jobs_path = fallback.write_jobs(filename_stem, jobs)
		summary_path = fallback.write_summary(filename_stem, summary_rows)
		print(f"Credentials not configured. Wrote CSVs: {jobs_path}, {summary_path}")


if __name__ == "__main__":
	main()