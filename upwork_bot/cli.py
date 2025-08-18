from __future__ import annotations

import argparse
import time
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Tuple

from .config import load_config
from .upwork_client import MockUpworkClient, UpworkApiClient, UpworkJob
from .sheets_client import GoogleSheetsClient, LocalSheetsFallback


def parse_args() -> argparse.Namespace:
	parser = argparse.ArgumentParser(description="Upwork Bot: fetch and summarize jobs into Google Sheets")
	parser.add_argument("--from", dest="time_from", required=False, help="Start datetime (ISO format)")
	parser.add_argument("--to", dest="time_to", required=False, help="End datetime (ISO format)")
	parser.add_argument("--skills", dest="skills", nargs="*", default=[], help="Skills to filter by")
	parser.add_argument("--sheet-tab", dest="sheet_tab", default="Jobs", help="Google Sheet tab name")
	parser.add_argument("--summary-tab", dest="summary_tab", default="Summary", help="Summary tab name")
	parser.add_argument("--watch-interval-seconds", dest="watch_interval", type=int, default=0, help="If > 0, continuously update every N seconds")
	parser.add_argument("--rolling-hours", dest="rolling_hours", type=int, default=24, help="Used when watching and --from is not provided; window size in hours")
	return parser.parse_args()


def parse_time(value: str, default: datetime) -> datetime:
	if not value:
		return default
	if value.endswith("Z"):
		value = value.replace("Z", "+00:00")
	return datetime.fromisoformat(value).astimezone(timezone.utc)


def summarize_jobs(jobs: List[UpworkJob], time_from: datetime, time_to: datetime, skills: List[str]) -> List[Tuple[str, str]]:
	summary_rows: List[Tuple[str, str]] = [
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
	return summary_rows


def write_outputs(cfg, sheet_tab: str, summary_tab: str, jobs: List[UpworkJob], summary_rows: List[Tuple[str, str]], time_from: datetime, time_to: datetime) -> None:
	filename_stem = f"upwork_{time_from.strftime('%Y%m%d')}_{time_to.strftime('%Y%m%d')}"
	if cfg.google_sheet_id and cfg.google_credentials_path:
		sheets = GoogleSheetsClient(cfg.google_sheet_id, cfg.google_credentials_path, cfg.google_sheet_name)
		sheets.upsert_tab(sheet_tab)
		sheets.upsert_tab(summary_tab)
		sheets.clear_sheet(sheet_tab)
		sheets.clear_sheet(summary_tab)
		sheets.write_jobs(sheet_tab, jobs)
		sheets.write_summary(summary_tab, summary_rows)
		print("Wrote data to Google Sheets.")
	else:
		fallback = LocalSheetsFallback(cfg.output_fallback_dir)
		jobs_path = fallback.write_jobs(filename_stem, jobs)
		summary_path = fallback.write_summary(filename_stem, summary_rows)
		print(f"Credentials not configured. Wrote CSVs: {jobs_path}, {summary_path}")


def run_once(cfg, client, sheet_tab: str, summary_tab: str, skills: List[str], explicit_from: Optional[datetime], explicit_to: Optional[datetime], rolling_hours: int) -> None:
	now_utc = datetime.now(timezone.utc)
	if explicit_from is None and explicit_to is None:
		# Rolling window
		time_to = now_utc
		time_from = now_utc - timedelta(hours=rolling_hours)
	else:
		time_from = explicit_from or (now_utc - timedelta(hours=rolling_hours))
		time_to = explicit_to or now_utc
	jobs = client.fetch_jobs(time_from, time_to, skills)
	summary_rows = summarize_jobs(jobs, time_from, time_to, skills)
	write_outputs(cfg, sheet_tab, summary_tab, jobs, summary_rows, time_from, time_to)


def main() -> None:
	cfg = load_config()
	args = parse_args()

	explicit_to_default = datetime.now(timezone.utc)
	explicit_from_default = explicit_to_default - timedelta(days=7)

	explicit_from = parse_time(args.time_from, explicit_from_default) if args.time_from else None
	explicit_to = parse_time(args.time_to, explicit_to_default) if args.time_to else None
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

	if args.watch_interval and args.watch_interval > 0:
		print(f"Watching with interval {args.watch_interval}s; rolling window {args.rolling_hours}h (unless explicit from/to provided)...")
		while True:
			try:
				run_once(cfg, client, args.sheet_tab, args.summary_tab, skills, explicit_from, explicit_to, args.rolling_hours)
			except Exception as e:
				print(f"Error during update: {e}")
			time.sleep(args.watch_interval)
	else:
		run_once(cfg, client, args.sheet_tab, args.summary_tab, skills, explicit_from, explicit_to, args.rolling_hours)


if __name__ == "__main__":
	main()