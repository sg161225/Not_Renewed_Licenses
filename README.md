# Not renewed subscriptions dashboard

A static page that shows subscription dues and not-renewed counts by GST, Journey, Licence and Activity, with subtotals, a channel filter (Inside Sales, Inside Sales - CA, Channel Partner) and an expiry-month range. Drag the fields in **Report layout** to change the grouping. The current view is kept in the URL, so a copied link reopens it.

## Data

The page reads a CSV with these columns:

`GST, Journey, Licence, Activity, Expiry month, Channel, Dues, Not renewed`

This is the **Dashboard Feed** tab of the renewals Google Sheet, which counts the Master tab with one `QUERY` formula.

- `data/feed.csv` is a snapshot of that tab. Replace it to update the numbers.
- To read the sheet live instead, publish only the Dashboard Feed tab (Google Sheets: File > Share > Publish to web > Dashboard Feed > Comma-separated values) and paste the link into `LIVE_CSV_URL` in `config.js`. If the live link fails, the page falls back to the snapshot.

Anyone who can open the page can read the data it loads.

## Hosting

GitHub Pages, from the `main` branch, root folder. No build step.
