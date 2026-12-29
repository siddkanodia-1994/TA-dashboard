"""Builds lib/universe.json: every NSE and BSE company the wave 3 scan covers, with its market cap on a reference day.
Usage: python3 research/universe.py <work folder>. Rerun every quarter, for new listings and new share issues.
NSE stocks, SME ones included: NSE's own daily market cap file. BSE-only stocks: AMFI's half-yearly average market cap, moved by the price since.
Prices are saved in <work folder>/data in the format research/wave3.ts reads, with the full history of each stock. Needs openpyxl."""
import csv, datetime, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import openpyxl
AMFI, FROM, TO = 'https://portal.amfiindia.com/spages/AverageMarketCapitalization30Jun2026.xlsx', '2026-01-01', '2026-06-30'  # update every half year
NSE = 'https://nsearchives.nseindia.com/'
KEEP = 350     # Rs crore. The tab's lowest limit is 500, so a company that grows past it is already here
work = sys.argv[1]; os.makedirs(f'{work}/data', exist_ok=True)
def get(url, tries=4):
    for k in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40).read()
        except urllib.error.HTTPError as e:
            if e.code == 404 or k == tries - 1: return None
        except Exception:
            if k == tries - 1: return None
        time.sleep(2 * (k + 1))
def table(raw): return [{k.strip(): (v or '').strip() for k, v in r.items() if k} for r in csv.DictReader(io.StringIO(raw.decode('utf-8', 'replace')))]
num = lambda x: float(x) if isinstance(x, (int, float)) else None
sym = lambda x: str(x).strip() if x and str(x).strip() != '-' else None
# The latest trading day's file.
for back in range(10):
    day = datetime.date.today() - datetime.timedelta(days=back)
    raw = get(f'{NSE}archives/equities/bhavcopy/pr/PR{day:%d%m%y}.zip')
    if raw: break
z = zipfile.ZipFile(io.BytesIO(raw)); caps = table(z.read(next(n for n in z.namelist() if n.lower().startswith('mcap'))))
main, sme = table(get(NSE + 'content/equities/EQUITY_L.csv')), table(get(NSE + 'emerge/corporates/content/SME_EQUITY_L.csv'))
names = {r['SYMBOL']: r['NAME OF COMPANY'] for r in main} | {r['SYMBOL']: r['NAME_OF_COMPANY'] for r in sme}
on_nse = {r['ISIN NUMBER'] for r in main} | {r['ISIN_NUMBER'] for r in sme}
todo = [dict(symbol=r['Symbol'] + ('-SM.NS' if r['Series'] in ('SM', 'ST', 'SZ') else '.NS'), name=names.get(r['Symbol'], r['Security Name']), cap=float(r['Market Cap(Rs.)']) / 1e7)
        for r in caps if r['Series'] in ('EQ', 'BE', 'BZ', 'SM', 'ST', 'SZ') and r['Market Cap(Rs.)']]
todo = [c for c in todo if c['cap'] >= KEEP]
for r in openpyxl.load_workbook(io.BytesIO(get(AMFI)), read_only=True).worksheets[0].iter_rows(values_only=True):
    isin = str(r[2] or '').strip()
    if re.match(r'IN[A-Z0-9]{10}$', isin) and isin not in on_nse and sym(r[3]) and not sym(r[5]) and (num(r[4]) or 0) >= KEEP / 2:
        todo.append(dict(symbol=sym(r[3]) + '.BO', name=str(r[1]).strip(), avg=num(r[4])))
def bars(s):
    path = f'{work}/data/{s}.json'
    if not os.path.exists(path):
        d = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(s)}?period1=0&period2=9999999999&interval=1d')
        if not d: return []
        open(path, 'wb').write(d)
    res = (json.load(open(path))['chart']['result'] or [{}])[0]; q = res.get('indicators', {}).get('quote', [{}])[0]
    return [(datetime.datetime.fromtimestamp(t + 19800, datetime.timezone.utc).strftime('%Y-%m-%d'), p) for t, p, v in zip(res.get('timestamp') or [], q.get('close') or [], q.get('volume') or []) if p and v]
def one(c):
    B = bars(c['symbol'])
    # Yahoo has almost no history for some BSE listings that NSE also trades.
    if c['symbol'].endswith('.BO') and len(B) < 100:
        alt = c['symbol'][:-3] + '.NS'; other = bars(alt)
        if len(other) > len(B): c = c | dict(symbol=alt); B = other
    if not B: return c | dict(why='no prices')
    if 'avg' in c:
        half = [p for d, p in B if FROM <= d <= TO]
        if len(half) < 60: return c | dict(why='too few trades in the half year to size it')
        c = c | dict(cap=c['avg'] * B[-1][1] / (sum(half) / len(half)))
    return c | dict(on=B[-1][0], bars=len(B))
with ThreadPoolExecutor(10) as ex: done = list(ex.map(one, todo))
good = sorted((c for c in done if 'on' in c and c['cap'] >= KEEP), key=lambda c: c['symbol'])
out = dict(asOf=f'{day}', skipped=[dict(symbol=c['symbol'], why=c['why']) for c in done if 'why' in c], companies=[[c['symbol'], c['name'], round(c['cap'], 1), c['on']] for c in good])
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../lib/universe.json'), 'w').write(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
print(day, len(todo), 'candidates,', len(good), 'kept,', len(out['skipped']), 'skipped;', sum(c['cap'] >= 500 for c in good), 'above 500 crore, of which BSE-only', sum(c['cap'] >= 500 and c['symbol'].endswith('.BO') for c in good), 'and SME', sum(c['cap'] >= 500 and '-SM' in c['symbol'] for c in good))
