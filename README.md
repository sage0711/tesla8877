<!--
<p align="center">
  <img src="./tesla.jpg" alt="Magnefic Field" width="50%" height="auto"/>
</p>
-->

<!-- 
<hr />
<div>
  <img src="https://phoneky.co.uk/thumbs/screensavers/down/animals/firelion_z6Vm13lc.gif" alt="Red Lion" width="100%" height="auto" style="margin: auto" />
  </div>
 -->

## Upwork Bot

- Fetches and filters Upwork jobs by time range and skills
- Outputs all job data and summary stats to Google Sheets, or CSV fallback if credentials are missing

### Quick start (mock mode)

1. Create a virtual environment and install deps:
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

2. Run in mock mode (default):
```bash
python -m upwork_bot.cli --from 2025-08-15T00:00:00Z --to 2025-08-18T00:00:00Z --skills Python "Google Sheets"
```
This writes two CSVs into `/workspace/output`.

### Configure Google Sheets

- Create a Google Cloud service account with Sheets API enabled and download the JSON key file
- Set environment variables:
```bash
export GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service_account.json
export GOOGLE_SHEET_ID=<your_sheet_id>
export GOOGLE_SHEET_NAME=Jobs
```
- Run:
```bash
python -m upwork_bot.cli --from 2025-08-15T00:00:00Z --to 2025-08-18T00:00:00Z --skills Python
```

### Upwork API mode

- Set `UPWORK_MODE=api` and provide your API credentials:
```bash
export UPWORK_MODE=api
export UPWORK_CONSUMER_KEY=...
export UPWORK_CONSUMER_SECRET=...
export UPWORK_ACCESS_TOKEN=...
export UPWORK_ACCESS_TOKEN_SECRET=...
```
- Implement the API calls in `upwork_bot/upwork_client.py` inside `UpworkApiClient.fetch_jobs` (currently raises NotImplementedError).
