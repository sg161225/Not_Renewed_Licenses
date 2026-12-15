// Where the dashboard reads its data from.
//
// LIVE_CSV_URL: the "Publish to web" CSV link of the Dashboard Feed tab
// (Google Sheets > File > Share > Publish to web > Dashboard Feed > CSV).
// Leave it empty to use the snapshot in data/feed.csv.
window.NR_CONFIG = {
  LIVE_CSV_URL: '',
  SNAPSHOT_CSV_URL: 'data/feed.csv',
  SNAPSHOT_DATE: '15 Dec 2026'
};
