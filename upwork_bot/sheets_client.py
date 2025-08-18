from __future__ import annotations

import csv
import os
from typing import List, Tuple

from .upwork_client import UpworkJob


class GoogleSheetsClient:
	def __init__(self, sheet_id: str, credentials_path: str, sheet_name: str) -> None:
		self.sheet_id = sheet_id
		self.sheet_name = sheet_name
		# Lazy import to avoid dependency requirement when not using Google Sheets
		from google.oauth2.service_account import Credentials  # type: ignore
		from googleapiclient.discovery import build  # type: ignore

		scopes = [
			"https://www.googleapis.com/auth/spreadsheets",
			"https://www.googleapis.com/auth/drive.file",
		]
		self.credentials = Credentials.from_service_account_file(credentials_path, scopes=scopes)
		self.service = build("sheets", "v4", credentials=self.credentials)

	def clear_sheet(self, tab: str) -> None:
		self.service.spreadsheets().values().clear(
			spreadsheetId=self.sheet_id,
			range=f"{tab}!A:Z",
			body={},
		).execute()

	def upsert_tab(self, tab: str) -> None:
		sheets_metadata = self.service.spreadsheets().get(spreadsheetId=self.sheet_id).execute()
		existing_titles = [s["properties"]["title"] for s in sheets_metadata.get("sheets", [])]
		if tab in existing_titles:
			return
		requests = [
			{
				"addSheet": {
					"properties": {
						"title": tab,
					}
				}
			}
		]
		body = {"requests": requests}
		self.service.spreadsheets().batchUpdate(spreadsheetId=self.sheet_id, body=body).execute()

	def write_jobs(self, tab: str, jobs: List[UpworkJob]) -> None:
		header = [
			"Job ID",
			"Title",
			"URL",
			"Posted At (UTC)",
			"Job Type",
			"Budget",
			"Hourly Min",
			"Hourly Max",
			"Skills",
			"Client Country",
			"Connects Required",
		]
		values: List[List[str]] = [header]
		for job in jobs:
			values.append(
				[
					job.job_id,
					job.title,
					job.url,
					job.posted_at.strftime("%Y-%m-%d %H:%M:%S"),
					job.job_type,
					str(job.budget or ""),
					str(job.hourly_min or ""),
					str(job.hourly_max or ""),
					", ".join(job.skills),
					job.client_country or "",
					str(job.connects_required or ""),
				]
			)
		data = {
			"range": f"{tab}!A1",
			"majorDimension": "ROWS",
			"values": values,
		}
		self.service.spreadsheets().values().update(
			spreadsheetId=self.sheet_id,
			range=f"{tab}!A1",
			valueInputOption="RAW",
			body=data,
		).execute()

	def write_summary(self, tab: str, summary_rows: List[Tuple[str, str]]) -> None:
		values: List[List[str]] = [["Metric", "Value"]]
		for key, value in summary_rows:
			values.append([key, value])
		data = {
			"range": f"{tab}!A1",
			"majorDimension": "ROWS",
			"values": values,
		}
		self.service.spreadsheets().values().update(
			spreadsheetId=self.sheet_id,
			range=f"{tab}!A1",
			valueInputOption="RAW",
			body=data,
		).execute()


class LocalSheetsFallback:
	def __init__(self, output_dir: str) -> None:
		self.output_dir = output_dir
		os.makedirs(self.output_dir, exist_ok=True)

	def write_jobs(self, filename_stem: str, jobs: List[UpworkJob]) -> str:
		path = os.path.join(self.output_dir, f"{filename_stem}_jobs.csv")
		with open(path, "w", newline="", encoding="utf-8") as f:
			writer = csv.writer(f)
			writer.writerow(
				[
					"Job ID",
					"Title",
					"URL",
					"Posted At (UTC)",
					"Job Type",
					"Budget",
					"Hourly Min",
					"Hourly Max",
					"Skills",
					"Client Country",
					"Connects Required",
				]
			)
			for job in jobs:
				writer.writerow(
					[
						job.job_id,
						job.title,
						job.url,
						job.posted_at.strftime("%Y-%m-%d %H:%M:%S"),
						job.job_type,
						job.budget or "",
						job.hourly_min or "",
						job.hourly_max or "",
						", ".join(job.skills),
						job.client_country or "",
						job.connects_required or "",
					]
				)
		return path

	def write_summary(self, filename_stem: str, summary_rows: List[Tuple[str, str]]) -> str:
		path = os.path.join(self.output_dir, f"{filename_stem}_summary.csv")
		with open(path, "w", newline="", encoding="utf-8") as f:
			writer = csv.writer(f)
			writer.writerow(["Metric", "Value"])
			for key, value in summary_rows:
				writer.writerow([key, value])
		return path